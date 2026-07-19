import { LeadStatus, type Prisma } from "@prisma/client";

import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

import { LEAD_STATUS_ORDER } from "@/features/lead/constants";
import { leadScope } from "@/features/lead/server/lead-scope";

/** Cards fetched per column. Beyond this the column shows a count instead. */
export const CARDS_PER_COLUMN = 50;

export interface PipelineCard {
  id: string;
  name: string;
  phone: string;
  budgetMin: number | null;
  budgetMax: number | null;
  preferredLocation: string | null;
  priority: string;
  assignedUserName: string | null;
}

export interface PipelineColumn {
  status: LeadStatus;
  /** Total in this stage, which may exceed the cards returned. */
  total: number;
  cards: PipelineCard[];
}

/**
 * Loads the board: one column per pipeline stage.
 *
 * Two queries rather than one per column — a `groupBy` for the totals and a
 * single windowed fetch for the cards. Eleven separate queries would be eleven
 * round trips to answer one screen.
 *
 * Scoped through {@link leadScope}, so a sales executive's board shows their
 * own pipeline and the counts agree with it.
 */
export async function getPipeline(
  context: OrgContext,
): Promise<PipelineColumn[]> {
  const scope = leadScope(context);

  const [counts, leads] = await Promise.all([
    prisma.lead.groupBy({
      by: ["status"],
      where: scope,
      _count: { _all: true },
    }),
    prisma.lead.findMany({
      where: scope,
      select: {
        id: true,
        name: true,
        phone: true,
        status: true,
        budgetMin: true,
        budgetMax: true,
        preferredLocation: true,
        priority: true,
        assignedUser: { select: { name: true, email: true } },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      // Bounded overall: a board is a working view, not an export.
      take: CARDS_PER_COLUMN * LEAD_STATUS_ORDER.length,
    }),
  ]);

  const totals = new Map<LeadStatus, number>(
    counts.map((row) => [row.status, row._count._all]),
  );

  const byStatus = new Map<LeadStatus, PipelineCard[]>();

  for (const lead of leads) {
    const column = byStatus.get(lead.status) ?? [];

    if (column.length < CARDS_PER_COLUMN) {
      column.push({
        id: lead.id,
        name: lead.name,
        phone: lead.phone,
        budgetMin: lead.budgetMin === null ? null : Number(lead.budgetMin),
        budgetMax: lead.budgetMax === null ? null : Number(lead.budgetMax),
        preferredLocation: lead.preferredLocation,
        priority: lead.priority,
        assignedUserName:
          lead.assignedUser?.name ?? lead.assignedUser?.email ?? null,
      });
    }

    byStatus.set(lead.status, column);
  }

  // Every stage appears, including empty ones — a pipeline with a gap in the
  // middle is information, and hiding the column would conceal it.
  return LEAD_STATUS_ORDER.map((status) => ({
    status,
    total: totals.get(status) ?? 0,
    cards: byStatus.get(status) ?? [],
  }));
}

export interface SearchResults {
  leads: { id: string; name: string; phone: string; status: LeadStatus }[];
  properties: { id: string; title: string; city: string | null }[];
  projects: { id: string; name: string; city: string | null }[];
}

/** Results returned per entity type. */
const SEARCH_LIMIT = 5;

/**
 * Global search across leads, properties and projects.
 *
 * Each entity is queried under its own scope, so results respect exactly the
 * visibility the caller has elsewhere: leads are owner-restricted for a sales
 * executive, inventory is organization-wide.
 */
export async function globalSearch(
  context: OrgContext,
  term: string,
): Promise<SearchResults> {
  const query = term.trim();

  if (query.length < 2) {
    return { leads: [], properties: [], projects: [] };
  }

  const contains = { contains: query, mode: "insensitive" } as const;
  const inventoryScope: Prisma.PropertyWhereInput = {
    organizationId: context.organizationId,
    deletedAt: null,
  };

  const [leads, properties, projects] = await Promise.all([
    prisma.lead.findMany({
      where: {
        ...leadScope(context),
        OR: [
          { name: contains },
          { phone: { contains: query } },
          { email: contains },
        ],
      },
      select: { id: true, name: true, phone: true, status: true },
      orderBy: { createdAt: "desc" },
      take: SEARCH_LIMIT,
    }),
    prisma.property.findMany({
      where: {
        ...inventoryScope,
        OR: [{ title: contains }, { location: contains }, { city: contains }],
      },
      select: { id: true, title: true, city: true },
      orderBy: { createdAt: "desc" },
      take: SEARCH_LIMIT,
    }),
    prisma.project.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        OR: [{ name: contains }, { builder: contains }, { city: contains }],
      },
      select: { id: true, name: true, city: true },
      orderBy: { name: "asc" },
      take: SEARCH_LIMIT,
    }),
  ]);

  return { leads, properties, projects };
}
