import { LeadTimeline } from "@prisma/client";

/**
 * Turning what a buyer said on a call into lead fields.
 *
 * Kept pure so the two things that are easy to get wrong here can be tested on
 * their own: reading a free-text timeline into a closed enum, and deciding
 * which of two sources of the same fact should win.
 */

/**
 * Reads a spoken timeline into the enum the pipeline reports on.
 *
 * The assistant is given a free-text field because buyers answer in their own
 * words — "next month", "2-3 महीने", "just looking". Forcing it to pick an enum
 * mid-conversation makes it ask leading questions; parsing afterwards does not.
 *
 * Returns null when nothing matches, so an unrecognised answer leaves the field
 * alone rather than guessing a bucket the buyer never chose.
 */
export function parseTimeline(value: string | undefined): LeadTimeline | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }

  const text = value.toLowerCase();

  // Order matters: "not immediate" must not match on "immediate".
  if (/(explor|browsing|just look|देख रहे|सिर्फ देख)/.test(text)) {
    return LeadTimeline.JUST_EXPLORING;
  }

  if (/(immediate|asap|right away|urgent|तुरंत|अभी)/.test(text)) {
    return LeadTimeline.IMMEDIATE;
  }

  const months = readMonths(text);

  if (months !== null) {
    if (months <= 1) {
      return LeadTimeline.IMMEDIATE;
    }
    if (months <= 3) {
      return LeadTimeline.WITHIN_3_MONTHS;
    }
    if (months <= 6) {
      return LeadTimeline.WITHIN_6_MONTHS;
    }
    return LeadTimeline.BEYOND_6_MONTHS;
  }

  if (/(next month|this month|अगले महीने|इस महीने)/.test(text)) {
    return LeadTimeline.IMMEDIATE;
  }

  if (/(year|साल|वर्ष)/.test(text)) {
    return LeadTimeline.BEYOND_6_MONTHS;
  }

  return null;
}

/**
 * The largest month figure in a phrase.
 *
 * Largest rather than first because a buyer saying "2-3 months" means they are
 * comfortable until the three, and bucketing them early sets a follow-up that
 * arrives as pestering.
 */
function readMonths(text: string): number | null {
  if (!/(month|महीन|महीने|माह)/.test(text)) {
    return null;
  }

  const numbers = [...text.matchAll(/\d+/g)].map((match) => Number(match[0]));

  if (numbers.length === 0) {
    return null;
  }

  return Math.max(...numbers);
}

/**
 * Whether a value extracted after the call may be written to the lead.
 *
 * Two sources feed the same fields, and they do not deserve the same trust.
 * A mid-call tool call is the buyer being quoted — the assistant heard "one
 * crore" and said so while they were still on the line. The end-of-call
 * extraction is a summary inferred from a transcript, and it is occasionally
 * confident about things nobody said.
 *
 * So the after-the-fact pass fills gaps and never overwrites. A budget a person
 * typed in, or one the buyer stated during the call, is not replaced by an
 * inference drawn from the recording afterwards.
 */
export function mayFillFromExtraction(existing: unknown): boolean {
  if (existing === null || existing === undefined) {
    return true;
  }

  return typeof existing === "string" && existing.trim() === "";
}

/** A budget figure worth storing, or null. */
export function readBudget(value: unknown): bigint | null {
  const amount =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value.replace(/[^\d.]/g, ""))
        : Number.NaN;

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  return BigInt(Math.round(amount));
}

/** Trimmed text worth storing, or null. */
export function readText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === "" ? null : trimmed.slice(0, maxLength);
}
