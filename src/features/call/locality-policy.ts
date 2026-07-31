/**
 * Matching the place a buyer says out loud to the place written on a listing.
 *
 * Indian locality and city names are written several ways by everyone
 * involved. A consultancy types "Vijay Nagar"; a buyer says "Vijaynagar"; the
 * transcription writes whichever it hears. A plain substring match fails on
 * that difference and the assistant reports having nothing — while two flats
 * sit in the very area asked for. That is a lost lead caused by a space.
 *
 * Kept pure so the normalisation and the alias table can be read and tested
 * without a database.
 */

/**
 * Reduces a place name to its comparable form: lowercase, letters and digits
 * only.
 *
 * Spaces, hyphens and full stops all disappear, so "Vijay Nagar",
 * "vijay-nagar" and "Vijaynagar" collapse to the same string.
 */
export function normalizeLocality(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Cities that changed name, and the older name people still say.
 *
 * Listed in normalised form. Both directions are generated, so it does not
 * matter which one a listing was written with.
 */
const CITY_ALIASES: readonly (readonly [string, string])[] = [
  ["bengaluru", "bangalore"],
  ["mumbai", "bombay"],
  ["kolkata", "calcutta"],
  ["chennai", "madras"],
  ["gurugram", "gurgaon"],
  ["prayagraj", "allahabad"],
  ["vadodara", "baroda"],
  ["thiruvananthapuram", "trivandrum"],
  ["mysuru", "mysore"],
  ["kochi", "cochin"],
  ["puducherry", "pondicherry"],
  ["varanasi", "banaras"],
  ["kanpur", "cawnpore"],
  ["ujjain", "ujain"],
];

/**
 * The normalised forms worth searching for a given spoken place.
 *
 * Returns the term itself plus any alias it is known by, so a buyer asking for
 * Bangalore still reaches stock filed under Bengaluru. Empty when there is
 * nothing usable to search on, which the caller reads as "no locality filter".
 */
export function localityVariants(value: string): string[] {
  const term = normalizeLocality(value);

  if (term.length < 3) {
    // Two characters match almost anything, which would offer a buyer flats in
    // the wrong city — worse than admitting there is nothing.
    return [];
  }

  const variants = new Set<string>([term]);

  for (const [a, b] of CITY_ALIASES) {
    if (term.includes(a)) {
      variants.add(term.replace(a, b));
    }
    if (term.includes(b)) {
      variants.add(term.replace(b, a));
    }
  }

  return [...variants];
}
