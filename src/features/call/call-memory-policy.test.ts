import { describe, expect, it } from "vitest";

import { summariseGap } from "@/features/call/call-memory-policy";

const NOW = new Date("2026-03-15T12:00:00.000Z");

/** An instant the given number of hours before NOW. */
function hoursAgo(hours: number): Date {
  return new Date(NOW.getTime() - hours * 3_600_000);
}

function daysAgo(days: number): Date {
  return hoursAgo(days * 24);
}

describe("summariseGap", () => {
  it("says today for a call a few hours old", () => {
    expect(summariseGap(hoursAgo(2), NOW)).toBe("earlier today");
    expect(summariseGap(hoursAgo(20), NOW)).toBe("earlier today");
  });

  it("says yesterday for a day", () => {
    expect(summariseGap(daysAgo(1), NOW)).toBe("yesterday");
  });

  it("counts days within the week", () => {
    expect(summariseGap(daysAgo(3), NOW)).toBe("3 days ago");
    expect(summariseGap(daysAgo(5), NOW)).toBe("5 days ago");
  });

  it("switches to weeks once days stop reading naturally", () => {
    // "23 days ago" is not something anybody says on a phone call.
    expect(summariseGap(daysAgo(9), NOW)).toBe("last week");
    expect(summariseGap(daysAgo(21), NOW)).toBe("3 weeks ago");
  });

  it("switches to months further out", () => {
    expect(summariseGap(daysAgo(31), NOW)).toBe("a month ago");
    expect(summariseGap(daysAgo(90), NOW)).toBe("3 months ago");
  });

  it("never says a negative or fractional gap", () => {
    // Clock skew between the app and the database is real, and "spoke to you
    // -1 days ago" said out loud is worse than any rounding error.
    const result = summariseGap(new Date(NOW.getTime() + 60_000), NOW);

    expect(result).toBe("earlier today");
    expect(result).not.toMatch(/-|\./);
  });

  it("always returns something speakable", () => {
    for (const days of [0, 1, 2, 6, 7, 13, 14, 29, 30, 59, 60, 200]) {
      const phrase = summariseGap(daysAgo(days), NOW);
      expect(phrase.length).toBeGreaterThan(0);
      expect(phrase).not.toContain("NaN");
    }
  });
});
