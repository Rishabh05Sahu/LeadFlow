import { CallStatus } from "@prisma/client";

/**
 * How a provider's live status message maps onto a stored call.
 *
 * Kept pure and free of Prisma so the one decision that matters here — whether
 * a call ended in a way that will never produce an end-of-call report — can be
 * read and tested on its own.
 *
 * The distinction exists because the two kinds of ending are settled by
 * different things. A call that rang and finished reports back with a
 * transcript, and that report is the authoritative record. A call that never
 * started reports nothing at all: the status update is the only word we will
 * ever get, and without acting on it the call sits at "queued" forever and its
 * campaign slot is held until the sweeper times it out.
 */

/** Statuses that mean the call is over, whatever the reason. */
const ENDED = "ended";

/**
 * Reasons that mean the call never got off the ground.
 *
 * Matched on shape rather than an exhaustive list: providers add reasons
 * freely, and a new one that says "error" must not be treated as a normal
 * hang-up simply because nobody has seen it before.
 */
export function isStartFailure(endedReason: string | null): boolean {
  if (endedReason === null) {
    return false;
  }

  const reason = endedReason.toLowerCase();

  return (
    reason.startsWith("call.start") ||
    reason.includes("error") ||
    reason.includes("failed") ||
    reason.includes("invalid") ||
    // Misconfiguration — a missing or malformed assistant, a number the
    // provider will not accept. The call never starts, so no report follows.
    reason.includes("not-valid") ||
    reason.includes("not-found")
  );
}

/**
 * The stored status a live provider status implies, or null to leave the call
 * alone.
 *
 * Null for `ended`: an ended call is settled either by its report or by
 * {@link isStartFailure}, never by the bare status, because "ended" alone
 * cannot distinguish a good conversation from a number that does not exist.
 */
export function liveStatusFor(providerStatus: string): CallStatus | null {
  switch (providerStatus.toLowerCase()) {
    case "queued":
      return CallStatus.QUEUED;
    case "ringing":
      return CallStatus.RINGING;
    case "in-progress":
      return CallStatus.IN_PROGRESS;
    default:
      return null;
  }
}

/** Whether the provider says the call is over. */
export function hasEnded(providerStatus: string): boolean {
  return providerStatus.toLowerCase() === ENDED;
}

/**
 * Statuses a call may still be moved out of.
 *
 * A call that already carries its report is finished, and a redelivered — or
 * late — status message must not drag it back to a worse one.
 */
export const NON_TERMINAL_STATUSES: readonly CallStatus[] = [
  CallStatus.QUEUED,
  CallStatus.RINGING,
  CallStatus.IN_PROGRESS,
];

/**
 * Turns a provider's failure reason into something a salesperson can act on.
 *
 * The raw reason is kept too, in its own column. This is the sentence that
 * appears in the call log, and "call.start.error-get-transport" tells the
 * person reading it nothing about what to do next.
 */
export function failureNote(
  endedReason: string | null,
  endedMessage: string | null,
): string {
  if (endedMessage !== null && endedMessage.trim() !== "") {
    return endedMessage.trim().slice(0, 500);
  }

  if (endedReason !== null && endedReason.trim() !== "") {
    return `The call could not be placed (${endedReason.trim()}).`;
  }

  return "The call could not be placed.";
}
