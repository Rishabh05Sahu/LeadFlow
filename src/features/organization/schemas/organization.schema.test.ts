import { describe, expect, it } from "vitest";

import { updateCallingSettingsSchema, updateOrganizationSchema } from "@/features/organization/schemas/organization.schema";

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
