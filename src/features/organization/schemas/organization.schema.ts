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
