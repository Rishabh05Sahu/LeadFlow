import { CallStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  NON_TERMINAL_STATUSES,
  failureNote,
  hasEnded,
  isStartFailure,
  liveStatusFor,
} from "@/features/call/call-status-policy";

/** The reason Twilio actually returns for an unverified trial destination. */
const TRIAL_FAILURE = "call.start.error-get-transport";

describe("isStartFailure", () => {
  it("recognises a call that died before it rang", () => {
    // The failure this whole path exists for: no report ever follows, so if
    // this returns false the call sits at "queued" forever.
    expect(isStartFailure(TRIAL_FAILURE)).toBe(true);
  });

  it("treats an ordinary hang-up as not a start failure", () => {
    // These arrive with a full report carrying the transcript and outcome, and
    // that report — not the status update — is what must settle them.
    for (const reason of [
      "customer-ended-call",
      "assistant-ended-call",
      "customer-busy",
      "customer-did-not-answer",
      "silence-timed-out",
    ]) {
      expect(isStartFailure(reason)).toBe(false);
    }
  });

  it("catches unfamiliar reasons that say something went wrong", () => {
    // Providers add reasons freely. A new one must not be waved through as a
    // normal hang-up merely because nobody has seen it before.
    for (const reason of [
      "pipeline-error-openai-llm-failed",
      "twilio-failed-to-connect-call",
      "assistant-not-valid",
      "call.start.error-vapifault-transport-never-connected",
    ]) {
      expect(isStartFailure(reason)).toBe(true);
    }
  });

  it("is case-insensitive", () => {
    expect(isStartFailure("Call.Start.Error-Get-Transport")).toBe(true);
  });

  it("says nothing when there is no reason at all", () => {
    // Without a reason there is no evidence of failure, and guessing would
    // mark good calls failed.
    expect(isStartFailure(null)).toBe(false);
  });
});

describe("liveStatusFor", () => {
  it("maps the provider's live words onto stored statuses", () => {
    expect(liveStatusFor("ringing")).toBe(CallStatus.RINGING);
    expect(liveStatusFor("in-progress")).toBe(CallStatus.IN_PROGRESS);
    expect(liveStatusFor("queued")).toBe(CallStatus.QUEUED);
  });

  it("refuses to decide anything about an ended call", () => {
    // "ended" alone cannot tell a good conversation from a dead number, so it
    // is settled elsewhere — by the report, or by the start-failure rule.
    expect(liveStatusFor("ended")).toBeNull();
  });

  it("ignores a status it does not recognise", () => {
    expect(liveStatusFor("forwarding")).toBeNull();
    expect(liveStatusFor("")).toBeNull();
  });
});

describe("hasEnded", () => {
  it("recognises the end of a call", () => {
    expect(hasEnded("ended")).toBe(true);
    expect(hasEnded("Ended")).toBe(true);
  });

  it("does not treat a live call as finished", () => {
    expect(hasEnded("in-progress")).toBe(false);
    expect(hasEnded("ringing")).toBe(false);
  });
});

describe("NON_TERMINAL_STATUSES", () => {
  it("excludes statuses a call must never be dragged back from", () => {
    // The guard that stops a late status update overwriting a completed call.
    expect(NON_TERMINAL_STATUSES).not.toContain(CallStatus.COMPLETED);
    expect(NON_TERMINAL_STATUSES).not.toContain(CallStatus.FAILED);
    expect(NON_TERMINAL_STATUSES).not.toContain(CallStatus.MISSED);
  });

  it("includes every status a call can still move on from", () => {
    expect(NON_TERMINAL_STATUSES).toContain(CallStatus.QUEUED);
    expect(NON_TERMINAL_STATUSES).toContain(CallStatus.RINGING);
    expect(NON_TERMINAL_STATUSES).toContain(CallStatus.IN_PROGRESS);
  });
});

describe("failureNote", () => {
  it("prefers the carrier's own sentence", () => {
    // This is the one that tells a salesperson what to actually do.
    const note = failureNote(
      TRIAL_FAILURE,
      "Couldn't Create Twilio Call. Twilio Error: The number +918982597809 is unverified. Trial accounts may only make calls to verified numbers.",
    );

    expect(note).toContain("unverified");
    expect(note).toContain("Trial accounts");
  });

  it("falls back to the machine reason when there is no sentence", () => {
    const note = failureNote(TRIAL_FAILURE, null);

    expect(note).toContain(TRIAL_FAILURE);
  });

  it("still says something when the provider explains nothing", () => {
    expect(failureNote(null, null)).toBeTruthy();
  });

  it("ignores an empty message rather than showing a blank note", () => {
    expect(failureNote(TRIAL_FAILURE, "   ")).toContain(TRIAL_FAILURE);
  });

  it("keeps the note short enough to store", () => {
    const note = failureNote(TRIAL_FAILURE, "x".repeat(5_000));

    expect(note.length).toBeLessThanOrEqual(500);
  });
});
