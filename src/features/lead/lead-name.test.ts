import { describe, expect, it } from "vitest";

import { firstName } from "@/features/lead/lead-name";

describe("firstName", () => {
  it("takes the first name from a full name", () => {
    expect(firstName("Rishabh Sahu")).toBe("Rishabh");
    expect(firstName("Priya Sharma Nair")).toBe("Priya");
  });

  it("keeps a single name as it is", () => {
    expect(firstName("Suraj")).toBe("Suraj");
  });

  it("tidies up how it was typed", () => {
    // Portals and hurried typing produce all of these.
    expect(firstName("rishabh sahu")).toBe("Rishabh");
    expect(firstName("RISHABH SAHU")).toBe("Rishabh");
    expect(firstName("  Rishabh   Sahu  ")).toBe("Rishabh");
  });

  it("drops a title nobody says when greeting someone", () => {
    expect(firstName("Mr. Rishabh Sahu")).toBe("Rishabh");
    expect(firstName("Dr Priya Nair")).toBe("Priya");
    expect(firstName("Smt. Anita Desai")).toBe("Anita");
  });

  it("still returns something when the name is only a title", () => {
    // Greeting nobody is worse than greeting them oddly.
    expect(firstName("Mr.")).toBeTruthy();
  });

  it("leaves Devanagari alone", () => {
    // There is no upper case to impose, and imposing one mangles the script.
    expect(firstName("ऋषभ साहू")).toBe("ऋषभ");
  });

  it("survives an empty or junk name", () => {
    expect(firstName("")).toBe("");
    expect(firstName("   ")).toBe("");
  });

  it("handles a comma-separated name", () => {
    expect(firstName("Sahu, Rishabh")).toBe("Sahu");
  });
});
