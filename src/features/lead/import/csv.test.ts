import { describe, expect, it } from "vitest";

import { parseCsv, toRecords } from "@/features/lead/import/csv";

describe("parseCsv", () => {
  it("reads a plain sheet", () => {
    const parsed = parseCsv("Name,Phone\nRishabh,9876543210\nPriya,9812345678");

    expect(parsed.headers).toEqual(["Name", "Phone"]);
    expect(parsed.rows).toEqual([
      ["Rishabh", "9876543210"],
      ["Priya", "9812345678"],
    ]);
  });

  it("keeps a comma that lives inside an address", () => {
    // The row this parser exists for. Splitting naively loses a lead's data
    // and shifts every column after it.
    const parsed = parseCsv('Name,Address\nRishabh,"Flat 4, MG Road, Indore"');

    expect(parsed.rows[0]).toEqual(["Rishabh", "Flat 4, MG Road, Indore"]);
  });

  it("keeps a newline inside a quoted cell", () => {
    const parsed = parseCsv('Name,Notes\nRishabh,"Wants 2BHK.\nCall evenings."');

    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0]?.[1]).toContain("\n");
  });

  it("unescapes a doubled quote", () => {
    const parsed = parseCsv('Name,Notes\nRishabh,"He said ""call me later"""');

    expect(parsed.rows[0]?.[1]).toBe('He said "call me later"');
  });

  it("handles Windows line endings", () => {
    const parsed = parseCsv("Name,Phone\r\nRishabh,9876543210\r\n");

    expect(parsed.headers).toEqual(["Name", "Phone"]);
    expect(parsed.rows).toEqual([["Rishabh", "9876543210"]]);
  });

  it("strips the byte-order mark Excel writes", () => {
    // Without this the first header becomes "﻿Name" and never matches.
    const parsed = parseCsv("﻿Name,Phone\nRishabh,9876543210");

    expect(parsed.headers[0]).toBe("Name");
  });

  it("ignores a trailing newline", () => {
    expect(parseCsv("Name,Phone\nRishabh,9876543210\n").rows).toHaveLength(1);
  });

  it("drops rows that are entirely empty", () => {
    // Spreadsheets are full of these below the real data.
    const parsed = parseCsv("Name,Phone\nRishabh,9876543210\n,\n,,\n");

    expect(parsed.rows).toHaveLength(1);
  });

  it("keeps an empty cell distinct from a missing one", () => {
    const parsed = parseCsv("Name,Phone,City\nRishabh,9876543210,");

    expect(parsed.rows[0]).toEqual(["Rishabh", "9876543210", ""]);
  });

  it("survives a file with only headers", () => {
    const parsed = parseCsv("Name,Phone");

    expect(parsed.headers).toEqual(["Name", "Phone"]);
    expect(parsed.rows).toEqual([]);
  });

  it("survives an empty file", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [] });
  });
});

describe("toRecords", () => {
  it("pairs cells with their headers", () => {
    const records = toRecords(parseCsv("Name,Phone\nRishabh,9876543210"));

    expect(records).toEqual([{ Name: "Rishabh", Phone: "9876543210" }]);
  });

  it("pads a short row rather than rejecting it", () => {
    // Spreadsheets omit trailing empty cells constantly, and a lead with a
    // name and a number is usable without the columns after it.
    const records = toRecords(parseCsv("Name,Phone,City\nRishabh,9876543210"));

    expect(records[0]).toEqual({
      Name: "Rishabh",
      Phone: "9876543210",
      City: "",
    });
  });

  it("trims surrounding whitespace from values", () => {
    const records = toRecords(parseCsv("Name,Phone\n  Rishabh  , 9876543210 "));

    expect(records[0]?.Name).toBe("Rishabh");
    expect(records[0]?.Phone).toBe("9876543210");
  });
});
