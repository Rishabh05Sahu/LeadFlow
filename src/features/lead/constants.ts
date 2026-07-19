import {
  LeadPriority,
  LeadPurpose,
  LeadSource,
  LeadStatus,
  LeadTimeline,
  PropertyType,
} from "@prisma/client";

/**
 * Pipeline stages in the order a deal moves through them.
 *
 * The list order is the pipeline order — it drives the board columns and the
 * status dropdown, so both stay consistent with the schema.
 */
export const LEAD_STATUS_ORDER: readonly LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPERTY_SHARED,
  LeadStatus.SITE_VISIT_SCHEDULED,
  LeadStatus.SITE_VISIT_COMPLETED,
  LeadStatus.NEGOTIATION,
  LeadStatus.TOKEN_PAID,
  LeadStatus.DOCUMENTATION,
  LeadStatus.REGISTRATION,
  LeadStatus.CLOSED_WON,
  LeadStatus.CLOSED_LOST,
];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  [LeadStatus.NEW]: "New",
  [LeadStatus.QUALIFIED]: "Qualified",
  [LeadStatus.PROPERTY_SHARED]: "Property shared",
  [LeadStatus.SITE_VISIT_SCHEDULED]: "Site visit scheduled",
  [LeadStatus.SITE_VISIT_COMPLETED]: "Site visit done",
  [LeadStatus.NEGOTIATION]: "Negotiation",
  [LeadStatus.TOKEN_PAID]: "Token paid",
  [LeadStatus.DOCUMENTATION]: "Documentation",
  [LeadStatus.REGISTRATION]: "Registration",
  [LeadStatus.CLOSED_WON]: "Closed won",
  [LeadStatus.CLOSED_LOST]: "Closed lost",
};

/**
 * Tailwind classes per stage. Deliberately muted through the middle of the
 * pipeline so the two outcomes that matter — won and lost — are the only ones
 * that carry strong colour.
 */
export const LEAD_STATUS_CLASSES: Record<LeadStatus, string> = {
  [LeadStatus.NEW]: "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  [LeadStatus.QUALIFIED]: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  [LeadStatus.PROPERTY_SHARED]:
    "bg-slate-500/10 text-slate-700 dark:text-slate-300",
  [LeadStatus.SITE_VISIT_SCHEDULED]:
    "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  [LeadStatus.SITE_VISIT_COMPLETED]:
    "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  [LeadStatus.NEGOTIATION]:
    "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  [LeadStatus.TOKEN_PAID]: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  [LeadStatus.DOCUMENTATION]: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  [LeadStatus.REGISTRATION]: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  [LeadStatus.CLOSED_WON]:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  [LeadStatus.CLOSED_LOST]: "bg-red-500/10 text-red-700 dark:text-red-300",
};

export const LEAD_PRIORITY_LABELS: Record<LeadPriority, string> = {
  [LeadPriority.LOW]: "Low",
  [LeadPriority.MEDIUM]: "Medium",
  [LeadPriority.HIGH]: "High",
  [LeadPriority.URGENT]: "Urgent",
};

export const LEAD_PRIORITY_CLASSES: Record<LeadPriority, string> = {
  [LeadPriority.LOW]: "text-muted-foreground",
  [LeadPriority.MEDIUM]: "text-foreground",
  [LeadPriority.HIGH]: "text-amber-600 dark:text-amber-400",
  [LeadPriority.URGENT]: "text-red-600 dark:text-red-400 font-medium",
};

/** Portal names are rendered as the market knows them, not as enum members. */
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  [LeadSource.WEBSITE]: "Website",
  [LeadSource.FACEBOOK]: "Facebook",
  [LeadSource.GOOGLE]: "Google",
  [LeadSource.MAGICBRICKS]: "MagicBricks",
  [LeadSource.NINETYNINE_ACRES]: "99acres",
  [LeadSource.HOUSING]: "Housing.com",
  [LeadSource.WALK_IN]: "Walk-in",
  [LeadSource.REFERRAL]: "Referral",
  [LeadSource.PHONE]: "Phone",
  [LeadSource.WHATSAPP]: "WhatsApp",
  [LeadSource.IMPORT]: "Imported",
  [LeadSource.OTHER]: "Other",
};

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  [PropertyType.APARTMENT]: "Apartment",
  [PropertyType.VILLA]: "Villa",
  [PropertyType.PLOT]: "Plot",
  [PropertyType.COMMERCIAL]: "Commercial",
  [PropertyType.OFFICE]: "Office",
  [PropertyType.RETAIL]: "Retail",
};

export const LEAD_PURPOSE_LABELS: Record<LeadPurpose, string> = {
  [LeadPurpose.END_USE]: "To live in",
  [LeadPurpose.INVESTMENT]: "Investment",
};

export const LEAD_TIMELINE_LABELS: Record<LeadTimeline, string> = {
  [LeadTimeline.IMMEDIATE]: "Immediately",
  [LeadTimeline.WITHIN_3_MONTHS]: "Within 3 months",
  [LeadTimeline.WITHIN_6_MONTHS]: "Within 6 months",
  [LeadTimeline.BEYOND_6_MONTHS]: "Beyond 6 months",
  [LeadTimeline.JUST_EXPLORING]: "Just exploring",
};
