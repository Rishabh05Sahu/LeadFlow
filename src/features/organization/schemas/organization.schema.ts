import { z } from "zod";

import { AUTO_LANGUAGE } from "@/features/call/language-policy";
import { isSupportedLanguage } from "@/features/call/language-catalogue";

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

/** Voice vendors the provider can be pointed at. */
export const VOICE_PROVIDERS = ["azure", "11labs", "cartesia"] as const;

/**
 * How this consultancy sounds on the phone.
 *
 * Separate from the calling *hours* because it is a different kind of setting:
 * hours decide whether a buyer is rung at all, this decides who they think is
 * ringing. Getting it wrong means introducing yourself as somebody else.
 *
 * Every field is optional — an organization that sets none simply uses the
 * shared defaults, which is the right behaviour for the first customer and
 * every trial account after.
 */
export const updateVoiceIdentitySchema = z
  .object({
    /** What the assistant calls itself, e.g. "Aarti". */
    voiceAgentName: z
      .string()
      .trim()
      .max(40, "Keep the name short enough to say.")
      .optional(),

    /**
     * One line of credibility, said after the buyer agrees to talk.
     * Optional and never invented — a sales claim has to be the
     * consultancy's own.
     */
    voicePitch: z
      .string()
      .trim()
      .max(200, "Keep it to one line — it is said out loud.")
      .optional(),

    /** "auto" mirrors the buyer; any catalogue code is enforced strictly. */
    voiceLanguage: z
      .string()
      .trim()
      .refine(
        (value) =>
          value === "" ||
          value === AUTO_LANGUAGE ||
          isSupportedLanguage(value),
        "We do not speak that language yet.",
      )
      .optional(),

    voiceProvider: z.union([z.literal(""), z.enum(VOICE_PROVIDERS)]).optional(),

    voiceId: z
      .string()
      .trim()
      .max(120, "That does not look like a voice id.")
      .optional(),

    /** Comma-separated language codes as typed, e.g. "hi, en". */
    voiceLanguages: z
      .string()
      .trim()
      .max(120)
      .optional(),

    /** The provider's id for this consultancy's own number. */
    voicePhoneNumberId: z
      .string()
      .trim()
      .max(120)
      .optional(),

    /** A dedicated assistant, for a script that genuinely differs. */
    voiceAssistantId: z
      .string()
      .trim()
      .max(120)
      .optional(),
  })
  .refine(
    (value) =>
      // A voice id without its vendor cannot be sent anywhere, and a call that
      // fails for that reason gives no clue why.
      value.voiceId === undefined ||
      value.voiceId === "" ||
      (value.voiceProvider !== undefined && value.voiceProvider !== ""),
    {
      message: "Choose the vendor this voice belongs to.",
      path: ["voiceProvider"],
    },
  );

export type UpdateVoiceIdentityInput = z.infer<
  typeof updateVoiceIdentitySchema
>;

/**
 * Splits a typed language list into codes.
 *
 * Accepts the ways people actually type one — "hi, en", "hi en", "hi,en" —
 * because rejecting a stray space would be a pointless argument to have with
 * somebody configuring their own account.
 */
export function parseLanguageList(value: string | undefined): string[] {
  if (value === undefined) {
    return [];
  }

  return [
    ...new Set(
      value
        .split(/[,\s]+/)
        .map((code) => code.trim().toLowerCase())
        .filter((code) => /^[a-z]{2,3}$/.test(code)),
    ),
  ];
}
