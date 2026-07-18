import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "@/lib/auth/password";

describe("password hashing", () => {
  it("verifies a correct password", async () => {
    const hash = await hashPassword("correct horse battery");
    await expect(verifyPassword("correct horse battery", hash)).resolves.toBe(
      true,
    );
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("correct horse battery");
    await expect(verifyPassword("wrong horse battery", hash)).resolves.toBe(
      false,
    );
  });

  it("never stores the plaintext", async () => {
    const plaintext = "correct horse battery";
    const hash = await hashPassword(plaintext);

    expect(hash).not.toContain(plaintext);
    expect(hash.startsWith("$2")).toBe(true);
  });

  it("salts, so the same password hashes differently each time", async () => {
    const [first, second] = await Promise.all([
      hashPassword("same password"),
      hashPassword("same password"),
    ]);

    expect(first).not.toBe(second);
  });

  it("returns false for an account with no password set", async () => {
    await expect(verifyPassword("anything", null)).resolves.toBe(false);
  });

  it("still does comparison work when the hash is null", async () => {
    // The dummy-hash path exists so a passwordless account cannot be
    // identified by how quickly the request returns. If it ever short-circuits,
    // this drops to roughly zero.
    const started = performance.now();
    await verifyPassword("anything", null);
    const elapsed = performance.now() - started;

    expect(elapsed).toBeGreaterThan(20);
  });

  it("is case sensitive", async () => {
    const hash = await hashPassword("CaseSensitive1");
    await expect(verifyPassword("casesensitive1", hash)).resolves.toBe(false);
  });
});
