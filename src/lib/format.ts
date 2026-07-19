const LAKH = 100_000;
const CRORE = 10_000_000;

/**
 * Formats a rupee amount the way Indian property is actually priced.
 *
 * "₹1.2 Cr" and "₹85 L" are how buyers, brokers and listings all express
 * value; rendering ₹12,00,00,000 would be technically correct and unreadable.
 * Trailing zeroes are dropped so ₹1.00 Cr reads as ₹1 Cr.
 */
export function formatRupees(amount: number): string {
  if (!Number.isFinite(amount)) {
    return "—";
  }

  if (amount >= CRORE) {
    return `₹${trimZeroes(amount / CRORE)} Cr`;
  }

  if (amount >= LAKH) {
    return `₹${trimZeroes(amount / LAKH)} L`;
  }

  // Below a lakh, the Indian digit grouping (1,23,456) is what reads naturally.
  return `₹${new Intl.NumberFormat("en-IN").format(Math.round(amount))}`;
}

/**
 * Formats a budget range.
 *
 * A lead may have only one bound — "up to 80 lakh" and "1 crore and above" are
 * both things buyers say — so each open-ended case reads correctly rather than
 * showing a blank side.
 */
export function formatBudgetRange(
  min: number | null,
  max: number | null,
): string {
  if (min === null && max === null) {
    return "—";
  }

  if (min !== null && max !== null) {
    return min === max
      ? formatRupees(min)
      : `${formatRupees(min)} – ${formatRupees(max)}`;
  }

  return min !== null
    ? `${formatRupees(min)}+`
    : `Up to ${formatRupees(max ?? 0)}`;
}

/** Converts an UPPER_SNAKE enum member into readable text. */
export function humanizeEnum(value: string): string {
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function trimZeroes(value: number): string {
  // Two decimals is enough precision at crore scale, and ".00" is noise.
  return value.toFixed(2).replace(/\.?0+$/, "");
}
