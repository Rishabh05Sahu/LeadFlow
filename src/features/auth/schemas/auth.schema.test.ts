import { describe, expect, it } from "vitest";

import {
  passwordSchema,
  signInSchema,
  signUpSchema,
} from "@/features/auth/schemas/auth.schema";

describe("passwordSchema", () => {
  it("accepts a password meeting the policy", () => {
    expect(passwordSchema.safeParse("blueharbour7").success).toBe(true);
  });

  it("rejects a password shorter than the minimum", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
  });

  it("requires both a letter and a number", () => {
    expect(passwordSchema.safeParse("1234567890").success).toBe(false);
    expect(passwordSchema.safeParse("abcdefghij").success).toBe(false);
  });

  it("rejects a password longer than bcrypt's 72-byte input limit", () => {
    // Beyond 72 bytes bcrypt silently ignores the remainder, so a longer
    // password would be weaker than it appears.
    expect(passwordSchema.safeParse("a1".repeat(40)).success).toBe(false);
  });
});

describe("signInSchema", () => {
  it("normalises the email to lowercase", () => {
    const result = signInSchema.parse({
      email: "  Priya@Skyline.COM  ",
      password: "anything",
    });

    expect(result.email).toBe("priya@skyline.com");
  });

  it("rejects a malformed email", () => {
    expect(
      signInSchema.safeParse({ email: "nope", password: "anything" }).success,
    ).toBe(false);
  });

  it("does not apply the password policy when signing in", () => {
    // Existing accounts may predate a policy change; sign-in must not lock
    // them out on validation.
    expect(
      signInSchema.safeParse({ email: "a@b.com", password: "x" }).success,
    ).toBe(true);
  });

  it("rejects an empty password", () => {
    expect(
      signInSchema.safeParse({ email: "a@b.com", password: "" }).success,
    ).toBe(false);
  });
});

describe("signUpSchema", () => {
  const VALID = {
    name: "Priya Sharma",
    organizationName: "Skyline Realty",
    email: "priya@skyline.com",
    password: "blueharbour7",
    confirmPassword: "blueharbour7",
  } as const;

  it("accepts a valid registration", () => {
    expect(signUpSchema.safeParse(VALID).success).toBe(true);
  });

  it("rejects mismatched passwords and blames the confirmation field", () => {
    const result = signUpSchema.safeParse({
      ...VALID,
      confirmPassword: "different1",
    });

    expect(result.success).toBe(false);

    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["confirmPassword"]);
    }
  });

  it("enforces the password policy on registration", () => {
    expect(
      signUpSchema.safeParse({
        ...VALID,
        password: "weak",
        confirmPassword: "weak",
      }).success,
    ).toBe(false);
  });

  it("requires a company name", () => {
    expect(
      signUpSchema.safeParse({ ...VALID, organizationName: "" }).success,
    ).toBe(false);
  });
});
