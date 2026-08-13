/**
 * Reading a spreadsheet export.
 *
 * Written rather than pulled in as a dependency because the job is small and
 * the failure mode is specific: a lead list is somebody's actual business, and
 * a parser that silently drops the row containing a comma inside an address is
 * worse than one that refuses the file outright.
 *
 * Handles what real exports contain — quoted fields, commas and newlines inside
 * quotes, doubled quotes as an escape, CRLF endings, and the byte-order mark
 * Excel writes at the start of a UTF-8 CSV.
 */

/** A parsed sheet: the header row, then every data row as raw strings. */
export interface ParsedCsv {
  headers: string[];
  rows: string[][];
}

const BOM = "﻿";

/**
 * Splits CSV text into rows of fields.
 *
 * Returns rows exactly as written — no trimming of meaning, no type guessing.
 * Interpreting a value is the mapping step's job, and doing it here would make
 * "0" and "" indistinguishable from each other.
 */
export function parseCsv(text: string): ParsedCsv {
  const input = text.startsWith(BOM) ? text.slice(BOM.length) : text;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let index = 0;

  const endField = (): void => {
    row.push(field);
    field = "";
  };

  const endRow = (): void => {
    endField();
    // A trailing newline produces one empty field, which is not a row.
    if (row.length > 1 || row[0] !== "") {
      rows.push(row);
    }
    row = [];
  };

  while (index < input.length) {
    const char = input[index] ?? "";

    if (quoted) {
      if (char === '"') {
        // A doubled quote inside a quoted field is a literal quote.
        if (input[index + 1] === '"') {
          field += '"';
          index += 2;
          continue;
        }
        quoted = false;
        index += 1;
        continue;
      }

      field += char;
      index += 1;
      continue;
    }

    if (char === '"' && field === "") {
      quoted = true;
      index += 1;
      continue;
    }

    if (char === ",") {
      endField();
      index += 1;
      continue;
    }

    if (char === "\r") {
      // CRLF and a lone CR both end the row.
      if (input[index + 1] === "\n") {
        index += 1;
      }
      endRow();
      index += 1;
      continue;
    }

    if (char === "\n") {
      endRow();
      index += 1;
      continue;
    }

    field += char;
    index += 1;
  }

  // Whatever is left when the text runs out is the final row.
  if (field !== "" || row.length > 0) {
    endRow();
  }

  const [headers, ...body] = rows;

  return {
    headers: (headers ?? []).map((header) => header.trim()),
    // A row of nothing but empty cells is padding, not a lead.
    rows: body.filter((entry) => entry.some((cell) => cell.trim() !== "")),
  };
}

/**
 * Pairs each row with its headers.
 *
 * Short rows are padded rather than rejected: spreadsheets routinely omit
 * trailing empty cells, and a lead with a name and a number is perfectly
 * usable without the columns after it.
 */
export function toRecords(parsed: ParsedCsv): Record<string, string>[] {
  return parsed.rows.map((row) => {
    const record: Record<string, string> = {};

    parsed.headers.forEach((header, position) => {
      record[header] = (row[position] ?? "").trim();
    });

    return record;
  });
}
