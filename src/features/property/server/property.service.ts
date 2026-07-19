import {
  MediaType,
  PropertyStatus,
  type Prisma,
  type PropertyType,
} from "@prisma/client";

import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { uniqueSlug } from "@/lib/slug";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import type {
  CreatePropertyInput,
  PropertyFilters,
  UpdatePropertyInput,
} from "@/features/property/schemas/property.schema";

const log = createLogger("property-service");

export const PROPERTIES_PER_PAGE = 12;

export interface PropertySummary {
  id: string;
  title: string;
  slug: string;
  price: number | null;
  location: string | null;
  city: string | null;
  type: PropertyType;
  configuration: string | null;
  areaSqft: number | null;
  status: PropertyStatus;
  projectName: string | null;
  coverImageUrl: string | null;
}

export interface PropertyListResult {
  properties: PropertySummary[];
  total: number;
  page: number;
  pageCount: number;
}

/** Tenant scope. Inventory is org-wide — unlike leads, it has no owner. */
function propertyScope(context: OrgContext): Prisma.PropertyWhereInput {
  return { organizationId: context.organizationId, deletedAt: null };
}

function toRupees(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}

/**
 * Lists inventory, filtered and paginated in the database.
 *
 * Only the first image is fetched per property: the list shows one thumbnail,
 * and loading every image for every row would be wasteful at scale.
 */
export async function listProperties(
  context: OrgContext,
  filters: PropertyFilters,
): Promise<PropertyListResult> {
  const where: Prisma.PropertyWhereInput = { ...propertyScope(context) };

  if (filters.type !== undefined) {
    where.type = filters.type;
  }
  if (filters.status !== undefined) {
    where.status = filters.status;
  }
  if (filters.projectId !== undefined) {
    where.projectId = filters.projectId;
  }

  const city = filters.city?.trim();
  if (city !== undefined && city.length > 0) {
    where.city = { contains: city, mode: "insensitive" };
  }

  // A price window matches inventory against a buyer's budget. Properties with
  // no price recorded are excluded, since they cannot be said to match.
  if (filters.priceMin !== undefined || filters.priceMax !== undefined) {
    where.price = {
      ...(filters.priceMin === undefined
        ? {}
        : { gte: BigInt(filters.priceMin) }),
      ...(filters.priceMax === undefined
        ? {}
        : { lte: BigInt(filters.priceMax) }),
    };
  }

  const search = filters.search?.trim();
  if (search !== undefined && search.length > 0) {
    where.OR = [
      { title: { contains: search, mode: "insensitive" } },
      { builder: { contains: search, mode: "insensitive" } },
      { location: { contains: search, mode: "insensitive" } },
      { city: { contains: search, mode: "insensitive" } },
      { configuration: { contains: search, mode: "insensitive" } },
      { project: { name: { contains: search, mode: "insensitive" } } },
    ];
  }

  const page = Math.max(1, filters.page);

  const [total, properties] = await Promise.all([
    prisma.property.count({ where }),
    prisma.property.findMany({
      where,
      select: {
        id: true,
        title: true,
        slug: true,
        price: true,
        location: true,
        city: true,
        type: true,
        configuration: true,
        areaSqft: true,
        status: true,
        project: { select: { name: true } },
        media: {
          where: { type: MediaType.IMAGE },
          select: { url: true },
          orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          take: 1,
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PROPERTIES_PER_PAGE,
      take: PROPERTIES_PER_PAGE,
    }),
  ]);

  return {
    properties: properties.map(({ project, media, price, ...rest }) => ({
      ...rest,
      price: toRupees(price),
      projectName: project?.name ?? null,
      coverImageUrl: media[0]?.url ?? null,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PROPERTIES_PER_PAGE)),
  };
}

export interface PropertyDetail extends Omit<PropertySummary, "coverImageUrl"> {
  projectId: string | null;
  builder: string | null;
  possessionDate: Date | null;
  amenities: string[];
  nearbyPlaces: string[];
  description: string | null;
  createdAt: Date;
  media: {
    id: string;
    type: MediaType;
    url: string;
    caption: string | null;
  }[];
}

/**
 * Loads one property with all its media.
 *
 * @throws {NotFoundError} when no property in the caller's organization has
 *   that id.
 */
export async function getProperty(
  context: OrgContext,
  id: string,
): Promise<PropertyDetail> {
  const property = await prisma.property.findFirst({
    where: { ...propertyScope(context), id },
    select: {
      id: true,
      title: true,
      slug: true,
      price: true,
      location: true,
      city: true,
      type: true,
      configuration: true,
      areaSqft: true,
      status: true,
      projectId: true,
      builder: true,
      possessionDate: true,
      amenities: true,
      nearbyPlaces: true,
      description: true,
      createdAt: true,
      project: { select: { name: true } },
      media: {
        select: { id: true, type: true, url: true, caption: true },
        orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      },
    },
  });

  if (property === null) {
    throw new NotFoundError("Property");
  }

  const { project, price, ...rest } = property;

  return {
    ...rest,
    price: toRupees(price),
    projectName: project?.name ?? null,
  };
}

/**
 * Verifies a project belongs to the caller's organization.
 *
 * Without this, a crafted request could attach a property to another tenant's
 * project.
 */
async function assertProjectInOrg(
  context: OrgContext,
  projectId: string,
): Promise<void> {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (project === null) {
    throw new ForbiddenError("That project is not in your workspace.");
  }
}

function blank(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

/** Shared field mapping for create and update. */
function toColumns(input: CreatePropertyInput, projectId: string | null) {
  return {
    projectId,
    title: input.title.trim(),
    builder: blank(input.builder),
    type: input.type,
    status: input.status,
    price: input.price === undefined ? null : BigInt(input.price),
    location: blank(input.location),
    city: blank(input.city),
    configuration: blank(input.configuration),
    areaSqft: input.areaSqft ?? null,
    possessionDate: input.possessionDate ?? null,
    amenities: input.amenities ?? [],
    nearbyPlaces: input.nearbyPlaces ?? [],
    description: blank(input.description),
  };
}

export async function createProperty(
  context: OrgContext,
  input: CreatePropertyInput,
): Promise<{ id: string }> {
  const projectId = blank(input.projectId);

  if (projectId !== null) {
    await assertProjectInOrg(context, projectId);
  }

  const slug = await uniqueSlug(input.title, async (candidate) => {
    const hit = await prisma.property.findFirst({
      where: { organizationId: context.organizationId, slug: candidate },
      select: { id: true },
    });
    return hit !== null;
  });

  const property = await prisma.property.create({
    data: {
      organizationId: context.organizationId,
      slug,
      ...toColumns(input, projectId),
      media: {
        create: (input.media ?? []).map((item, index) => ({
          organizationId: context.organizationId,
          type: item.type,
          url: item.url,
          caption: blank(item.caption),
          position: index,
        })),
      },
    },
    select: { id: true },
  });

  log.info(
    { propertyId: property.id, organizationId: context.organizationId },
    "property created",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "property.created",
    entityType: "Property",
    entityId: property.id,
    metadata: { title: input.title, type: input.type },
  });

  return property;
}

/**
 * Updates a property, replacing its media set.
 *
 * Media is replaced wholesale rather than diffed: the editor presents the list
 * as a whole, so what the user submits is what the property should end up with.
 */
export async function updateProperty(
  context: OrgContext,
  input: UpdatePropertyInput,
): Promise<void> {
  const existing = await prisma.property.findFirst({
    where: { ...propertyScope(context), id: input.id },
    select: { id: true, title: true },
  });

  if (existing === null) {
    throw new NotFoundError("Property");
  }

  const projectId = blank(input.projectId);

  if (projectId !== null) {
    await assertProjectInOrg(context, projectId);
  }

  await prisma.$transaction(async (tx) => {
    await tx.property.update({
      where: { id: existing.id },
      data: toColumns(input, projectId),
    });

    await tx.propertyMedia.deleteMany({ where: { propertyId: existing.id } });

    if (input.media !== undefined && input.media.length > 0) {
      await tx.propertyMedia.createMany({
        data: input.media.map((item, index) => ({
          organizationId: context.organizationId,
          propertyId: existing.id,
          type: item.type,
          url: item.url,
          caption: blank(item.caption),
          position: index,
        })),
      });
    }
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "property.updated",
    entityType: "Property",
    entityId: existing.id,
    metadata: { title: input.title },
  });
}

/** Soft-deletes a property, keeping it available to historical reporting. */
export async function deleteProperty(
  context: OrgContext,
  id: string,
): Promise<void> {
  const existing = await prisma.property.findFirst({
    where: { ...propertyScope(context), id },
    select: { id: true, title: true },
  });

  if (existing === null) {
    throw new NotFoundError("Property");
  }

  await prisma.property.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "property.deleted",
    entityType: "Property",
    entityId: existing.id,
    metadata: { title: existing.title },
  });
}
