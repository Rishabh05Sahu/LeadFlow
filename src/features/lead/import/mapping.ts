import { LeadPriority, LeadSource } from "@prisma/client";

/**
 * Turning somebody's spreadsheet into leads.
 *
 * Nobody exports a file with the column names this product would have chosen.
 * They have "Mobile No", "Contact", "Budget (Lakhs)", "Requirement". Refusing
 * those and demanding a template is how an import feature goes unused, so the
 * headers people actually write are recognised here, and anything unrecognised
 * is offered for manual mapping rather than dropped.
 */

/** The lead fields an import can fill. */
export type ImportField =
  | "name"
  | "phone"
  | "email"
  | "city"
  | "preferredLocation"
  | "configuration"
  | "budgetMin"
  | "budgetMax"
  | "notes";

/**
 * Headers recognised for each field, lower-cased and stripped of punctuation.
 *
 * Ordered most specific first: "budget max" must win over "budget" so a sheet
 * with both columns does not put the maximum in the minimum.
 */
const ALIASES: Record<ImportField, readonly string[]> = {
  name: ["name", "fullname", "leadname", "customername", "clientname", "buyer"],
  phone: [
    "phone",
    "phonenumber",
    "mobile",
    "mobileno",
    "mobilenumber",
    "contact",
    "contactno",
    "contactnumber",
    "number",
    "whatsapp",
  ],
  email: ["email", "emailaddress", "mail", "emailid"],
  city: ["city", "town"],
  preferredLocation: [
    "preferredlocation",
    "location",
    "area",
    "locality",
    "preferredarea",
  ],
  configuration: [
    "configuration",
    "config",
    "bhk",
    "requirement",
    "propertytype",
    "type",
  ],
  budgetMin: ["budgetmin", "minbudget", "budgetfrom", "minimumbudget"],
  budgetMax: [
    "budgetmax",
    "maxbudget",
    "budgetto",
    "maximumbudget",
    "budget",
    "price",
  ],
  notes: ["notes", "note", "remarks", "comment", "comments", "description"],
};

/** Reduces a header to its comparable form. */
function normalise(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export type ColumnMap = Partial<Record<ImportField, string>>;

/**
 * Guesses which column holds which field.
 *
 * A field is claimed by the first header that matches it, and a header is only
 * ever used once — otherwise a sheet with "Budget" and "Budget Max" would map
 * both to the same place and quietly lose one.
 */
export function detectColumns(headers: readonly string[]): ColumnMap {
  const map: ColumnMap = {};
  const taken = new Set<string>();

  // Specific fields first so the greedy aliases below cannot steal them.
  const order: ImportField[] = [
    "budgetMin",
    "budgetMax",
    "preferredLocation",
    "city",
    "configuration",
    "email",
    "phone",
    "name",
    "notes",
  ];

  for (const field of order) {
    for (const alias of ALIASES[field]) {
      const match = headers.find(
        (header) => !taken.has(header) && normalise(header) === alias,
      );

      if (match !== undefined) {
        map[field] = match;
        taken.add(match);
        break;
      }
    }
  }

  return map;
}

/**
 * Reads a budget written the way Indian sheets write it.
 *
 * "85", "85 lakh", "1.2 Cr", "₹85,00,000" all mean something specific, and a
 * bare number in a column headed "Budget (Lakhs)" means lakhs. Getting this
 * wrong by a factor of a hundred thousand is not a rounding error — it decides
 * which properties a buyer is offered.
 */
export function parseBudget(
  value: string,
  header = "",
): number | null {
  const text = value.trim().toLowerCase();

  if (text === "") {
    return null;
  }

  const digits = Number(text.replace(/[^\d.]/g, ""));

  if (!Number.isFinite(digits) || digits <= 0) {
    return null;
  }

  const headerText = header.toLowerCase();

  if (/\bcr\b|crore/.test(text) || /crore|\bcr\b/.test(headerText)) {
    return Math.round(digits * 10_000_000);
  }

  if (/lakh|lac|\bl\b/.test(text) || /lakh|lac/.test(headerText)) {
    return Math.round(digits * 100_000);
  }

  // A bare number too small to be a rupee price is being quoted in lakhs —
  // nobody sells a flat for eighty-five rupees.
  if (digits < 10_000) {
    return Math.round(digits * 100_000);
  }

  return Math.round(digits);
}

export interface MappedLead {
  name: string;
  phone: string;
  email?: string;
  city?: string;
  preferredLocation?: string;
  configuration?: string;
  budgetMin?: number;
  budgetMax?: number;
  notes?: string;
  source: LeadSource;
  priority: LeadPriority;
}

export interface RowResult {
  /** 1-based row number as the person sees it in their spreadsheet. */
  row: number;
  lead: MappedLead | null;
  /** Why the row cannot become a lead, phrased so it can be fixed. */
  error: string | null;
}

/** Digits a number must have before it is worth dialling. */
const MIN_PHONE_DIGITS = 7;

/**
 * Turns one spreadsheet row into a lead, or explains why it cannot.
 *
 * A row without a number is rejected outright: this product exists to call
 * people, and a lead nobody can ring is a row that will sit in the pipeline
 * forever looking like work.
 */
export function mapRow(
  record: Record<string, string>,
  columns: ColumnMap,
  rowNumber: number,
): RowResult {
  const read = (field: ImportField): string => {
    const header = columns[field];
    return header === undefined ? "" : (record[header] ?? "").trim();
  };

  const name = read("name");
  const phone = read("phone");

  if (phone === "") {
    return { row: rowNumber, lead: null, error: "No phone number" };
  }

  if ((phone.match(/\d/g) ?? []).length < MIN_PHONE_DIGITS) {
    return { row: rowNumber, lead: null, error: `Phone looks wrong: ${phone}` };
  }

  if (name === "") {
    return { row: rowNumber, lead: null, error: "No name" };
  }

  const budgetMin = parseBudget(read("budgetMin"), columns.budgetMin ?? "");
  const budgetMax = parseBudget(read("budgetMax"), columns.budgetMax ?? "");

  // An inverted range is a mis-typed sheet, not a lead to reject — the wider
  // bound is what the buyer meant.
  const [low, high] =
    budgetMin !== null && budgetMax !== null && budgetMin > budgetMax
      ? [budgetMax, budgetMin]
      : [budgetMin, budgetMax];

  const optional = (field: ImportField): string | undefined => {
    const value = read(field);
    return value === "" ? undefined : value;
  };

  return {
    row: rowNumber,
    error: null,
    lead: {
      name: name.slice(0, 120),
      phone: phone.slice(0, 32),
      ...(optional("email") === undefined
        ? {}
        : { email: optional("email")!.slice(0, 200) }),
      ...(optional("city") === undefined
        ? {}
        : { city: optional("city")!.slice(0, 100) }),
      ...(optional("preferredLocation") === undefined
        ? {}
        : { preferredLocation: optional("preferredLocation")!.slice(0, 200) }),
      ...(optional("configuration") === undefined
        ? {}
        : { configuration: optional("configuration")!.slice(0, 50) }),
      ...(low === null ? {} : { budgetMin: low }),
      ...(high === null ? {} : { budgetMax: high }),
      ...(optional("notes") === undefined
        ? {}
        : { notes: optional("notes")!.slice(0, 5000) }),
      // Recorded as imported so a cold list is distinguishable later from a
      // buyer who actually enquired.
      source: LeadSource.IMPORT,
      priority: LeadPriority.MEDIUM,
    },
  };
}

/**
 * Compares two numbers as the phone network would.
 *
 * "+91 98765 43210" and "9876543210" are the same person. Comparing the raw
 * strings would import them twice and ring them twice.
 */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, "");

  // Indian numbers arrive with and without the country code; the last ten
  // digits identify the subscriber either way.
  return digits.length > 10 ? digits.slice(-10) : digits;
}
