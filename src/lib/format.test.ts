import { describe, expect, it } from "vitest";

import { formatBudgetRange, formatRupees, humanizeEnum } from "@/lib/format";

describe("formatRupees", () => {
  it("uses crore above a crore", () => {
    expect(formatRupees(10_000_000)).toBe("₹1 Cr");
    expect(formatRupees(12_000_000)).toBe("₹1.2 Cr");
    expect(formatRupees(125_000_000)).toBe("₹12.5 Cr");
  });

  it("uses lakh between a lakh and a crore", () => {
    expect(formatRupees(100_000)).toBe("₹1 L");
    expect(formatRupees(8_500_000)).toBe("₹85 L");
    expect(formatRupees(4_550_000)).toBe("₹45.5 L");
  });

  it("drops trailing zeroes rather than showing ₹1.00 Cr", () => {
    expect(formatRupees(20_000_000)).toBe("₹2 Cr");
    expect(formatRupees(500_000)).toBe("₹5 L");
  });

  it("uses Indian digit grouping below a lakh", () => {
    // 1,23,456 — not 123,456.
    expect(formatRupees(123_456)).toBe("₹1.23 L");
    expect(formatRupees(99_999)).toBe("₹99,999");
    expect(formatRupees(50_000)).toBe("₹50,000");
  });

  it("handles zero", () => {
    expect(formatRupees(0)).toBe("₹0");
  });

  it("returns a placeholder for non-finite input", () => {
    expect(formatRupees(Number.NaN)).toBe("—");
    expect(formatRupees(Number.POSITIVE_INFINITY)).toBe("—");
  });
});

describe("formatBudgetRange", () => {
  it("renders a full range", () => {
    expect(formatBudgetRange(8_000_000, 12_000_000)).toBe("₹80 L – ₹1.2 Cr");
  });

  it("collapses an equal range to one figure", () => {
    expect(formatBudgetRange(10_000_000, 10_000_000)).toBe("₹1 Cr");
  });

  it("reads correctly when only a minimum is known", () => {
    // "1 crore and above" is a thing buyers say.
    expect(formatBudgetRange(10_000_000, null)).toBe("₹1 Cr+");
  });

  it("reads correctly when only a maximum is known", () => {
    expect(formatBudgetRange(null, 8_000_000)).toBe("Up to ₹80 L");
  });

  it("returns a placeholder when the budget is unknown", () => {
    expect(formatBudgetRange(null, null)).toBe("—");
  });
});

describe("humanizeEnum", () => {
  it("turns an UPPER_SNAKE member into readable text", () => {
    expect(humanizeEnum("SITE_VISIT_SCHEDULED")).toBe("Site Visit Scheduled");
    expect(humanizeEnum("NEW")).toBe("New");
  });
});
