import { MediaType, PropertyStatus, PropertyType } from "@prisma/client";
import { z } from "zod";

/** Highest price accepted: ₹10,000 crore. Guards against a mistyped figure. */
const MAX_PRICE = 100_000_000_000;

const optionalText = (max: number) => z.string().trim().max(max).optional();

/**
 * A media item.
 *
 * Attached by URL for now: many consultancies already host brochures and
 * renders on a CDN or portal, so accepting a link makes the feature usable
 * today. Direct upload writes to the same shape later.
 */
export const propertyMediaSchema = z.object({
  type: z.nativeEnum(MediaType),
  url: z
    .string()
    .trim()
    .min(1, "Enter a link.")
    .url("Enter a valid URL, including https://")
    .max(2000),
  caption: optionalText(200),
});

export type PropertyMediaInput = z.infer<typeof propertyMediaSchema>;

/**
 * Free-text lists entered as one item per line.
 *
 * Amenities and landmarks are exactly the sort of thing a consultancy pastes
 * from a builder's brochure, so a textarea beats a tag widget.
 */
const stringList = z
  .array(z.string().trim().min(1).max(120))
  .max(60, "That's more items than we can store.")
  .optional();

export const propertyBaseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Enter a title.")
    .max(160, "Title must be at most 160 characters."),

  projectId: z.union([z.literal(""), z.string().uuid()]).optional(),
  builder: optionalText(120),

  type: z.nativeEnum(PropertyType),
  status: z.nativeEnum(PropertyStatus),

  price: z
    .number()
    .int("Enter a whole rupee amount.")
    .nonnegative("Price cannot be negative.")
    .max(MAX_PRICE, "That price looks too large — check the amount.")
    .optional(),

  location: optionalText(200),
  city: optionalText(100),

  configuration: optionalText(50),
  areaSqft: z
    .number()
    .int("Enter a whole number of square feet.")
    .positive("Area must be greater than zero.")
    .max(10_000_000, "That area looks too large — check the figure.")
    .optional(),

  possessionDate: z.date().optional(),

  amenities: stringList,
  nearbyPlaces: stringList,

  description: optionalText(5000),

  media: z.array(propertyMediaSchema).max(40).optional(),
});

export const createPropertySchema = propertyBaseSchema;
export type CreatePropertyInput = z.infer<typeof createPropertySchema>;

export const updatePropertySchema = propertyBaseSchema.extend({
  id: z.string().uuid(),
});
export type UpdatePropertyInput = z.infer<typeof updatePropertySchema>;

export const deletePropertySchema = z.object({ id: z.string().uuid() });

/** Filters for the inventory list. Every field is optional. */
export const propertyFiltersSchema = z.object({
  search: optionalText(100),
  type: z.nativeEnum(PropertyType).optional(),
  status: z.nativeEnum(PropertyStatus).optional(),
  projectId: z.string().uuid().optional(),
  city: optionalText(100),
  /** Budget window, used to match a lead's range against inventory. */
  priceMin: z.coerce.number().int().nonnegative().optional(),
  priceMax: z.coerce.number().int().nonnegative().optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export type PropertyFilters = z.infer<typeof propertyFiltersSchema>;
