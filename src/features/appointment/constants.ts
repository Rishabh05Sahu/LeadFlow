import { AppointmentStatus, AppointmentType } from "@prisma/client";

export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  [AppointmentType.SITE_VISIT]: "Site visit",
  [AppointmentType.OFFICE_MEETING]: "Office meeting",
  [AppointmentType.ONLINE_MEETING]: "Online meeting",
  [AppointmentType.CALL]: "Call",
};

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  [AppointmentStatus.SCHEDULED]: "Scheduled",
  [AppointmentStatus.CONFIRMED]: "Confirmed",
  [AppointmentStatus.COMPLETED]: "Completed",
  [AppointmentStatus.CANCELLED]: "Cancelled",
  [AppointmentStatus.NO_SHOW]: "No show",
};

/**
 * A site visit is the strongest predictor of a sale, so it carries the most
 * prominent colour; the outcomes that need chasing are the other loud ones.
 */
export const APPOINTMENT_TYPE_CLASSES: Record<AppointmentType, string> = {
  [AppointmentType.SITE_VISIT]:
    "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  [AppointmentType.OFFICE_MEETING]:
    "bg-blue-500/10 text-blue-700 dark:text-blue-300",
  [AppointmentType.ONLINE_MEETING]:
    "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  [AppointmentType.CALL]: "bg-slate-500/10 text-slate-700 dark:text-slate-300",
};

export const APPOINTMENT_STATUS_CLASSES: Record<AppointmentStatus, string> = {
  [AppointmentStatus.SCHEDULED]: "text-muted-foreground",
  [AppointmentStatus.CONFIRMED]: "text-emerald-600 dark:text-emerald-400",
  [AppointmentStatus.COMPLETED]: "text-emerald-600 dark:text-emerald-400",
  [AppointmentStatus.CANCELLED]: "text-muted-foreground line-through",
  [AppointmentStatus.NO_SHOW]: "text-red-600 dark:text-red-400",
};
