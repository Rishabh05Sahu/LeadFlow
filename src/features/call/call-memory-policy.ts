/**
 * How long ago the last call was, said the way a person would say it.
 *
 * Pure and separate because the phrasing is read aloud to a buyer. "You spoke
 * 2.3 days ago" is the kind of thing that makes a caller sound like software,
 * and the rounding is easy to get subtly wrong at the boundaries.
 */
export function summariseGap(previous: Date, now: Date): string {
  const minutes = Math.max(
    0,
    Math.round((now.getTime() - previous.getTime()) / 60_000),
  );

  if (minutes < 90) {
    return "earlier today";
  }

  const hours = Math.round(minutes / 60);

  if (hours < 24) {
    return "earlier today";
  }

  const days = Math.round(hours / 24);

  if (days === 1) {
    return "yesterday";
  }

  if (days < 7) {
    return `${String(days)} days ago`;
  }

  if (days < 14) {
    return "last week";
  }

  if (days < 30) {
    // Weeks read better than "23 days" at this distance. Past a month they
    // stop reading naturally too — nobody says "six weeks ago" on a call.
    return `${String(Math.round(days / 7))} weeks ago`;
  }

  const months = Math.round(days / 30);

  return months === 1 ? "a month ago" : `${String(months)} months ago`;
}
