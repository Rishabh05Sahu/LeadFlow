import { describe, expect, it } from "vitest";

import {
  describeCadence,
  nextRunAt,
  WEEKDAY_LABELS,
} from "@/features/call/schedule-policy";

const IST = "Asia/Kolkata";

/** The local wall clock in a zone, for readable assertions. */
function localTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(instant);
}

function localWeekday(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(instant);
}

describe("nextRunAt", () => {
  it("lands on the requested local time, not the server's", () => {
    // The failure that matters: a schedule set for 10am must be 10am in
    // Bengaluru, whatever timezone the job happens to run in.
    const from = new Date("2026-03-01T00:00:00.000Z");
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [] },
      from,
    );

    expect(next).not.toBeNull();
    expect(localTime(next!, IST)).toBe("10:00");
  });

  it("is always in the future, never now", () => {
    // A next run equal to now would be due again the instant it finished, and
    // the schedule would fire in a loop.
    const from = new Date("2026-03-01T04:30:00.000Z"); // exactly 10:00 IST
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [] },
      from,
    );

    expect(next!.getTime()).toBeGreaterThan(from.getTime());
    expect(localTime(next!, IST)).toBe("10:00");
  });

  it("rolls to tomorrow once today's time has passed", () => {
    const from = new Date("2026-03-01T06:00:00.000Z"); // 11:30 IST
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [] },
      from,
    );

    const hoursAway = (next!.getTime() - from.getTime()) / 3_600_000;
    expect(hoursAway).toBeGreaterThan(20);
    expect(hoursAway).toBeLessThan(24);
  });

  it("uses today when the time is still ahead", () => {
    const from = new Date("2026-03-01T02:00:00.000Z"); // 07:30 IST
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [] },
      from,
    );

    const hoursAway = (next!.getTime() - from.getTime()) / 3_600_000;
    expect(hoursAway).toBeGreaterThan(2);
    expect(hoursAway).toBeLessThan(3);
  });

  it("honours the minute, not just the hour", () => {
    const next = nextRunAt(
      { timeZone: IST, hour: 9, minute: 45, daysOfWeek: [] },
      new Date("2026-03-01T00:00:00.000Z"),
    );

    expect(localTime(next!, IST)).toBe("09:45");
  });

  it("skips to the next allowed weekday", () => {
    // 2026-03-01 is a Sunday. A weekdays-only schedule must land on Monday.
    const from = new Date("2026-03-01T00:00:00.000Z");
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [1, 2, 3, 4, 5] },
      from,
    );

    expect(localWeekday(next!, IST)).toBe("Mon");
    expect(localTime(next!, IST)).toBe("10:00");
  });

  it("finds a weekday a full week away", () => {
    // Sunday-only, asked on a Sunday after the time has passed.
    const from = new Date("2026-03-01T06:00:00.000Z"); // Sunday 11:30 IST
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [0] },
      from,
    );

    expect(localWeekday(next!, IST)).toBe("Sun");
    const daysAway = (next!.getTime() - from.getTime()) / 86_400_000;
    expect(daysAway).toBeGreaterThan(6);
    expect(daysAway).toBeLessThan(8);
  });

  it("treats an empty weekday set as every day", () => {
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [] },
      new Date("2026-03-01T00:00:00.000Z"),
    );

    expect(next).not.toBeNull();
  });

  it("goes quiet rather than looping on an impossible weekday set", () => {
    // A malformed schedule must stop, not fire on every sweep forever.
    const next = nextRunAt(
      { timeZone: IST, hour: 10, minute: 0, daysOfWeek: [9, 42] },
      new Date("2026-03-01T00:00:00.000Z"),
    );

    expect(next).toBeNull();
  });

  it("works across a zone that observes daylight saving", () => {
    // New York moves to DST on 2026-03-08. A 9am schedule must stay 9am local
    // on both sides of the change, even though the UTC offset differs.
    const before = nextRunAt(
      { timeZone: "America/New_York", hour: 9, minute: 0, daysOfWeek: [] },
      new Date("2026-03-06T00:00:00.000Z"),
    );
    const after = nextRunAt(
      { timeZone: "America/New_York", hour: 9, minute: 0, daysOfWeek: [] },
      new Date("2026-03-10T00:00:00.000Z"),
    );

    expect(localTime(before!, "America/New_York")).toBe("09:00");
    expect(localTime(after!, "America/New_York")).toBe("09:00");
  });

  it("handles a half-hour offset zone", () => {
    // India is UTC+5:30. A naive hour-only offset calculation breaks here.
    const next = nextRunAt(
      { timeZone: IST, hour: 18, minute: 30, daysOfWeek: [] },
      new Date("2026-03-01T00:00:00.000Z"),
    );

    expect(localTime(next!, IST)).toBe("18:30");
    // 18:30 IST is exactly 13:00 UTC.
    expect(next!.toISOString()).toContain("T13:00");
  });
});

describe("describeCadence", () => {
  it("calls an empty set every day", () => {
    expect(describeCadence([], 10, 0)).toBe("Every day at 10:00");
  });

  it("calls a full week every day too", () => {
    expect(describeCadence([0, 1, 2, 3, 4, 5, 6], 9, 30)).toBe(
      "Every day at 09:30",
    );
  });

  it("lists selected days in week order", () => {
    expect(describeCadence([5, 1, 3], 10, 0)).toBe("Mon, Wed, Fri at 10:00");
  });

  it("pads the time so it reads as a clock", () => {
    expect(describeCadence([], 9, 5)).toContain("09:05");
  });

  it("labels every weekday", () => {
    expect(WEEKDAY_LABELS).toHaveLength(7);
    expect(WEEKDAY_LABELS[0]).toBe("Sun");
  });
});
