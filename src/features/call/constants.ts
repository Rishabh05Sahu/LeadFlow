import {
  CallDirection,
  CallOutcome,
  CampaignEntryStatus,
  CampaignPauseReason,
  CampaignStatus,
} from "@prisma/client";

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

export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  [CampaignStatus.SCHEDULED]: "Scheduled",
  [CampaignStatus.RUNNING]: "Calling",
  [CampaignStatus.PAUSED]: "Paused",
  [CampaignStatus.COMPLETED]: "Finished",
  [CampaignStatus.CANCELLED]: "Stopped",
};

export const CAMPAIGN_STATUS_CLASSES: Record<CampaignStatus, string> = {
  [CampaignStatus.SCHEDULED]:
    "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  [CampaignStatus.RUNNING]:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [CampaignStatus.PAUSED]: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  [CampaignStatus.COMPLETED]: "bg-muted text-muted-foreground",
  [CampaignStatus.CANCELLED]: "bg-muted text-muted-foreground",
};

/**
 * Why a paused campaign stopped, written so the reader knows whether they need
 * to do anything about it.
 */
export const CAMPAIGN_PAUSE_LABELS: Record<CampaignPauseReason, string> = {
  [CampaignPauseReason.MANUAL]: "Paused by hand",
  [CampaignPauseReason.OUTSIDE_HOURS]:
    "Waiting for calling hours — it resumes on its own",
  [CampaignPauseReason.NO_PROVIDER]: "No voice provider is connected",
};

export const CAMPAIGN_ENTRY_LABELS: Record<CampaignEntryStatus, string> = {
  [CampaignEntryStatus.QUEUED]: "Waiting",
  [CampaignEntryStatus.DIALING]: "On the phone",
  [CampaignEntryStatus.DONE]: "Called",
  [CampaignEntryStatus.SKIPPED]: "Skipped",
  [CampaignEntryStatus.FAILED]: "Failed",
};

export const CAMPAIGN_ENTRY_CLASSES: Record<CampaignEntryStatus, string> = {
  [CampaignEntryStatus.QUEUED]: "bg-muted text-muted-foreground",
  [CampaignEntryStatus.DIALING]:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [CampaignEntryStatus.DONE]: "bg-muted text-muted-foreground",
  [CampaignEntryStatus.SKIPPED]: "bg-muted text-muted-foreground",
  [CampaignEntryStatus.FAILED]:
    "bg-red-500/10 text-red-700 dark:text-red-300",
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
