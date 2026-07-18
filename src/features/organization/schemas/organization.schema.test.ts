import { describe, expect, it } from "vitest";

import { updateOrganizationSchema } from "@/features/organization/schemas/organization.schema";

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
