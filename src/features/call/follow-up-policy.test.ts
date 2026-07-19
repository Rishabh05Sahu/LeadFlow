import { CallOutcome, TaskPriority } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  didConnect,
  followUpDueAt,
  followUpPolicyFor,
} from "@/features/call/follow-up-policy";

const CALLED_AT = new Date("2026-03-01T10:00:00.000Z");

/** Hours between two dates, for readable assertions. */
function hoursBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / 3_600_000;
}

describe("follow-up policy", () => {
  it("covers every outcome", () => {
    // A missing entry would mean an outcome that silently schedules nothing.
    for (const outcome of Object.values(CallOutcome)) {
      expect(followUpPolicyFor(outcome)).toBeDefined();
      expect(followUpPolicyFor(outcome).taskTitle).toBeTruthy();
    }
  });

  it("always chases an unanswered call", () => {
    // The product exists because this is where leads get lost.
    for (const outcome of [
      CallOutcome.NO_ANSWER,
      CallOutcome.BUSY,
      CallOutcome.VOICEMAIL,
    ]) {
      const policy = followUpPolicyFor(outcome);
      expect(policy.followUpByDefault).toBe(true);
      expect(policy.followUpAfterHours).toBeGreaterThan(0);
    }
  });

  it("chases a busy line sooner than a voicemail", () => {
    // A busy line means they are holding their phone right now.
    expect(followUpPolicyFor(CallOutcome.BUSY).followUpAfterHours).toBeLessThan(
      followUpPolicyFor(CallOutcome.VOICEMAIL).followUpAfterHours,
    );
  });

  it("treats an unanswered call as high priority", () => {
    expect(followUpPolicyFor(CallOutcome.NO_ANSWER).priority).toBe(
      TaskPriority.HIGH,
    );
  });

  it("never auto-chases someone who said no", () => {
    for (const outcome of [
      CallOutcome.NOT_INTERESTED,
      CallOutcome.WRONG_NUMBER,
    ]) {
      const policy = followUpPolicyFor(outcome);
      expect(policy.followUpByDefault).toBe(false);
      expect(policy.stopCalling).toBe(true);
    }
  });

  it("marks only the refusal outcomes as stop-calling", () => {
    for (const outcome of [
      CallOutcome.CONNECTED,
      CallOutcome.NO_ANSWER,
      CallOutcome.BUSY,
      CallOutcome.VOICEMAIL,
      CallOutcome.CALL_BACK_LATER,
    ]) {
      expect(followUpPolicyFor(outcome).stopCalling).toBe(false);
    }
  });

  it("does not assume a follow-up after a real conversation", () => {
    // What happens next depends on what was said, so it is offered, not forced.
    expect(followUpPolicyFor(CallOutcome.CONNECTED).followUpByDefault).toBe(
      false,
    );
  });
});

describe("followUpDueAt", () => {
  it("honours a promised callback time over the default", () => {
    const promised = new Date("2026-03-03T15:30:00.000Z");

    // The buyer said when. Overriding that is how a consultancy loses trust.
    expect(
      followUpDueAt(CallOutcome.CALL_BACK_LATER, CALLED_AT, promised),
    ).toEqual(promised);
  });

  it("honours a promised time even for outcomes that normally stop", () => {
    const promised = new Date("2026-03-05T09:00:00.000Z");

    expect(
      followUpDueAt(CallOutcome.NOT_INTERESTED, CALLED_AT, promised),
    ).toEqual(promised);
  });

  it("uses the policy delay when nothing was promised", () => {
    const due = followUpDueAt(CallOutcome.NO_ANSWER, CALLED_AT);

    expect(due).not.toBeNull();
    expect(hoursBetween(CALLED_AT, due as Date)).toBe(
      followUpPolicyFor(CallOutcome.NO_ANSWER).followUpAfterHours,
    );
  });

  it("returns null for outcomes that should not be chased", () => {
    expect(followUpDueAt(CallOutcome.NOT_INTERESTED, CALLED_AT)).toBeNull();
    expect(followUpDueAt(CallOutcome.WRONG_NUMBER, CALLED_AT)).toBeNull();
  });

  it("does not mutate the call time it was given", () => {
    const before = CALLED_AT.getTime();
    followUpDueAt(CallOutcome.NO_ANSWER, CALLED_AT);
    expect(CALLED_AT.getTime()).toBe(before);
  });
});

describe("didConnect", () => {
  it("counts outcomes where the buyer was actually reached", () => {
    // Being told no is still a conversation; it counts as contact.
    expect(didConnect(CallOutcome.CONNECTED)).toBe(true);
    expect(didConnect(CallOutcome.CALL_BACK_LATER)).toBe(true);
    expect(didConnect(CallOutcome.NOT_INTERESTED)).toBe(true);
  });

  it("does not count a call that never reached anyone", () => {
    // Counting these would make a stale lead look freshly worked.
    expect(didConnect(CallOutcome.NO_ANSWER)).toBe(false);
    expect(didConnect(CallOutcome.BUSY)).toBe(false);
    expect(didConnect(CallOutcome.VOICEMAIL)).toBe(false);
    expect(didConnect(CallOutcome.WRONG_NUMBER)).toBe(false);
  });
});
