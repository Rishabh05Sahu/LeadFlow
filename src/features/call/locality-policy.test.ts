import { describe, expect, it } from "vitest";

import {
  localityVariants,
  normalizeLocality,
} from "@/features/call/locality-policy";

describe("normalizeLocality", () => {
  it("collapses the ways one locality gets written", () => {
    // The failure this exists for: a space between two words meant the
    // assistant told a buyer there was nothing in the area they asked about.
    const forms = [
      "Vijay Nagar",
      "vijay nagar",
      "VIJAYNAGAR",
      "Vijay  Nagar",
      "vijay-nagar",
      "Vijay.Nagar",
    ];

    for (const form of forms) {
      expect(normalizeLocality(form)).toBe("vijaynagar");
    }
  });

  it("keeps digits, which sectors and phases need", () => {
    expect(normalizeLocality("Sector 62")).toBe("sector62");
    expect(normalizeLocality("Phase-2")).toBe("phase2");
  });
});

describe("localityVariants", () => {
  it("returns the normalised term", () => {
    expect(localityVariants("Vijay Nagar")).toContain("vijaynagar");
  });

  it("reaches stock filed under a city's other name", () => {
    // A buyer says Bangalore; the listing says Bengaluru. Both must match.
    expect(localityVariants("Bangalore")).toContain("bengaluru");
    expect(localityVariants("Bengaluru")).toContain("bangalore");
  });

  it("handles aliases in both directions", () => {
    expect(localityVariants("Bombay")).toContain("mumbai");
    expect(localityVariants("Mumbai")).toContain("bombay");
    expect(localityVariants("Gurgaon")).toContain("gurugram");
    expect(localityVariants("Calcutta")).toContain("kolkata");
  });

  it("expands an alias inside a longer phrase", () => {
    expect(localityVariants("South Bangalore")).toContain("southbengaluru");
  });

  it("refuses a term too short to be a place", () => {
    // Two characters match almost every locality. Returning them would answer
    // a buyer asking about one area with flats from every other.
    expect(localityVariants("ab")).toEqual([]);
    expect(localityVariants(" ")).toEqual([]);
    expect(localityVariants("")).toEqual([]);
  });

  it("does not invent variants for a place with no alias", () => {
    expect(localityVariants("Indore")).toEqual(["indore"]);
  });
});
