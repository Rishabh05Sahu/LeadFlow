/** Unicode combining marks, stripped after NFKD normalisation. */
const COMBINING_MARKS = /[̀-ͯ]/g;

/**
 * Converts arbitrary text into a URL-safe slug.
 *
 * Unicode is normalised and stripped of diacritics first, so "Gurgaon Realtÿ"
 * and "Gurgaon Realty" do not produce two different slugs.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/**
 * Produces a slug that does not yet exist, appending `-2`, `-3`, … until
 * `isTaken` reports it free.
 *
 * Uniqueness is still enforced by a database constraint; this only avoids the
 * common case of a collision surfacing as an error to the user.
 *
 * @param input - Text to slugify, typically an organization name.
 * @param isTaken - Predicate that reports whether a candidate is already used.
 */
export async function uniqueSlug(
  input: string,
  isTaken: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(input) || "org";

  if (!(await isTaken(base))) {
    return base;
  }

  for (let suffix = 2; suffix <= 999; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!(await isTaken(candidate))) {
      return candidate;
    }
  }

  // Exhausting 999 variants means the name is pathologically common; fall back
  // to a random discriminator rather than looping further.
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
}
