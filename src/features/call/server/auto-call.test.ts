import { describe, expect, it } from "vitest";

import { isWithinCallingHours } from "@/features/call/server/auto-call.service";

/** 09:30 in Kolkata (UTC+5:30) is 04:00 UTC. */
const MORNING_IST = new Date("2026-07-20T04:00:00.000Z");
/** 02:30 in Kolkata is 21:00 UTC the previous day. */
const NIGHT_IST = new Date("2026-07-19T21:00:00.000Z");
/** 20:30 in Kolkata is 15:00 UTC. */
const EVENING_IST = new Date("2026-07-20T15:00:00.000Z");

describe("isWithinCallingHours", () => {
  it("allows a call during business hours", () => {
    expect(isWithinCallingHours("Asia/Kolkata", 9, 20, MORNING_IST)).toBe(true);
  });

  it("refuses to ring a buyer in the middle of the night", () => {
    // The failure that matters. An automated dialler will do this every single
    // time unless told not to, and it loses the deal the call was meant to win.
    expect(isWithinCallingHours("Asia/Kolkata", 9, 20, NIGHT_IST)).toBe(false);
  });

  it("treats the end hour as exclusive", () => {
    // 20:30 local is past a window that ends at 20:00.
    expect(isWithinCallingHours("Asia/Kolkata", 9, 20, EVENING_IST)).toBe(
      false,
    );
    expect(isWithinCallingHours("Asia/Kolkata", 9, 21, EVENING_IST)).toBe(true);
  });

  it("evaluates in the organization's timezone, not the server's", () => {
    // The same instant is night in Kolkata and afternoon in New York, so the
    // answer must differ. A server in one region cannot decide for a
    // consultancy in another.
    expect(isWithinCallingHours("Asia/Kolkata", 9, 20, NIGHT_IST)).toBe(false);
    expect(isWithinCallingHours("America/New_York", 9, 20, NIGHT_IST)).toBe(
      true,
    );
  });

  it("supports a window that wraps midnight", () => {
    // 02:30 IST falls inside 22:00–06:00.
    expect(isWithinCallingHours("Asia/Kolkata", 22, 6, NIGHT_IST)).toBe(true);
    expect(isWithinCallingHours("Asia/Kolkata", 22, 6, MORNING_IST)).toBe(
      false,
    );
  });

  it("refuses rather than permits when the timezone is unrecognised", () => {
    // Failing open here would authorise calls at any hour, so an unusable
    // timezone has to block rather than wave through.
    expect(isWithinCallingHours("Mars/Olympus", 0, 24, MORNING_IST)).toBe(
      false,
    );
  });

  it("permits any hour when the window covers the full day", () => {
    expect(isWithinCallingHours("Asia/Kolkata", 0, 24, NIGHT_IST)).toBe(true);
  });
});
