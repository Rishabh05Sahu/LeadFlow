import { MediaType, PropertyStatus, PropertyType } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  createPropertySchema,
  propertyFiltersSchema,
  propertyMediaSchema,
} from "@/features/property/schemas/property.schema";

const VALID = {
  title: "3BHK in Prestige Lakeside Habitat",
  type: PropertyType.APARTMENT,
  status: PropertyStatus.AVAILABLE,
} as const;

describe("createPropertySchema", () => {
  it("accepts a listing with only a title, type and status", () => {
    // Inventory is often entered before the full brochure is available.
    expect(createPropertySchema.safeParse(VALID).success).toBe(true);
  });

  it("rejects a title that is too short", () => {
    expect(
      createPropertySchema.safeParse({ ...VALID, title: "3B" }).success,
    ).toBe(false);
  });

  it("accepts a full listing", () => {
    const result = createPropertySchema.safeParse({
      ...VALID,
      price: 12_000_000,
      areaSqft: 1450,
      configuration: "3BHK",
      location: "Whitefield",
      city: "Bengaluru",
      amenities: ["Swimming pool", "Clubhouse"],
      nearbyPlaces: ["Metro — 1.2 km"],
    });

    expect(result.success).toBe(true);
  });

  describe("price", () => {
    it("rejects a negative price", () => {
      expect(
        createPropertySchema.safeParse({ ...VALID, price: -1 }).success,
      ).toBe(false);
    });

    it("rejects an implausible price, which is usually a typo", () => {
      expect(
        createPropertySchema.safeParse({ ...VALID, price: 1e15 }).success,
      ).toBe(false);
    });

    it("accepts a crore-scale price", () => {
      expect(
        createPropertySchema.safeParse({ ...VALID, price: 120_000_000 })
          .success,
      ).toBe(true);
    });
  });

  describe("area", () => {
    it("rejects zero or negative area", () => {
      for (const areaSqft of [0, -100]) {
        expect(
          createPropertySchema.safeParse({ ...VALID, areaSqft }).success,
        ).toBe(false);
      }
    });

    it("rejects a fractional area", () => {
      expect(
        createPropertySchema.safeParse({ ...VALID, areaSqft: 1450.5 }).success,
      ).toBe(false);
    });
  });

  it("keeps input and output types identical", () => {
    expect(createPropertySchema.parse(VALID)).toEqual(VALID);
  });
});

describe("propertyMediaSchema", () => {
  it("accepts an absolute URL", () => {
    expect(
      propertyMediaSchema.safeParse({
        type: MediaType.IMAGE,
        url: "https://cdn.example.com/render.jpg",
      }).success,
    ).toBe(true);
  });

  it("rejects a relative path or a bare hostname", () => {
    // Media is rendered as a link and an <img> src, so it must be absolute.
    for (const url of ["/images/render.jpg", "cdn.example.com/x.jpg", ""]) {
      expect(
        propertyMediaSchema.safeParse({ type: MediaType.IMAGE, url }).success,
      ).toBe(false);
    }
  });

  it("accepts every media type", () => {
    for (const type of Object.values(MediaType)) {
      expect(
        propertyMediaSchema.safeParse({
          type,
          url: "https://example.com/file",
        }).success,
      ).toBe(true);
    }
  });
});

describe("propertyFiltersSchema", () => {
  it("defaults to the first page", () => {
    expect(propertyFiltersSchema.parse({}).page).toBe(1);
  });

  it("coerces a price window from the query string", () => {
    const result = propertyFiltersSchema.parse({
      priceMin: "8000000",
      priceMax: "12000000",
    });

    expect(result.priceMin).toBe(8_000_000);
    expect(result.priceMax).toBe(12_000_000);
  });

  it("rejects an unknown property type rather than ignoring it", () => {
    expect(propertyFiltersSchema.safeParse({ type: "CASTLE" }).success).toBe(
      false,
    );
  });

  it("accepts an empty filter set", () => {
    expect(propertyFiltersSchema.safeParse({}).success).toBe(true);
  });
});
