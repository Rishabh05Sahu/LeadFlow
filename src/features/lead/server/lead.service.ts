import {
  CampaignEntryStatus,
  LeadActivityType,
  LeadStatus,
  NotificationType,
  UserStatus,
  type Lead,
  type Prisma,
} from "@prisma/client";

import { hasPermission } from "@/lib/auth/permissions";
import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";
import { notify } from "@/server/services/notification.service";

import type {
  CreateLeadInput,
  DeleteMode,
  FollowUpWindow,
  LeadFilters,
  UpdateLeadInput,
} from "@/features/lead/schemas/lead.schema";
import { autoCallNewLead } from "@/features/call/server/auto-call.service";
import { leadScope } from "@/features/lead/server/lead-scope";

const log = createLogger("lead-service");

/** Leads per page. Kept modest so the list stays responsive on mobile. */
export const LEADS_PER_PAGE = 20;

/** Statuses that mean the deal is finished, either way. */
const TERMINAL_STATUSES: readonly LeadStatus[] = [
  LeadStatus.CLOSED_WON,
  LeadStatus.CLOSED_LOST,
];

export interface LeadSummary {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  budgetMin: number | null;
  budgetMax: number | null;
  preferredLocation: string | null;
  city: string | null;
  status: Lead["status"];
  priority: Lead["priority"];
  source: Lead["source"];
  score: number | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  nextFollowUpAt: Date | null;
  createdAt: Date;
}

export interface LeadListResult {
  leads: LeadSummary[];
  total: number;
  page: number;
  pageCount: number;
}

/**
 * Prisma returns BigInt for budgets, which cannot cross the server/client
 * boundary. Rupee amounts are far below `Number.MAX_SAFE_INTEGER`, so the
 * conversion is lossless.
 */
function toRupees(value: bigint | null): number | null {
  return value === null ? null : Number(value);
}

function toSummary(
  lead: Pick<
    Lead,
    | "id"
    | "name"
    | "phone"
    | "email"
    | "budgetMin"
    | "budgetMax"
    | "preferredLocation"
    | "city"
    | "status"
    | "priority"
    | "source"
    | "score"
    | "assignedUserId"
    | "nextFollowUpAt"
    | "createdAt"
  > & { assignedUser: { name: string | null } | null },
): LeadSummary {
  const { assignedUser, budgetMin, budgetMax, ...rest } = lead;

  return {
    ...rest,
    budgetMin: toRupees(budgetMin),
    budgetMax: toRupees(budgetMax),
    assignedUserName: assignedUser?.name ?? null,
  };
}

const SUMMARY_SELECT = {
  id: true,
  name: true,
  phone: true,
  email: true,
  budgetMin: true,
  budgetMax: true,
  preferredLocation: true,
  city: true,
  status: true,
  priority: true,
  source: true,
  score: true,
  assignedUserId: true,
  nextFollowUpAt: true,
  createdAt: true,
  assignedUser: { select: { name: true } },
} satisfies Prisma.LeadSelect;

/**
 * Lists leads visible to the caller, filtered and paginated.
 *
 * Filtering happens in the database, never in memory: a consultancy with
 * 50,000 leads must not load them all to show twenty.
 */
/**
 * The `where` the leads list resolves to, scope and filters combined.
 *
 * Exported because a bulk action has to dial exactly the leads the list is
 * showing. Rebuilding the filter separately is how the two quietly drift, and
 * "it called someone who wasn't on my screen" is not a bug anyone forgives.
 */
export function leadFilterWhere(
  context: OrgContext,
  filters: LeadFilters,
): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = { ...leadScope(context) };

  if (filters.status !== undefined) {
    where.status = filters.status;
  }
  if (filters.priority !== undefined) {
    where.priority = filters.priority;
  }
  if (filters.source !== undefined) {
    where.source = filters.source;
  }
  if (filters.assignedUserId !== undefined) {
    // Narrows within what the caller may already see — it can only ever
    // restrict the scope further, never widen it.
    where.assignedUserId = filters.assignedUserId;
  }

  const search = filters.search?.trim();
  if (search !== undefined && search.length > 0) {
    where.OR = [
      { name: { contains: search, mode: "insensitive" } },
      { phone: { contains: search } },
      { email: { contains: search, mode: "insensitive" } },
      { preferredLocation: { contains: search, mode: "insensitive" } },
      { city: { contains: search, mode: "insensitive" } },
    ];
  }

  if (filters.followUp !== undefined) {
    where.nextFollowUpAt = followUpWindow(filters.followUp);
  }

  return where;
}

/**
 * Turns a follow-up window into a date bound.
 *
 * Every window is "due at or before X", so each one contains the ones before
 * it: a lead whose callback is overdue still appears under "due this week".
 * That is what makes the filter usable as a calling list — narrowing it never
 * hides someone more urgent.
 */
function followUpWindow(
  window: FollowUpWindow,
  now: Date = new Date(),
): Prisma.DateTimeFilter {
  if (window === "overdue") {
    return { lt: now };
  }

  const hours = window === "today" ? 24 : 24 * 7;

  return { lte: new Date(now.getTime() + hours * 3_600_000) };
}

export async function listLeads(
  context: OrgContext,
  filters: LeadFilters,
): Promise<LeadListResult> {
  const where = leadFilterWhere(context, filters);

  const page = Math.max(1, filters.page);

  const [total, leads] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      select: SUMMARY_SELECT,
      // Newest first, with a stable tiebreak so pagination cannot repeat or
      // skip a row when several share a timestamp.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * LEADS_PER_PAGE,
      take: LEADS_PER_PAGE,
    }),
  ]);

  return {
    leads: leads.map(toSummary),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / LEADS_PER_PAGE)),
  };
}

export interface LeadDetail extends LeadSummary {
  propertyType: Lead["propertyType"];
  configuration: string | null;
  purpose: Lead["purpose"];
  timeline: Lead["timeline"];
  loanRequired: boolean | null;
  notes: string | null;
  scoreReason: string | null;
  lastContactedAt: Date | null;
  closedAt: Date | null;
  lostReason: string | null;
  updatedAt: Date;
  activities: {
    id: string;
    type: LeadActivityType;
    summary: string;
    actorName: string | null;
    createdAt: Date;
  }[];
}

/**
 * Loads one lead with its activity timeline.
 *
 * Scoped through {@link leadScope}, so a lead belonging to another tenant — or
 * to another agent, when the caller lacks `lead:read_all` — is indistinguishable
 * from one that does not exist.
 *
 * @throws {NotFoundError} when no visible lead has that id.
 */
export async function getLead(
  context: OrgContext,
  id: string,
): Promise<LeadDetail> {
  const lead = await prisma.lead.findFirst({
    where: { ...leadScope(context), id },
    select: {
      ...SUMMARY_SELECT,
      propertyType: true,
      configuration: true,
      purpose: true,
      timeline: true,
      loanRequired: true,
      notes: true,
      scoreReason: true,
      lastContactedAt: true,
      closedAt: true,
      lostReason: true,
      updatedAt: true,
      activities: {
        select: {
          id: true,
          type: true,
          summary: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 50,
      },
    },
  });

  if (lead === null) {
    throw new NotFoundError("Lead");
  }

  const { activities, ...rest } = lead;

  return {
    ...toSummary(rest),
    propertyType: rest.propertyType,
    configuration: rest.configuration,
    purpose: rest.purpose,
    timeline: rest.timeline,
    loanRequired: rest.loanRequired,
    notes: rest.notes,
    scoreReason: rest.scoreReason,
    lastContactedAt: rest.lastContactedAt,
    closedAt: rest.closedAt,
    lostReason: rest.lostReason,
    updatedAt: rest.updatedAt,
    activities: activities.map(({ actor, ...activity }) => ({
      ...activity,
      actorName: actor?.name ?? null,
    })),
  };
}

/**
 * Verifies an assignee is a real, active member of the caller's organization.
 *
 * Without this, a crafted request could assign a lead to a user in another
 * tenant — handing them visibility of it.
 *
 * @throws {ForbiddenError} when the target is not an active member.
 */
async function assertAssignable(
  context: OrgContext,
  assignedUserId: string,
): Promise<void> {
  const member = await prisma.user.findFirst({
    where: {
      id: assignedUserId,
      organizationId: context.organizationId,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (member === null) {
    throw new ForbiddenError("That person is not a member of your workspace.");
  }
}

/** Normalises the optional-string convention: "" and whitespace mean "unset". */
function blank(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

function toBigInt(value: number | undefined): bigint | null {
  return value === undefined ? null : BigInt(value);
}

/**
 * Creates a lead.
 *
 * An unassigned lead is assigned to its creator when they are an agent, so a
 * lead never lands in the pipeline with nobody responsible for it — the exact
 * failure this product exists to prevent.
 */
export async function createLead(
  context: OrgContext,
  input: CreateLeadInput,
): Promise<{ id: string }> {
  const requestedAssignee = blank(input.assignedUserId);

  if (requestedAssignee !== null) {
    // Assigning to someone else is a supervisory act.
    if (
      requestedAssignee !== context.userId &&
      !hasPermission(context.role, "lead:assign")
    ) {
      throw new ForbiddenError("You cannot assign leads to other people.");
    }
    await assertAssignable(context, requestedAssignee);
  }

  const fallbackAssignee = hasPermission(context.role, "lead:read_all")
    ? null
    : context.userId;

  const assignedUserId = requestedAssignee ?? fallbackAssignee;

  const lead = await prisma.$transaction(async (tx) => {
    const created = await tx.lead.create({
      data: {
        organizationId: context.organizationId,
        assignedUserId,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: blank(input.email),
        budgetMin: toBigInt(input.budgetMin),
        budgetMax: toBigInt(input.budgetMax),
        preferredLocation: blank(input.preferredLocation),
        city: blank(input.city),
        propertyType: input.propertyType ?? null,
        configuration: blank(input.configuration),
        purpose: input.purpose ?? null,
        timeline: input.timeline ?? null,
        loanRequired: input.loanRequired ?? null,
        source: input.source,
        priority: input.priority,
        notes: blank(input.notes),
        nextFollowUpAt: input.nextFollowUpAt ?? null,
      },
      select: { id: true },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: created.id,
        actorId: context.userId,
        type: LeadActivityType.CREATED,
        summary: `Lead created from ${input.source.toLowerCase().replace(/_/g, " ")}`,
      },
    });

    return created;
  });

  log.info(
    { leadId: lead.id, organizationId: context.organizationId },
    "lead created",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.created",
    entityType: "Lead",
    entityId: lead.id,
    metadata: { name: input.name, source: input.source },
  });

  // Every lead gets an immediate response. Runs after the lead has committed
  // and never throws, so a provider outage cannot cost us the lead itself.
  // Awaited rather than fired and forgotten: a serverless function can be
  // frozen the moment its response is returned, which would leave a dangling
  // request that never actually places the call.
  await autoCallNewLead(context.organizationId, lead.id);

  return lead;
}

/**
 * Updates a lead's details.
 *
 * Reads through {@link leadScope} first, so an agent cannot update a lead they
 * are not permitted to see.
 */
export async function updateLead(
  context: OrgContext,
  input: UpdateLeadInput,
): Promise<void> {
  const existing = await prisma.lead.findFirst({
    where: { ...leadScope(context), id: input.id },
    select: { id: true, name: true, assignedUserId: true },
  });

  if (existing === null) {
    throw new NotFoundError("Lead");
  }

  const requestedAssignee = blank(input.assignedUserId);

  if (
    requestedAssignee !== existing.assignedUserId &&
    !hasPermission(context.role, "lead:assign")
  ) {
    throw new ForbiddenError("You cannot reassign leads.");
  }

  if (requestedAssignee !== null) {
    await assertAssignable(context, requestedAssignee);
  }

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: existing.id },
      data: {
        assignedUserId: requestedAssignee,
        name: input.name.trim(),
        phone: input.phone.trim(),
        email: blank(input.email),
        budgetMin: toBigInt(input.budgetMin),
        budgetMax: toBigInt(input.budgetMax),
        preferredLocation: blank(input.preferredLocation),
        city: blank(input.city),
        propertyType: input.propertyType ?? null,
        configuration: blank(input.configuration),
        purpose: input.purpose ?? null,
        timeline: input.timeline ?? null,
        loanRequired: input.loanRequired ?? null,
        source: input.source,
        priority: input.priority,
        notes: blank(input.notes),
        nextFollowUpAt: input.nextFollowUpAt ?? null,
      },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: existing.id,
        actorId: context.userId,
        type: LeadActivityType.UPDATED,
        summary: "Lead details updated",
      },
    });
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.updated",
    entityType: "Lead",
    entityId: existing.id,
    metadata: { name: input.name },
  });
}

/**
 * Moves a lead to a new pipeline stage.
 *
 * `closedAt` is stamped on reaching a terminal stage and cleared if the lead
 * is reopened, so "how long did this take to close" stays answerable.
 */
export async function changeLeadStatus(
  context: OrgContext,
  id: string,
  status: LeadStatus,
  lostReason: string | undefined,
): Promise<void> {
  const existing = await prisma.lead.findFirst({
    where: { ...leadScope(context), id },
    select: { id: true, status: true },
  });

  if (existing === null) {
    throw new NotFoundError("Lead");
  }

  if (existing.status === status) {
    return;
  }

  const isTerminal = TERMINAL_STATUSES.includes(status);

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: existing.id },
      data: {
        status,
        closedAt: isTerminal ? new Date() : null,
        lostReason:
          status === LeadStatus.CLOSED_LOST
            ? (blank(lostReason) ?? null)
            : null,
      },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: existing.id,
        actorId: context.userId,
        type: LeadActivityType.STATUS_CHANGED,
        summary: `Moved from ${labelFor(existing.status)} to ${labelFor(status)}`,
        metadata: { from: existing.status, to: status },
      },
    });
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.status_changed",
    entityType: "Lead",
    entityId: existing.id,
    metadata: { from: existing.status, to: status },
  });
}

/** Assigns or unassigns a lead. Requires `lead:assign`. */
export async function assignLead(
  context: OrgContext,
  id: string,
  assignedUserId: string | null,
): Promise<void> {
  const existing = await prisma.lead.findFirst({
    where: { ...leadScope(context), id },
    select: { id: true, assignedUserId: true },
  });

  if (existing === null) {
    throw new NotFoundError("Lead");
  }

  if (assignedUserId !== null) {
    await assertAssignable(context, assignedUserId);
  }

  const assignee =
    assignedUserId === null
      ? null
      : await prisma.user.findUnique({
          where: { id: assignedUserId },
          select: { name: true, email: true },
        });

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: existing.id },
      data: { assignedUserId },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: existing.id,
        actorId: context.userId,
        type: LeadActivityType.ASSIGNED,
        summary:
          assignee === null
            ? "Lead unassigned"
            : `Assigned to ${assignee.name ?? assignee.email}`,
      },
    });
  });

  // Nobody needs telling about something they just did themselves.
  if (assignedUserId !== null && assignedUserId !== context.userId) {
    await notify({
      organizationId: context.organizationId,
      userId: assignedUserId,
      type: NotificationType.LEAD_ASSIGNED,
      title: "A lead was assigned to you",
      actionUrl: `/leads/${existing.id}`,
    });
  }

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.assigned",
    entityType: "Lead",
    entityId: existing.id,
    metadata: { from: existing.assignedUserId, to: assignedUserId },
  });
}

/**
 * Soft-deletes a lead.
 *
 * Retained rather than destroyed: a deleted lead still has to appear in
 * historical reporting, and "we lost the record" is not an acceptable answer
 * to a consultancy asking what happened to a buyer.
 */
export async function deleteLead(
  context: OrgContext,
  id: string,
): Promise<void> {
  const existing = await prisma.lead.findFirst({
    where: { ...leadScope(context), id },
    select: { id: true, name: true },
  });

  if (existing === null) {
    throw new NotFoundError("Lead");
  }

  await prisma.lead.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  log.info({ leadId: existing.id }, "lead deleted");

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.deleted",
    entityType: "Lead",
    entityId: existing.id,
    metadata: { name: existing.name },
  });
}

export interface DeleteLeadsResult {
  /** Leads actually removed. */
  deleted: number;
  /** True when the records were destroyed rather than hidden. */
  permanent: boolean;
  /** Calls, and their transcripts and recordings, destroyed with them. */
  callsDestroyed: number;
  /**
   * Ids the caller asked for that were not theirs to delete — already gone,
   * another tenant's, or another agent's. Reported rather than thrown on, so
   * one stale id from an open tab cannot fail the whole request.
   */
  missed: number;
  /** Queued campaign calls dropped because their lead no longer exists. */
  callsCancelled: number;
}

/**
 * Soft-deletes several leads at once.
 *
 * Resolves the ids under the caller's own scope before touching anything, so a
 * hand-edited request cannot reach a lead the caller could not open by hand —
 * the same rule the single delete follows, applied to a list.
 *
 * Audited one row per lead rather than one row per request: the audit log
 * answers "what happened to this buyer", and a single "deleted 40 leads" entry
 * cannot answer it for any of them.
 */
export async function deleteLeads(
  context: OrgContext,
  ids: readonly string[],
  mode: DeleteMode = "soft",
): Promise<DeleteLeadsResult> {
  // Duplicates in the payload would inflate every count that follows.
  const requested = [...new Set(ids)];

  const leads = await prisma.lead.findMany({
    where: { ...leadScope(context), id: { in: requested } },
    select: { id: true, name: true },
  });

  if (leads.length === 0) {
    throw new NotFoundError("Lead");
  }

  const deletableIds = leads.map((lead) => lead.id);
  const now = new Date();

  if (mode === "permanent") {
    return purgeLeads(context, deletableIds);
  }

  const { callsCancelled } = await prisma.$transaction(async (tx) => {
    await tx.lead.updateMany({
      where: { id: { in: deletableIds } },
      data: { deletedAt: now },
    });

    // A deleted buyer must not still be waiting in a campaign queue: the
    // dialler reads entries, not leads, and would happily ring someone the
    // consultancy has just removed. Calls already on the phone are left alone —
    // they are mid-conversation, and their report settles them normally.
    const cancelled = await tx.callCampaignEntry.updateMany({
      where: {
        leadId: { in: deletableIds },
        status: CampaignEntryStatus.QUEUED,
      },
      data: {
        status: CampaignEntryStatus.SKIPPED,
        reason: "Lead was deleted before we reached them",
        finishedAt: now,
      },
    });

    return { callsCancelled: cancelled.count };
  });

  log.info(
    { count: deletableIds.length, callsCancelled },
    "leads deleted in bulk",
  );

  // Sequential on purpose: `recordAudit` reads request headers, and it already
  // swallows its own failures, so a slow audit must not take the delete with it.
  for (const lead of leads) {
    await recordAudit({
      organizationId: context.organizationId,
      actorId: context.userId,
      action: "lead.deleted",
      entityType: "Lead",
      entityId: lead.id,
      metadata: { name: lead.name, bulk: true },
    });
  }

  return {
    deleted: deletableIds.length,
    missed: requested.length - deletableIds.length,
    callsCancelled,
    permanent: false,
    callsDestroyed: 0,
  };
}

/**
 * Destroys leads outright, with everything recorded about them.
 *
 * Calls and appointments are deleted explicitly rather than left to the
 * database. Their foreign keys are `SetNull`, so simply removing the lead would
 * leave the transcript — and the recording of the buyer's voice, and the number
 * dialled — sitting in the calls table with only the name detached. That is not
 * erasure, and a person who asked to be forgotten would still be on file.
 *
 * Activities, tasks and campaign entries cascade from the lead itself.
 *
 * Unlike every other read here, this deliberately ignores `deletedAt`: the
 * usual case is a lead tidied away months ago whose buyer now asks to be
 * forgotten for real, and refusing to erase it because it is already hidden
 * would be exactly the wrong answer.
 *
 * @throws {NotFoundError} when none of the ids belong to the caller.
 */
export async function purgeLeads(
  context: OrgContext,
  ids: readonly string[],
): Promise<DeleteLeadsResult> {
  const requested = [...new Set(ids)];

  // Scope without the soft-delete filter — see above.
  const scope: Prisma.LeadWhereInput = { ...leadScope(context) };
  delete scope.deletedAt;

  const leads = await prisma.lead.findMany({
    where: { ...scope, id: { in: requested } },
    select: { id: true },
  });

  if (leads.length === 0) {
    throw new NotFoundError("Lead");
  }

  const targetIds = leads.map((lead) => lead.id);

  const { callsDestroyed } = await prisma.$transaction(async (tx) => {
    const calls = await tx.call.deleteMany({
      where: {
        leadId: { in: targetIds },
        organizationId: context.organizationId,
      },
    });

    await tx.appointment.deleteMany({
      where: {
        leadId: { in: targetIds },
        organizationId: context.organizationId,
      },
    });

    await tx.lead.deleteMany({
      where: { id: { in: targetIds }, organizationId: context.organizationId },
    });

    return { callsDestroyed: calls.count };
  });

  log.warn(
    { count: targetIds.length, callsDestroyed },
    "leads permanently erased",
  );

  // Records the ids and the counts, and deliberately no name, phone or email.
  // An audit entry naming the person would put the very data back on file that
  // this action exists to remove — "we erased them" must not quietly mean "we
  // kept a copy in the log".
  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.purged",
    entityType: "Lead",
    metadata: {
      leadIds: targetIds,
      count: targetIds.length,
      callsDestroyed,
      permanent: true,
    },
  });

  return {
    deleted: targetIds.length,
    missed: requested.length - targetIds.length,
    callsCancelled: 0,
    permanent: true,
    callsDestroyed,
  };
}

/** Turns an enum member into readable text for activity summaries. */
function labelFor(status: LeadStatus): string {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
