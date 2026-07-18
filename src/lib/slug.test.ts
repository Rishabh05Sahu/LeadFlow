import { describe, expect, it, vi } from "vitest";

import { slugify, uniqueSlug } from "@/lib/slug";

describe("slugify", () => {
  it("lowercases and hyphenates", () => {
    expect(slugify("Skyline Realty")).toBe("skyline-realty");
  });

  it("strips diacritics rather than dropping the letters", () => {
    expect(slugify("Gurgaon Realtÿ")).toBe("gurgaon-realty");
  });

  it("collapses runs of punctuation into a single hyphen", () => {
    expect(slugify("A & B  //  Properties")).toBe("a-b-properties");
  });

  it("trims leading and trailing hyphens", () => {
    expect(slugify("  ...Prime Estates!  ")).toBe("prime-estates");
  });

  it("caps length so slugs stay usable in URLs", () => {
    expect(slugify("a".repeat(200))).toHaveLength(48);
  });

  it("returns an empty string when nothing survives", () => {
    expect(slugify("!!!")).toBe("");
    expect(slugify("")).toBe("");
  });
});

describe("uniqueSlug", () => {
  it("uses the base slug when it is free", async () => {
    const isTaken = vi.fn().mockResolvedValue(false);
    await expect(uniqueSlug("Skyline Realty", isTaken)).resolves.toBe(
      "skyline-realty",
    );
  });

  it("appends a counter until it finds a free slug", async () => {
    const taken = new Set(["skyline-realty", "skyline-realty-2"]);
    const isTaken = async (candidate: string) => taken.has(candidate);

    await expect(uniqueSlug("Skyline Realty", isTaken)).resolves.toBe(
      "skyline-realty-3",
    );
  });

  it("falls back to a placeholder when the name yields no slug", async () => {
    const isTaken = vi.fn().mockResolvedValue(false);
    await expect(uniqueSlug("!!!", isTaken)).resolves.toBe("org");
  });

  it("falls back to a random discriminator once variants are exhausted", async () => {
    // Every candidate is taken, forcing the loop to give up.
    const isTaken = vi.fn().mockResolvedValue(true);

    const result = await uniqueSlug("Common Name", isTaken);

    expect(result).toMatch(/^common-name-[0-9a-f]{8}$/);
  });
});
