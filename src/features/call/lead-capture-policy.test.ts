import { LeadTimeline } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  mayFillFromExtraction,
  parseTimeline,
  readBudget,
  readText,
} from "@/features/call/lead-capture-policy";

describe("parseTimeline", () => {
  it("reads a month count", () => {
    expect(parseTimeline("2 months")).toBe(LeadTimeline.WITHIN_3_MONTHS);
    expect(parseTimeline("5 months")).toBe(LeadTimeline.WITHIN_6_MONTHS);
    expect(parseTimeline("10 months")).toBe(LeadTimeline.BEYOND_6_MONTHS);
  });

  it("takes the far end of a range", () => {
    // "2-3 months" means they are comfortable until the three. Bucketing them
    // at two sets a follow-up that arrives as pestering.
    expect(parseTimeline("2-3 months")).toBe(LeadTimeline.WITHIN_3_MONTHS);
    expect(parseTimeline("4-6 months")).toBe(LeadTimeline.WITHIN_6_MONTHS);
  });

  it("reads Hindi answers", () => {
    // The assistant speaks Hindi, so the buyer answers in it.
    expect(parseTimeline("2-3 महीने")).toBe(LeadTimeline.WITHIN_3_MONTHS);
    expect(parseTimeline("तुरंत चाहिए")).toBe(LeadTimeline.IMMEDIATE);
    expect(parseTimeline("अगले महीने")).toBe(LeadTimeline.IMMEDIATE);
  });

  it("treats within a month as immediate", () => {
    expect(parseTimeline("next month")).toBe(LeadTimeline.IMMEDIATE);
    expect(parseTimeline("1 month")).toBe(LeadTimeline.IMMEDIATE);
    expect(parseTimeline("ASAP")).toBe(LeadTimeline.IMMEDIATE);
  });

  it("recognises a browser", () => {
    expect(parseTimeline("just exploring")).toBe(LeadTimeline.JUST_EXPLORING);
    expect(parseTimeline("just looking around")).toBe(
      LeadTimeline.JUST_EXPLORING,
    );
    expect(parseTimeline("सिर्फ देख रहे हैं")).toBe(
      LeadTimeline.JUST_EXPLORING,
    );
  });

  it("does not read 'not immediate' as immediate", () => {
    // Exploring is checked first precisely so this cannot happen.
    expect(parseTimeline("just exploring, not immediate")).toBe(
      LeadTimeline.JUST_EXPLORING,
    );
  });

  it("reads a year as far out", () => {
    expect(parseTimeline("next year")).toBe(LeadTimeline.BEYOND_6_MONTHS);
  });

  it("leaves the field alone when nothing matches", () => {
    // Guessing a bucket the buyer never chose is worse than leaving it empty.
    expect(parseTimeline("hmm")).toBeNull();
    expect(parseTimeline("")).toBeNull();
    expect(parseTimeline(undefined)).toBeNull();
  });
});

describe("readBudget", () => {
  it("takes a plain number", () => {
    expect(readBudget(10_000_000)).toBe(10_000_000n);
  });

  it("rounds a fractional figure", () => {
    expect(readBudget(9_900_000.6)).toBe(9_900_001n);
  });

  it("strips formatting from a string", () => {
    expect(readBudget("₹1,00,00,000")).toBe(10_000_000n);
  });

  it("rejects nonsense rather than storing zero", () => {
    expect(readBudget(0)).toBeNull();
    expect(readBudget(-5)).toBeNull();
    expect(readBudget("about a crore")).toBeNull();
    expect(readBudget(undefined)).toBeNull();
    expect(readBudget(null)).toBeNull();
  });
});

describe("readText", () => {
  it("trims and keeps real text", () => {
    expect(readText("  Jayanagar ", 200)).toBe("Jayanagar");
  });

  it("rejects blanks", () => {
    expect(readText("   ", 200)).toBeNull();
    expect(readText(undefined, 200)).toBeNull();
    expect(readText(42, 200)).toBeNull();
  });

  it("truncates to what the column holds", () => {
    expect(readText("x".repeat(500), 50)).toHaveLength(50);
  });
});

describe("mayFillFromExtraction", () => {
  it("fills an empty field", () => {
    expect(mayFillFromExtraction(null)).toBe(true);
    expect(mayFillFromExtraction(undefined)).toBe(true);
    expect(mayFillFromExtraction("")).toBe(true);
    expect(mayFillFromExtraction("   ")).toBe(true);
  });

  it("never overwrites what is already known", () => {
    // The after-the-fact extraction summarises; the mid-call tool quotes. Only
    // one of those may replace a value a person or the buyer already set.
    expect(mayFillFromExtraction("Jayanagar")).toBe(false);
    expect(mayFillFromExtraction(10_000_000n)).toBe(false);
    expect(mayFillFromExtraction(false)).toBe(false);
    expect(mayFillFromExtraction(0)).toBe(false);
  });
});
