import { describe, expect, it } from "vitest";

import {
  parseLanguageList,
  updateCallingSettingsSchema,
  updateOrganizationSchema,
  updateVoiceIdentitySchema,
} from "@/features/organization/schemas/organization.schema";

/** A payload that passes, so each test can vary one field at a time. */
const VALID = {
  name: "Skyline Realty",
  email: "hello@skyline.com",
  phone: "+91 98765 43210",
  address: "MG Road, Bengaluru",
  timezone: "Asia/Kolkata",
  currency: "INR",
} as const;

describe("updateOrganizationSchema", () => {
  it("accepts a complete profile", () => {
    expect(updateOrganizationSchema.safeParse(VALID).success).toBe(true);
  });

  it("accepts a profile with only the required fields", () => {
    const result = updateOrganizationSchema.safeParse({
      name: VALID.name,
      timezone: VALID.timezone,
      currency: VALID.currency,
    });

    expect(result.success).toBe(true);
  });

  it("treats an untouched optional input as absent, not invalid", () => {
    const result = updateOrganizationSchema.safeParse({
      ...VALID,
      email: "",
      phone: "",
      address: "",
    });

    expect(result.success).toBe(true);
  });

  it("accepts an email pasted with surrounding whitespace", () => {
    const result = updateOrganizationSchema.safeParse({
      ...VALID,
      email: "  hello@skyline.com  ",
    });

    expect(result.success).toBe(true);
  });

  it("rejects a malformed email", () => {
    const result = updateOrganizationSchema.safeParse({
      ...VALID,
      email: "not-an-email",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a name that is too short", () => {
    expect(
      updateOrganizationSchema.safeParse({ ...VALID, name: "A" }).success,
    ).toBe(false);
  });

  it("rejects an unknown timezone", () => {
    expect(
      updateOrganizationSchema.safeParse({ ...VALID, timezone: "Mars/Olympus" })
        .success,
    ).toBe(false);
  });

  it("accepts other valid IANA timezones", () => {
    for (const timezone of ["UTC", "America/New_York", "Europe/London"]) {
      expect(
        updateOrganizationSchema.safeParse({ ...VALID, timezone }).success,
      ).toBe(true);
    }
  });

  it("rejects a currency code of the wrong shape", () => {
    for (const currency of ["IN", "INRR", "1NR", ""]) {
      expect(
        updateOrganizationSchema.safeParse({ ...VALID, currency }).success,
      ).toBe(false);
    }
  });

  it("keeps input and output types identical", () => {
    // The resolver contract depends on this: adding a `.transform()` would
    // silently break `useForm`'s typing. Parsing must not reshape the value.
    const result = updateOrganizationSchema.parse(VALID);
    expect(result).toEqual(VALID);
  });
});

describe("calling settings", () => {
  const valid = {
    callingHoursStart: 9,
    callingHoursEnd: 20,
    autoCallNewLeads: false,
  };

  it("accepts an ordinary working window", () => {
    expect(updateCallingSettingsSchema.safeParse(valid).success).toBe(true);
  });

  it("allows a window that closes at midnight", () => {
    // 24 is the exclusive end of the day, not an invalid 25th hour.
    expect(
      updateCallingSettingsSchema.safeParse({ ...valid, callingHoursEnd: 24 })
        .success,
    ).toBe(true);
  });

  it("rejects a window with no width", () => {
    // Start equal to end would either call always or never, depending on how
    // the check reads it. Neither is what anybody meant.
    const result = updateCallingSettingsSchema.safeParse({
      ...valid,
      callingHoursStart: 9,
      callingHoursEnd: 9,
    });

    expect(result.success).toBe(false);
  });

  it("rejects hours outside the clock", () => {
    expect(
      updateCallingSettingsSchema.safeParse({ ...valid, callingHoursStart: 24 })
        .success,
    ).toBe(false);
    expect(
      updateCallingSettingsSchema.safeParse({ ...valid, callingHoursEnd: 25 })
        .success,
    ).toBe(false);
    expect(
      updateCallingSettingsSchema.safeParse({ ...valid, callingHoursStart: -1 })
        .success,
    ).toBe(false);
  });

  it("rejects a fractional hour", () => {
    expect(
      updateCallingSettingsSchema.safeParse({
        ...valid,
        callingHoursStart: 9.5,
      }).success,
    ).toBe(false);
  });

  it("coerces the numbers a select sends as strings", () => {
    const result = updateCallingSettingsSchema.safeParse({
      callingHoursStart: "9",
      callingHoursEnd: "20",
      autoCallNewLeads: true,
    });

    expect(result.success).toBe(true);
    expect(result.data?.callingHoursStart).toBe(9);
  });
});

describe("voice identity", () => {
  it("accepts an organization with no overrides at all", () => {
    // The normal case for a first customer and every trial account.
    expect(updateVoiceIdentitySchema.safeParse({}).success).toBe(true);
  });

  it("accepts a full identity", () => {
    const result = updateVoiceIdentitySchema.safeParse({
      voiceAgentName: "Aarti",
      voiceProvider: "azure",
      voiceId: "hi-IN-AartiNeural",
      voiceLanguages: "hi, en",
      voicePhoneNumberId: "num-1",
    });

    expect(result.success).toBe(true);
  });

  it("refuses a voice with no vendor", () => {
    // A voice id sent to the wrong vendor fails the call outright rather than
    // falling back, and the error gives no clue why.
    const result = updateVoiceIdentitySchema.safeParse({
      voiceId: "hi-IN-AartiNeural",
    });

    expect(result.success).toBe(false);
  });

  it("allows clearing the voice back to the default", () => {
    expect(
      updateVoiceIdentitySchema.safeParse({ voiceId: "", voiceProvider: "" })
        .success,
    ).toBe(true);
  });

  it("rejects a vendor it cannot call", () => {
    expect(
      updateVoiceIdentitySchema.safeParse({
        voiceProvider: "some-vendor",
        voiceId: "x",
      }).success,
    ).toBe(false);
  });

  it("keeps the agent name short enough to say", () => {
    expect(
      updateVoiceIdentitySchema.safeParse({ voiceAgentName: "a".repeat(60) })
        .success,
    ).toBe(false);
  });
});

describe("parseLanguageList", () => {
  it("reads the ways people actually type a list", () => {
    for (const input of ["hi, en", "hi,en", "hi en", " hi , en "]) {
      expect(parseLanguageList(input)).toEqual(["hi", "en"]);
    }
  });

  it("lowercases and de-duplicates", () => {
    expect(parseLanguageList("HI, hi, En")).toEqual(["hi", "en"]);
  });

  it("drops anything that is not a language code", () => {
    // A stray word must not reach the transcriber as a language.
    expect(parseLanguageList("hi, english!, 12, en")).toEqual(["hi", "en"]);
  });

  it("returns nothing for nothing", () => {
    expect(parseLanguageList(undefined)).toEqual([]);
    expect(parseLanguageList("")).toEqual([]);
  });
});
