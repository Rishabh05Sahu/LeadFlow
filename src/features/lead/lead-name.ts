/**
 * The name to actually say on a call.
 *
 * Leads arrive with whatever a portal captured — "Rishabh Sahu", "MR RISHABH
 * SAHU", "rishabh sahu". Reading the whole record back sounds like a form being
 * processed, which is the impression a cold call cannot afford in its first two
 * seconds.
 *
 * Pure, because the failure here is heard by a buyer rather than logged.
 */

/** Prefixes that appear in a name field but are not part of the name. */
const TITLES = new Set([
  "mr",
  "mrs",
  "ms",
  "miss",
  "dr",
  "shri",
  "smt",
  "sri",
  "श्री",
  "श्रीमती",
  "डॉ",
]);

/**
 * The first name, tidied enough to speak.
 *
 * Falls back to the raw value when there is nothing better: a greeting with an
 * odd name still works, a greeting with no name does not.
 */
export function firstName(fullName: string): string {
  const parts = fullName
    .replace(/[.,]/g, " ")
    .split(/\s+/)
    .filter((part) => part !== "");

  if (parts.length === 0) {
    return "";
  }

  const named = parts.filter((part) => !TITLES.has(part.toLowerCase()));

  return titleCase(named[0] ?? parts[0] ?? "");
}

/**
 * Capitalises a Latin name however it was typed.
 *
 * Portals export "RISHABH" and hurried typing produces "rishabh"; a
 * text-to-speech engine over-stresses the first and is indifferent to the
 * second, but a human reading the transcript notices both. Scripts without
 * case — Devanagari among them — are returned untouched, because imposing one
 * mangles them.
 */
function titleCase(name: string): string {
  if (name.toLowerCase() === name.toUpperCase()) {
    return name;
  }

  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}
