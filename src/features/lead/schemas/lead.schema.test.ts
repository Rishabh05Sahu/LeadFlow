import { LeadPriority, LeadSource, LeadStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  changeLeadStatusSchema,
  createLeadSchema,
  leadFiltersSchema,
} from "@/features/lead/schemas/lead.schema";

const VALID = {
  name: "Rohit Malhotra",
  phone: "+91 98765 43210",
  source: LeadSource.MAGICBRICKS,
  priority: LeadPriority.HIGH,
} as const;

describe("createLeadSchema", () => {
  it("accepts a lead with only name, phone, source and priority", () => {
    // Deliberately low friction: a telecaller often has nothing else yet.
    expect(createLeadSchema.safeParse(VALID).success).toBe(true);
  });

  it("rejects a missing or too-short name", () => {
    expect(createLeadSchema.safeParse({ ...VALID, name: "R" }).success).toBe(
      false,
    );
  });

  describe("phone numbers", () => {
    it("accepts the formats consultancies actually receive", () => {
      for (const phone of [
        "+91 98765 43210",
        "9876543210",
        "+91-98765-43210",
        "080 2345 6789",
        "(080) 2345-6789",
      ]) {
        expect(createLeadSchema.safeParse({ ...VALID, phone }).success).toBe(
          true,
        );
      }
    });

    it("rejects input with too few digits to be a number", () => {
      for (const phone of ["", "12345", "abcdefg", "+91"]) {
        expect(createLeadSchema.safeParse({ ...VALID, phone }).success).toBe(
          false,
        );
      }
    });
  });

  describe("budget", () => {
    it("accepts a well-ordered range", () => {
      const result = createLeadSchema.safeParse({
        ...VALID,
        budgetMin: 8_000_000,
        budgetMax: 12_000_000,
      });

      expect(result.success).toBe(true);
    });

    it("rejects an inverted range and blames the maximum", () => {
      const result = createLeadSchema.safeParse({
        ...VALID,
        budgetMin: 12_000_000,
        budgetMax: 8_000_000,
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(["budgetMax"]);
      }
    });

    it("accepts an open-ended range in either direction", () => {
      expect(
        createLeadSchema.safeParse({ ...VALID, budgetMin: 8_000_000 }).success,
      ).toBe(true);
      expect(
        createLeadSchema.safeParse({ ...VALID, budgetMax: 8_000_000 }).success,
      ).toBe(true);
    });

    it("rejects a negative budget", () => {
      expect(
        createLeadSchema.safeParse({ ...VALID, budgetMin: -1 }).success,
      ).toBe(false);
    });

    it("rejects an implausibly large budget, which is usually a typo", () => {
      expect(
        createLeadSchema.safeParse({ ...VALID, budgetMax: 1e15 }).success,
      ).toBe(false);
    });

    it("accepts an equal min and max", () => {
      expect(
        createLeadSchema.safeParse({
          ...VALID,
          budgetMin: 10_000_000,
          budgetMax: 10_000_000,
        }).success,
      ).toBe(true);
    });
  });

  it("keeps input and output types identical", () => {
    // Guards the resolver contract: a .default() or .coerce here would make
    // useForm's typing diverge from the schema.
    expect(createLeadSchema.parse(VALID)).toEqual(VALID);
  });
});

describe("changeLeadStatusSchema", () => {
  // A structurally valid v4 UUID: Zod validates the version and variant
  // nibbles, so a repeated-digit placeholder is rejected.
  const id = "e1095b89-9f99-4dec-981a-727946182278";

  it("requires a reason when closing as lost", () => {
    const result = changeLeadStatusSchema.safeParse({
      id,
      status: LeadStatus.CLOSED_LOST,
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(["lostReason"]);
    }
  });

  it("rejects a blank reason when closing as lost", () => {
    expect(
      changeLeadStatusSchema.safeParse({
        id,
        status: LeadStatus.CLOSED_LOST,
        lostReason: "   ",
      }).success,
    ).toBe(false);
  });

  it("accepts a lost close with a reason", () => {
    expect(
      changeLeadStatusSchema.safeParse({
        id,
        status: LeadStatus.CLOSED_LOST,
        lostReason: "Bought from another consultancy",
      }).success,
    ).toBe(true);
  });

  it("does not require a reason for any other stage", () => {
    for (const status of [LeadStatus.CLOSED_WON, LeadStatus.NEGOTIATION]) {
      expect(changeLeadStatusSchema.safeParse({ id, status }).success).toBe(
        true,
      );
    }
  });
});

describe("leadFiltersSchema", () => {
  it("defaults to the first page", () => {
    expect(leadFiltersSchema.parse({}).page).toBe(1);
  });

  it("coerces a page number from the query string", () => {
    expect(leadFiltersSchema.parse({ page: "3" }).page).toBe(3);
  });

  it("rejects a page below one", () => {
    expect(leadFiltersSchema.safeParse({ page: "0" }).success).toBe(false);
  });

  it("rejects an unknown status rather than ignoring it", () => {
    expect(
      leadFiltersSchema.safeParse({ status: "NOT_A_STATUS" }).success,
    ).toBe(false);
  });

  it("accepts an empty filter set", () => {
    expect(leadFiltersSchema.safeParse({}).success).toBe(true);
  });
});
