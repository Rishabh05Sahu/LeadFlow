import { LeadStatus } from "@prisma/client";

import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

import { leadScope } from "@/features/lead/server/lead-scope";

export interface LeadStats {
  total: number;
  addedThisWeek: number;
  /** Still in play: not won, not lost. */
  open: number;
  won: number;
  needingFollowUp: number;
  byStatus: { status: LeadStatus; count: number }[];
}

/**
 * Headline pipeline figures for the dashboard.
 *
 * Every count goes through {@link leadScope}, so a sales executive's dashboard
 * reflects their own pipeline rather than the organization's — the numbers
 * agree with what they see on the leads page.
 *
 * Counted in the database rather than by loading rows: these have to stay fast
 * for a consultancy with tens of thousands of leads.
 */
export async function getLeadStats(context: OrgContext): Promise<LeadStats> {
  const scope = leadScope(context);

  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  const now = new Date();

  const [total, addedThisWeek, won, lost, needingFollowUp, grouped] =
    await Promise.all([
      prisma.lead.count({ where: scope }),
      prisma.lead.count({ where: { ...scope, createdAt: { gte: weekAgo } } }),
      prisma.lead.count({
        where: { ...scope, status: LeadStatus.CLOSED_WON },
      }),
      prisma.lead.count({
        where: { ...scope, status: LeadStatus.CLOSED_LOST },
      }),
      // Overdue follow-ups: the thing this product exists to stop happening.
      prisma.lead.count({
        where: {
          ...scope,
          nextFollowUpAt: { lte: now },
          status: { notIn: [LeadStatus.CLOSED_WON, LeadStatus.CLOSED_LOST] },
        },
      }),
      prisma.lead.groupBy({
        by: ["status"],
        where: scope,
        _count: { _all: true },
      }),
    ]);

  return {
    total,
    addedThisWeek,
    open: total - won - lost,
    won,
    needingFollowUp,
    byStatus: grouped
      .map((row) => ({ status: row.status, count: row._count._all }))
      .sort((a, b) => b.count - a.count),
  };
}
