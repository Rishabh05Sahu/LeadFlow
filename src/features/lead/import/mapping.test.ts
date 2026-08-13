import { describe, expect, it } from "vitest";

import {
  detectColumns,
  mapRow,
  parseBudget,
  phoneKey,
} from "@/features/lead/import/mapping";

describe("detectColumns", () => {
  it("recognises the obvious headers", () => {
    const map = detectColumns(["Name", "Phone", "City", "Budget"]);

    expect(map.name).toBe("Name");
    expect(map.phone).toBe("Phone");
    expect(map.city).toBe("City");
    expect(map.budgetMax).toBe("Budget");
  });

  it("recognises what people actually type", () => {
    // Nobody exports a sheet using this product's field names.
    const map = detectColumns([
      "Full Name",
      "Mobile No.",
      "Email ID",
      "Locality",
      "BHK",
      "Remarks",
    ]);

    expect(map.name).toBe("Full Name");
    expect(map.phone).toBe("Mobile No.");
    expect(map.email).toBe("Email ID");
    expect(map.preferredLocation).toBe("Locality");
    expect(map.configuration).toBe("BHK");
    expect(map.notes).toBe("Remarks");
  });

  it("does not put the maximum budget in the minimum", () => {
    // A sheet with both columns must not map them to the same field.
    const map = detectColumns(["Name", "Phone", "Min Budget", "Max Budget"]);

    expect(map.budgetMin).toBe("Min Budget");
    expect(map.budgetMax).toBe("Max Budget");
  });

  it("never claims one column for two fields", () => {
    const map = detectColumns(["Name", "Contact", "Budget"]);
    const used = Object.values(map);

    expect(new Set(used).size).toBe(used.length);
  });

  it("leaves unknown headers unmapped rather than guessing", () => {
    const map = detectColumns(["Name", "Phone", "Referred By", "Site Visit"]);

    expect(Object.values(map)).not.toContain("Referred By");
  });
});

describe("parseBudget", () => {
  it("reads crores and lakhs written in the cell", () => {
    expect(parseBudget("1.2 Cr")).toBe(12_000_000);
    expect(parseBudget("85 lakh")).toBe(8_500_000);
    expect(parseBudget("85 Lac")).toBe(8_500_000);
  });

  it("reads a unit stated only in the header", () => {
    // "Budget (Lakhs)" with a bare 85 means 85 lakh, not 85 rupees.
    expect(parseBudget("85", "Budget (Lakhs)")).toBe(8_500_000);
    expect(parseBudget("1.2", "Budget in Crore")).toBe(12_000_000);
  });

  it("treats an implausibly small bare number as lakhs", () => {
    // Nobody sells a flat for eighty-five rupees.
    expect(parseBudget("85")).toBe(8_500_000);
  });

  it("takes a full rupee figure at face value", () => {
    expect(parseBudget("8500000")).toBe(8_500_000);
    expect(parseBudget("₹85,00,000")).toBe(8_500_000);
  });

  it("returns nothing for a blank or nonsense cell", () => {
    expect(parseBudget("")).toBeNull();
    expect(parseBudget("   ")).toBeNull();
    expect(parseBudget("call to discuss")).toBeNull();
    expect(parseBudget("0")).toBeNull();
  });
});

describe("mapRow", () => {
  const columns = detectColumns(["Name", "Mobile", "Budget", "Locality"]);

  it("builds a lead from a good row", () => {
    const result = mapRow(
      {
        Name: "Rishabh Sahu",
        Mobile: "+91 98765 43210",
        Budget: "85 lakh",
        Locality: "Vijay Nagar",
      },
      columns,
      2,
    );

    expect(result.error).toBeNull();
    expect(result.lead).toMatchObject({
      name: "Rishabh Sahu",
      phone: "+91 98765 43210",
      budgetMax: 8_500_000,
      preferredLocation: "Vijay Nagar",
      source: "IMPORT",
    });
  });

  it("rejects a row with no number", () => {
    // This product exists to call people; a lead nobody can ring is a row that
    // sits in the pipeline forever looking like work.
    const result = mapRow({ Name: "Rishabh", Mobile: "" }, columns, 3);

    expect(result.lead).toBeNull();
    expect(result.error).toBe("No phone number");
  });

  it("rejects a number too short to be one", () => {
    const result = mapRow({ Name: "Rishabh", Mobile: "12345" }, columns, 4);

    expect(result.lead).toBeNull();
    expect(result.error).toContain("Phone looks wrong");
  });

  it("rejects a row with no name", () => {
    const result = mapRow({ Name: "", Mobile: "9876543210" }, columns, 5);

    expect(result.error).toBe("No name");
  });

  it("reports the spreadsheet's own row number", () => {
    // So the person can go and fix that line.
    expect(mapRow({ Name: "", Mobile: "" }, columns, 47).row).toBe(47);
  });

  it("straightens an inverted budget range", () => {
    const map = detectColumns(["Name", "Phone", "Min Budget", "Max Budget"]);
    const result = mapRow(
      {
        Name: "Priya",
        Phone: "9876543210",
        "Min Budget": "1 Cr",
        "Max Budget": "50 lakh",
      },
      map,
      2,
    );

    expect(result.lead?.budgetMin).toBe(5_000_000);
    expect(result.lead?.budgetMax).toBe(10_000_000);
  });

  it("marks imported leads as imported", () => {
    const result = mapRow({ Name: "A", Mobile: "9876543210" }, columns, 2);

    expect(result.lead?.source).toBe("IMPORT");
  });
});

describe("phoneKey", () => {
  it("treats the same number written differently as one person", () => {
    // Otherwise the import creates two leads and rings them twice.
    const forms = ["+91 98765 43210", "9876543210", "091-98765-43210"];
    const keys = forms.map(phoneKey);

    expect(new Set(keys).size).toBe(1);
  });

  it("keeps genuinely different numbers apart", () => {
    expect(phoneKey("9876543210")).not.toBe(phoneKey("9812345678"));
  });

  it("copes with a short or empty number", () => {
    expect(phoneKey("")).toBe("");
    expect(phoneKey("12345")).toBe("12345");
  });
});
