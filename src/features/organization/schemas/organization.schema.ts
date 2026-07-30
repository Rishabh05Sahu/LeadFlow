import { z } from "zod";

/**
 * Organization profile validation.
 *
 * These schemas deliberately avoid `.transform()`: a transform makes the parsed
 * output type differ from the input type, which breaks the resolver contract
 * `useForm` expects. Normalisation (trimming, empty-string handling, casing)
 * therefore happens in the service layer instead.
 */

/** Whether `value` is an IANA timezone this runtime knows about. */
function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const updateOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters.")
    .max(100, "Company name must be at most 100 characters."),

  // An untouched optional input submits "", which is not a validation failure.
  // `.trim()` precedes `.email()` so a pasted address with surrounding
  // whitespace validates rather than being rejected.
  email: z
    .union([
      z.literal(""),
      z.string().trim().email("Enter a valid email address."),
    ])
    .optional(),

  // Deliberately permissive: consultancies record landlines, mobiles and
  // extensions in a range of local formats, and rejecting them helps nobody.
  phone: z.string().trim().max(32, "Phone number is too long.").optional(),
  address: z.string().trim().max(500, "Address is too long.").optional(),

  timezone: z
    .string()
    .min(1, "Select a timezone.")
    .refine(isValidTimezone, "That timezone is not recognised."),

  currency: z
    .string()
    .trim()
    .length(3, "Use a 3-letter currency code.")
    .regex(/^[A-Za-z]{3}$/, "Use a 3-letter currency code."),
});

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

/**
 * When the AI is allowed to ring buyers, and whether it does so unprompted.
 *
 * Separate from the profile schema because it is a different decision with
 * different consequences: getting the company address wrong is embarrassing,
 * getting this wrong phones people at three in the morning.
 *
 * Hours are whole numbers in the organization's own timezone, `start`
 * inclusive and `end` exclusive — the same convention the calling-hours check
 * applies, so what is stored is what is enforced.
 */
export const updateCallingSettingsSchema = z
  .object({
    callingHoursStart: z.coerce
      .number()
      .int("Use a whole hour.")
      .min(0, "Hours run from 0 to 23.")
      .max(23, "Hours run from 0 to 23."),

    callingHoursEnd: z.coerce
      .number()
      .int("Use a whole hour.")
      .min(1, "The end hour runs from 1 to 24.")
      .max(24, "The end hour runs from 1 to 24."),

    /** Whether a newly created lead is rung the moment it is saved. */
    autoCallNewLeads: z.boolean(),
  })
  .refine((value) => value.callingHoursStart !== value.callingHoursEnd, {
    message: "Choose a window — the start and end cannot be the same hour.",
    path: ["callingHoursEnd"],
  });

export type UpdateCallingSettingsInput = z.infer<
  typeof updateCallingSettingsSchema
>;
