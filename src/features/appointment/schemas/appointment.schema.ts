import { AppointmentStatus, AppointmentType } from "@prisma/client";
import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();

/** Longest permitted booking. Guards against a mistyped end date. */
const MAX_DURATION_HOURS = 12;

export const appointmentBaseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Give the appointment a title.")
    .max(200, "Title must be at most 200 characters."),

  type: z.nativeEnum(AppointmentType),

  startAt: z.date({ message: "Choose a start time." }),
  endAt: z.date({ message: "Choose an end time." }),

  /** Empty string means not linked. */
  leadId: z.union([z.literal(""), z.string().uuid()]).optional(),
  propertyId: z.union([z.literal(""), z.string().uuid()]).optional(),
  assignedUserId: z.union([z.literal(""), z.string().uuid()]).optional(),

  location: optionalText(300),
  meetingUrl: z
    .union([z.literal(""), z.string().trim().url("Enter a valid link.")])
    .optional(),

  notes: optionalText(2000),
});

/** An appointment must end after it starts, and within a sane duration. */
function isCoherentWindow(data: { startAt: Date; endAt: Date }): boolean {
  const minutes = (data.endAt.getTime() - data.startAt.getTime()) / 60_000;
  return minutes > 0 && minutes <= MAX_DURATION_HOURS * 60;
}

const windowMessage = {
  message: `End time must be after the start, and within ${MAX_DURATION_HOURS} hours.`,
  path: ["endAt"],
};

export const createAppointmentSchema = appointmentBaseSchema.refine(
  isCoherentWindow,
  windowMessage,
);
export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;

export const updateAppointmentSchema = appointmentBaseSchema
  .extend({ id: z.string().uuid() })
  .refine(isCoherentWindow, windowMessage);
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;

export const changeAppointmentStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.nativeEnum(AppointmentStatus),
});

export const deleteAppointmentSchema = z.object({ id: z.string().uuid() });

/**
 * Calendar filters.
 *
 * `from` and `to` bound the window the calendar renders; omitting them shows
 * the current week.
 */
export const appointmentFiltersSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  type: z.nativeEnum(AppointmentType).optional(),
  status: z.nativeEnum(AppointmentStatus).optional(),
  assignedUserId: z.string().uuid().optional(),
});

export type AppointmentFilters = z.infer<typeof appointmentFiltersSchema>;
