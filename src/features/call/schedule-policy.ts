/**
 * When a recurring campaign next falls due.
 *
 * Kept pure and free of Prisma because this is the part that is easy to get
 * quietly wrong: a schedule set for 10am must mean 10am where the consultancy
 * is, not 10am on whichever server happens to run the job, and it must never
 * resolve to a time that has already passed — a schedule that computes a next
 * run in the past fires forever in a loop.
 */

/** Sunday is 0, matching `Date.getDay()` and every cron convention. */
export const WEEKDAY_LABELS = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

/** How far ahead to search before giving up. A week plus a day covers any set. */
const MAX_SEARCH_DAYS = 8;

/**
 * The offset, in milliseconds, between UTC and `timeZone` at a given instant.
 *
 * Derived by formatting the instant in that zone and reading the wall clock
 * back, which is the only approach that stays correct across daylight saving
 * without shipping a timezone database.
 */
function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);

  const read = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");

  // `formatToParts` renders midnight as hour 24 in some locales.
  const hour = read("hour") % 24;

  const asUtc = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    hour,
    read("minute"),
    read("second"),
  );

  return asUtc - instant.getTime();
}

/**
 * The instant at which a given local wall-clock time occurs in `timeZone`.
 *
 * Resolved in two passes: guess using the offset at the naive instant, then
 * correct using the offset actually in force at the result. One correction is
 * enough for every real zone, including the hour either side of a DST change.
 */
function instantAtLocalTime(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const naive = Date.UTC(year, month, day, hour, minute);

  const firstGuess = naive - zoneOffsetMs(new Date(naive), timeZone);
  const correction = zoneOffsetMs(new Date(firstGuess), timeZone);

  return new Date(naive - correction);
}

/** The local calendar date and weekday in `timeZone` at a given instant. */
function localDateIn(
  instant: Date,
  timeZone: string,
): { year: number; month: number; day: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(instant);

  const read = (type: string): string =>
    parts.find((part) => part.type === type)?.value ?? "";

  const weekday = WEEKDAY_LABELS.indexOf(
    read("weekday") as (typeof WEEKDAY_LABELS)[number],
  );

  return {
    year: Number(read("year")),
    month: Number(read("month")) - 1,
    day: Number(read("day")),
    weekday,
  };
}

export interface ScheduleTiming {
  timeZone: string;
  /** Local hour, 0–23. */
  hour: number;
  /** Local minute, 0–59. */
  minute: number;
  /** Allowed weekdays, Sunday 0. Empty means every day. */
  daysOfWeek: readonly number[];
}

/**
 * The next instant this schedule is due, strictly after `from`.
 *
 * Strictly after, never equal: a run that resolved to exactly now would be due
 * again the moment it finished, and the schedule would spin.
 *
 * Returns null when the weekday set is impossible to satisfy, so a malformed
 * schedule goes quiet rather than firing every sweep.
 */
export function nextRunAt(
  timing: ScheduleTiming,
  from: Date = new Date(),
): Date | null {
  const allowed = timing.daysOfWeek;

  // A set that contains no real weekday can never come round.
  if (
    allowed.length > 0 &&
    !allowed.some((day) => Number.isInteger(day) && day >= 0 && day <= 6)
  ) {
    return null;
  }

  for (let ahead = 0; ahead < MAX_SEARCH_DAYS; ahead += 1) {
    const probe = new Date(from.getTime() + ahead * 86_400_000);
    const local = localDateIn(probe, timing.timeZone);

    if (local.weekday < 0) {
      return null;
    }

    if (allowed.length > 0 && !allowed.includes(local.weekday)) {
      continue;
    }

    const candidate = instantAtLocalTime(
      timing.timeZone,
      local.year,
      local.month,
      local.day,
      timing.hour,
      timing.minute,
    );

    if (candidate.getTime() > from.getTime()) {
      return candidate;
    }
  }

  return null;
}

/** How a schedule's cadence reads in a sentence. */
export function describeCadence(
  daysOfWeek: readonly number[],
  hour: number,
  minute: number,
): string {
  const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

  if (daysOfWeek.length === 0 || daysOfWeek.length === 7) {
    return `Every day at ${time}`;
  }

  const days = [...daysOfWeek]
    .sort((a, b) => a - b)
    .map((day) => WEEKDAY_LABELS[day] ?? "?")
    .join(", ");

  return `${days} at ${time}`;
}
