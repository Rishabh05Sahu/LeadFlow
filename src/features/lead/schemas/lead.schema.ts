import {
  LeadPriority,
  LeadPurpose,
  LeadSource,
  LeadStatus,
  LeadTimeline,
  PropertyType,
} from "@prisma/client";
import { z } from "zod";

/** Highest budget accepted: ₹10,000 crore. Guards against a mistyped figure. */
const MAX_BUDGET = 100_000_000_000;

const optionalText = (max: number) => z.string().trim().max(max).optional();

/**
 * Phone numbers are stored as entered.
 *
 * Consultancies record numbers with country codes, spaces and hyphens, and
 * receive them from portals in inconsistent shapes. Rejecting anything that
 * isn't E.164 would block real leads; the digit-count floor catches typos
 * without pretending to validate reachability.
 */
const phoneSchema = z
  .string()
  .trim()
  .min(1, "Phone number is required.")
  .max(32, "Phone number is too long.")
  .refine(
    (value) => (value.match(/\d/g) ?? []).length >= 7,
    "Enter a valid phone number.",
  );

const budgetSchema = z
  .number()
  .int("Enter a whole rupee amount.")
  .nonnegative("Budget cannot be negative.")
  .max(MAX_BUDGET, "That budget looks too large — check the amount.")
  .optional();

export const leadBaseSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter the lead's name.")
    .max(120, "Name must be at most 120 characters."),
  phone: phoneSchema,
  email: z
    .union([z.literal(""), z.string().trim().email("Enter a valid email.")])
    .optional(),

  budgetMin: budgetSchema,
  budgetMax: budgetSchema,

  preferredLocation: optionalText(200),
  city: optionalText(100),

  propertyType: z.nativeEnum(PropertyType).optional(),
  configuration: optionalText(50),
  purpose: z.nativeEnum(LeadPurpose).optional(),
  timeline: z.nativeEnum(LeadTimeline).optional(),
  loanRequired: z.boolean().optional(),

  // No .default() and no .coerce: either makes the parsed output type differ
  // from the input type, which breaks the resolver contract useForm expects.
  // The form always supplies these, so a default would never be reached.
  source: z.nativeEnum(LeadSource),
  priority: z.nativeEnum(LeadPriority),

  notes: optionalText(5000),
  /** Empty string means unassigned; a uuid assigns to that member. */
  assignedUserId: z.union([z.literal(""), z.string().uuid()]).optional(),
  nextFollowUpAt: z.date().optional(),
});

/** A budget range must not be inverted. */
const budgetRangeIsOrdered = (data: {
  budgetMin?: number | undefined;
  budgetMax?: number | undefined;
}) =>
  data.budgetMin === undefined ||
  data.budgetMax === undefined ||
  data.budgetMin <= data.budgetMax;

export const createLeadSchema = leadBaseSchema.refine(budgetRangeIsOrdered, {
  message: "Minimum budget cannot exceed the maximum.",
  path: ["budgetMax"],
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;

export const updateLeadSchema = leadBaseSchema
  .extend({ id: z.string().uuid() })
  .refine(budgetRangeIsOrdered, {
    message: "Minimum budget cannot exceed the maximum.",
    path: ["budgetMax"],
  });

export type UpdateLeadInput = z.infer<typeof updateLeadSchema>;

/**
 * Closing a lead as lost requires a reason, because "why do we lose deals" is
 * the question the analytics module exists to answer.
 */
export const changeLeadStatusSchema = z
  .object({
    id: z.string().uuid(),
    status: z.nativeEnum(LeadStatus),
    lostReason: optionalText(500),
  })
  .refine(
    (data) =>
      data.status !== LeadStatus.CLOSED_LOST ||
      (data.lostReason !== undefined && data.lostReason.length > 0),
    {
      message: "Add a reason so lost deals can be analysed.",
      path: ["lostReason"],
    },
  );

export type ChangeLeadStatusInput = z.infer<typeof changeLeadStatusSchema>;

export const assignLeadSchema = z.object({
  id: z.string().uuid(),
  assignedUserId: z.union([z.literal(""), z.string().uuid()]),
});

export const deleteLeadSchema = z.object({ id: z.string().uuid() });

/**
 * Most leads one bulk delete may remove.
 *
 * Matches a full page of the list several times over, so clearing a filtered
 * view is never a fight, while still keeping a mis-click from taking out a
 * whole database in one request.
 */
export const MAX_BULK_DELETE = 200;

/**
 * How thoroughly to delete.
 *
 * `soft` hides the lead and keeps everything, which is what a pipeline tidy-up
 * wants. `permanent` destroys the record, its calls, its transcripts and the
 * recordings of the buyer's voice — the only thing that answers someone asking
 * to be forgotten, and the only action here with no undo.
 */
export const DELETE_MODES = ["soft", "permanent"] as const;

export type DeleteMode = (typeof DELETE_MODES)[number];

export const deleteLeadsSchema = z.object({
  ids: z
    .array(z.string().uuid())
    .min(1, "Select at least one lead.")
    .max(
      MAX_BULK_DELETE,
      `You can delete at most ${String(MAX_BULK_DELETE)} leads at a time.`,
    ),

  mode: z.enum(DELETE_MODES).default("soft"),
});

/** Filters for the lead list. Every field is optional and safe to omit. */
/**
 * Follow-up windows, as "due by" rather than "due on".
 *
 * Deliberately cumulative and relative to now rather than to calendar days:
 * a calling list is answering "who should I ring next", and someone whose
 * callback was promised two hours ago belongs on today's list, not filed under
 * yesterday. Relative windows are also the same in every timezone, which a
 * day boundary is not.
 */
export const FOLLOW_UP_WINDOWS = ["overdue", "today", "week"] as const;

export type FollowUpWindow = (typeof FOLLOW_UP_WINDOWS)[number];

export const leadFiltersSchema = z.object({
  search: optionalText(100),
  status: z.nativeEnum(LeadStatus).optional(),
  priority: z.nativeEnum(LeadPriority).optional(),
  source: z.nativeEnum(LeadSource).optional(),
  assignedUserId: z.string().uuid().optional(),
  followUp: z.enum(FOLLOW_UP_WINDOWS).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export type LeadFilters = z.infer<typeof leadFiltersSchema>;

/**
 * Importing a spreadsheet of leads.
 *
 * The file arrives as text rather than a handle: it is parsed on the server, so
 * what is stored is decided by code the browser cannot influence.
 */
export const importLeadsSchema = z.object({
  /** The CSV, already read on the client. */
  text: z.string().min(1, "That file is empty.").max(5_000_000, "That file is too large."),

  /** Optional owner for every lead in the file. */
  assignedUserId: z.union([z.literal(""), z.string().uuid()]).optional(),

  /** Manual column choices, when the detected ones were wrong. */
  columns: z.record(z.string(), z.string()).optional(),
});

export type ImportLeadsInput = z.infer<typeof importLeadsSchema>;
