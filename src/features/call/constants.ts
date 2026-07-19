import { CallDirection, CallOutcome } from "@prisma/client";

export const CALL_OUTCOME_LABELS: Record<CallOutcome, string> = {
  [CallOutcome.CONNECTED]: "Spoke with them",
  [CallOutcome.NO_ANSWER]: "No answer",
  [CallOutcome.BUSY]: "Line busy",
  [CallOutcome.VOICEMAIL]: "Left voicemail",
  [CallOutcome.CALL_BACK_LATER]: "Asked to call back",
  [CallOutcome.WRONG_NUMBER]: "Wrong number",
  [CallOutcome.NOT_INTERESTED]: "Not interested",
};

/**
 * Only the two outcomes that change what happens next carry colour: reaching
 * the buyer, and being told no.
 */
export const CALL_OUTCOME_CLASSES: Record<CallOutcome, string> = {
  [CallOutcome.CONNECTED]:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [CallOutcome.NO_ANSWER]: "bg-muted text-muted-foreground",
  [CallOutcome.BUSY]: "bg-muted text-muted-foreground",
  [CallOutcome.VOICEMAIL]: "bg-muted text-muted-foreground",
  [CallOutcome.CALL_BACK_LATER]:
    "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  [CallOutcome.WRONG_NUMBER]: "bg-muted text-muted-foreground",
  [CallOutcome.NOT_INTERESTED]: "bg-red-500/10 text-red-700 dark:text-red-300",
};

export const CALL_DIRECTION_LABELS: Record<CallDirection, string> = {
  [CallDirection.OUTBOUND]: "Outgoing",
  [CallDirection.INBOUND]: "Incoming",
};

/** Renders a duration the way a call log reads: "4 min", "45 sec". */
export function formatDuration(seconds: number): string {
  if (seconds <= 0) {
    return "—";
  }
  if (seconds < 60) {
    return `${seconds} sec`;
  }
  return `${Math.round(seconds / 60)} min`;
}
