import {
  MediaType,
  ProjectStatus,
  PropertyStatus,
  PropertyType,
} from "@prisma/client";

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  [PropertyType.APARTMENT]: "Apartment",
  [PropertyType.VILLA]: "Villa",
  [PropertyType.PLOT]: "Plot",
  [PropertyType.COMMERCIAL]: "Commercial",
  [PropertyType.OFFICE]: "Office",
  [PropertyType.RETAIL]: "Retail",
};

export const PROPERTY_STATUS_LABELS: Record<PropertyStatus, string> = {
  [PropertyStatus.AVAILABLE]: "Available",
  [PropertyStatus.RESERVED]: "Reserved",
  [PropertyStatus.SOLD]: "Sold",
  [PropertyStatus.INACTIVE]: "Inactive",
};

/** Only availability carries strong colour; the rest stay quiet. */
export const PROPERTY_STATUS_CLASSES: Record<PropertyStatus, string> = {
  [PropertyStatus.AVAILABLE]:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [PropertyStatus.RESERVED]:
    "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  [PropertyStatus.SOLD]: "bg-slate-500/10 text-slate-700 dark:text-slate-300",
  [PropertyStatus.INACTIVE]: "bg-slate-500/10 text-muted-foreground",
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  [ProjectStatus.PLANNED]: "Planned",
  [ProjectStatus.UNDER_CONSTRUCTION]: "Under construction",
  [ProjectStatus.READY_TO_MOVE]: "Ready to move",
  [ProjectStatus.COMPLETED]: "Completed",
};

export const MEDIA_TYPE_LABELS: Record<MediaType, string> = {
  [MediaType.IMAGE]: "Photo",
  [MediaType.FLOOR_PLAN]: "Floor plan",
  [MediaType.VIDEO]: "Video",
  [MediaType.BROCHURE]: "Brochure",
  [MediaType.DOCUMENT]: "Document",
};

/** Square feet, grouped Indian style: 1,250 not 1250. */
export function formatArea(areaSqft: number | null): string {
  return areaSqft === null
    ? "—"
    : `${new Intl.NumberFormat("en-IN").format(areaSqft)} sq ft`;
}
