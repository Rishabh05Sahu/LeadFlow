import type { Prisma, Project, ProjectStatus } from "@prisma/client";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { uniqueSlug } from "@/lib/slug";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import type {
  CreateProjectInput,
  UpdateProjectInput,
} from "@/features/property/schemas/project.schema";

export interface ProjectSummary {
  id: string;
  name: string;
  slug: string;
  builder: string | null;
  location: string | null;
  city: string | null;
  status: ProjectStatus;
  possessionDate: Date | null;
  propertyCount: number;
}

function projectScope(context: OrgContext): Prisma.ProjectWhereInput {
  return { organizationId: context.organizationId, deletedAt: null };
}

function blank(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

/** Lists the organization's projects with a count of live units in each. */
export async function listProjects(
  context: OrgContext,
): Promise<ProjectSummary[]> {
  const projects = await prisma.project.findMany({
    where: projectScope(context),
    select: {
      id: true,
      name: true,
      slug: true,
      builder: true,
      location: true,
      city: true,
      status: true,
      possessionDate: true,
      _count: { select: { properties: { where: { deletedAt: null } } } },
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });

  return projects.map(({ _count, ...project }) => ({
    ...project,
    propertyCount: _count.properties,
  }));
}

/** Loads one project. @throws {NotFoundError} when it is not in the org. */
export async function getProject(
  context: OrgContext,
  id: string,
): Promise<Project> {
  const project = await prisma.project.findFirst({
    where: { ...projectScope(context), id },
  });

  if (project === null) {
    throw new NotFoundError("Project");
  }

  return project;
}

export async function createProject(
  context: OrgContext,
  input: CreateProjectInput,
): Promise<{ id: string }> {
  const name = input.name.trim();

  // Two projects with the same name in one workspace are almost always a
  // duplicate entry rather than two real developments.
  const duplicate = await prisma.project.findFirst({
    where: {
      ...projectScope(context),
      name: { equals: name, mode: "insensitive" },
    },
    select: { id: true },
  });

  if (duplicate !== null) {
    throw new ConflictError("A project with that name already exists.");
  }

  const slug = await uniqueSlug(name, async (candidate) => {
    const hit = await prisma.project.findFirst({
      where: { organizationId: context.organizationId, slug: candidate },
      select: { id: true },
    });
    return hit !== null;
  });

  const project = await prisma.project.create({
    data: {
      organizationId: context.organizationId,
      slug,
      name,
      builder: blank(input.builder),
      location: blank(input.location),
      city: blank(input.city),
      status: input.status,
      launchDate: input.launchDate ?? null,
      possessionDate: input.possessionDate ?? null,
      description: blank(input.description),
    },
    select: { id: true },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "project.created",
    entityType: "Project",
    entityId: project.id,
    metadata: { name },
  });

  return project;
}

export async function updateProject(
  context: OrgContext,
  input: UpdateProjectInput,
): Promise<void> {
  const existing = await prisma.project.findFirst({
    where: { ...projectScope(context), id: input.id },
    select: { id: true, name: true },
  });

  if (existing === null) {
    throw new NotFoundError("Project");
  }

  await prisma.project.update({
    where: { id: existing.id },
    data: {
      name: input.name.trim(),
      builder: blank(input.builder),
      location: blank(input.location),
      city: blank(input.city),
      status: input.status,
      launchDate: input.launchDate ?? null,
      possessionDate: input.possessionDate ?? null,
      description: blank(input.description),
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "project.updated",
    entityType: "Project",
    entityId: existing.id,
    metadata: { name: input.name },
  });
}

/**
 * Soft-deletes a project.
 *
 * Its properties survive and become standalone listings — `onDelete: SetNull`
 * on the relation — because losing inventory when a project record is tidied
 * up would be destructive well beyond what the user asked for.
 */
export async function deleteProject(
  context: OrgContext,
  id: string,
): Promise<void> {
  const existing = await prisma.project.findFirst({
    where: { ...projectScope(context), id },
    select: { id: true, name: true },
  });

  if (existing === null) {
    throw new NotFoundError("Project");
  }

  await prisma.$transaction(async (tx) => {
    await tx.project.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    // Detach rather than cascade: the units still exist in the real world.
    await tx.property.updateMany({
      where: { projectId: existing.id },
      data: { projectId: null },
    });
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "project.deleted",
    entityType: "Project",
    entityId: existing.id,
    metadata: { name: existing.name },
  });
}
