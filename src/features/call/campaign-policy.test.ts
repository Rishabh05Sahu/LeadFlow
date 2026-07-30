import { describe, expect, it } from "vitest";

import {
  DEFAULT_CONCURRENCY,
  MAX_CAMPAIGN_LEADS,
  MAX_CONCURRENCY,
  STALE_DIALING_MINUTES,
  campaignProgress,
  defaultCampaignName,
  isCampaignFinished,
  isDialingStale,
  slotsAvailable,
} from "@/features/call/campaign-policy";

const NOW = new Date("2026-03-01T10:00:00.000Z");

/** A date the given number of minutes before {@link NOW}. */
function minutesAgo(minutes: number): Date {
  return new Date(NOW.getTime() - minutes * 60_000);
}

describe("campaign limits", () => {
  it("caps a campaign well below a whole database", () => {
    // The cap is the difference between "this morning's list" and "everyone".
    expect(MAX_CAMPAIGN_LEADS).toBeGreaterThan(0);
    expect(MAX_CAMPAIGN_LEADS).toBeLessThanOrEqual(500);
  });

  it("defaults to fewer calls at once than it allows", () => {
    expect(DEFAULT_CONCURRENCY).toBeGreaterThanOrEqual(1);
    expect(DEFAULT_CONCURRENCY).toBeLessThan(MAX_CONCURRENCY);
  });
});

describe("slotsAvailable", () => {
  it("opens the full width when nothing is in flight", () => {
    expect(slotsAvailable(3, 0)).toBe(3);
  });

  it("counts only the unused slots", () => {
    expect(slotsAvailable(5, 2)).toBe(3);
  });

  it("gives nothing away once the width is used up", () => {
    expect(slotsAvailable(3, 3)).toBe(0);
  });

  it("never returns a negative count", () => {
    // More calls in flight than the width allows is possible after someone
    // lowers the concurrency mid-campaign. It must dial nothing, not unwind.
    expect(slotsAvailable(2, 5)).toBe(0);
  });

  it("holds the ceiling even when a campaign asks for more", () => {
    // A stored concurrency above the maximum — from a raised limit later
    // lowered — must not let an old campaign dial wider than today's rule.
    expect(slotsAvailable(MAX_CONCURRENCY + 50, 0)).toBe(MAX_CONCURRENCY);
  });

  it("treats one at a time as a strict queue", () => {
    expect(slotsAvailable(1, 0)).toBe(1);
    expect(slotsAvailable(1, 1)).toBe(0);
  });
});

describe("isDialingStale", () => {
  it("leaves a call that is still plausibly talking alone", () => {
    expect(isDialingStale(minutesAgo(STALE_DIALING_MINUTES - 1), NOW)).toBe(
      false,
    );
  });

  it("releases a call that never reported back", () => {
    expect(isDialingStale(minutesAgo(STALE_DIALING_MINUTES + 1), NOW)).toBe(
      true,
    );
  });

  it("treats a missing dial time as stale", () => {
    // An entry can only reach DIALING by being dialled, so a null timestamp is
    // itself the fault — and leaving it would block the campaign forever.
    expect(isDialingStale(null, NOW)).toBe(true);
  });

  it("gives a long conversation room to finish", () => {
    // Generous enough that a genuine site-visit negotiation is never cut off.
    expect(STALE_DIALING_MINUTES).toBeGreaterThanOrEqual(15);
  });
});

describe("isCampaignFinished", () => {
  it("is finished once nothing is queued or ringing", () => {
    expect(isCampaignFinished(0, 0)).toBe(true);
  });

  it("is not finished while a call is still ringing", () => {
    // The last call's report is what writes its outcome; completing here would
    // close the campaign before its final result exists.
    expect(isCampaignFinished(0, 1)).toBe(false);
  });

  it("is not finished while leads are still waiting", () => {
    expect(isCampaignFinished(4, 0)).toBe(false);
  });
});

describe("campaignProgress", () => {
  it("reports nothing done as zero", () => {
    expect(campaignProgress(10, 0)).toBe(0);
  });

  it("reports a half-finished list as half", () => {
    expect(campaignProgress(10, 5)).toBe(50);
  });

  it("reports a finished list as complete", () => {
    expect(campaignProgress(10, 10)).toBe(100);
  });

  it("calls an empty campaign complete rather than dividing by zero", () => {
    expect(campaignProgress(0, 0)).toBe(100);
  });

  it("never exceeds complete", () => {
    expect(campaignProgress(3, 5)).toBe(100);
  });
});

describe("defaultCampaignName", () => {
  it("names a campaign by size and date, so the list reads as a history", () => {
    const name = defaultCampaignName(NOW, 42);

    expect(name).toContain("42");
    expect(name).toContain("leads");
  });

  it("does not call a single lead plural", () => {
    expect(defaultCampaignName(NOW, 1)).toContain("1 lead");
    expect(defaultCampaignName(NOW, 1)).not.toContain("leads");
  });
});
