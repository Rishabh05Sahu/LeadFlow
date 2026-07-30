/**
 * The rules a bulk calling campaign runs by.
 *
 * Kept pure and free of Prisma so the decisions that matter — how many calls
 * may be in flight, when a dialled call is presumed lost, when a campaign is
 * finished — can be read and tested on their own. The service does the
 * database work; this decides what the database work should be.
 */

/**
 * Most leads one campaign may hold.
 *
 * A cap is the difference between "call this morning's list" and "call the
 * entire database", and the second one is only ever an accident.
 */
export const MAX_CAMPAIGN_LEADS = 200;

/**
 * Most calls allowed in flight at once.
 *
 * Well under what a voice provider will sell, because the binding constraint
 * is rarely the provider: it is how many buyers the team can pick up after,
 * and how much of a spam signal one number wants to send.
 */
export const MAX_CONCURRENCY = 10;

export const DEFAULT_CONCURRENCY = 3;

/**
 * How far ahead a campaign may be scheduled.
 *
 * Far enough to line up next week's list, short enough that a campaign built
 * against today's filters cannot fire against a pipeline nobody recognises.
 */
export const MAX_SCHEDULE_AHEAD_DAYS = 30;

export const MAX_SCHEDULE_AHEAD_MS =
  MAX_SCHEDULE_AHEAD_DAYS * 24 * 60 * 60 * 1000;

/**
 * How long a dialled entry may wait for its end-of-call report before it is
 * presumed lost.
 *
 * Campaigns advance when a call reports back, so a report that never arrives
 * would otherwise hold a slot forever and stall the queue. Generous enough
 * that a genuinely long conversation is never cut off.
 */
export const STALE_DIALING_MINUTES = 30;

/** How many more calls this campaign may place right now. */
export function slotsAvailable(concurrency: number, inFlight: number): number {
  return Math.max(0, Math.min(concurrency, MAX_CONCURRENCY) - inFlight);
}

/**
 * Whether a dialled entry has waited too long for its report.
 *
 * An entry with no `dialedAt` is treated as stale: it is in a state it could
 * only have reached by being dialled, so the missing timestamp is itself the
 * fault, and leaving it would block the campaign permanently.
 */
export function isDialingStale(dialedAt: Date | null, now: Date): boolean {
  if (dialedAt === null) {
    return true;
  }

  return now.getTime() - dialedAt.getTime() > STALE_DIALING_MINUTES * 60_000;
}

/** A campaign is finished once nothing is queued and nothing is still ringing. */
export function isCampaignFinished(queued: number, inFlight: number): boolean {
  return queued === 0 && inFlight === 0;
}

/** Share of a campaign's list that has been dealt with, 0–100. */
export function campaignProgress(total: number, settled: number): number {
  if (total <= 0) {
    return 100;
  }

  return Math.min(100, Math.round((settled / total) * 100));
}

/**
 * An hour of the day, written the way the calling-hours setting reads.
 *
 * Used in the message a person sees when a campaign will not start yet, so it
 * matches the numbers they set rather than a 24-hour clock they did not.
 */
export function formatHour(hour: number): string {
  const normalised = ((hour % 24) + 24) % 24;
  const suffix = normalised < 12 ? "am" : "pm";
  const twelve = normalised % 12 === 0 ? 12 : normalised % 12;

  return `${String(twelve)}${suffix}`;
}

/** Default name for a campaign, so the list reads as a history. */
export function defaultCampaignName(now: Date, leadCount: number): string {
  const date = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
  }).format(now);

  return `${String(leadCount)} ${leadCount === 1 ? "lead" : "leads"} · ${date}`;
}
