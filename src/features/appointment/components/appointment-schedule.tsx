"use client";

import { AppointmentStatus } from "@prisma/client";
import { format, isSameDay, isToday, isTomorrow } from "date-fns";
import { Loader2, MapPin, MoreHorizontal, Phone, Video } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import {
  APPOINTMENT_STATUS_CLASSES,
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_TYPE_CLASSES,
  APPOINTMENT_TYPE_LABELS,
} from "@/features/appointment/constants";
import { changeAppointmentStatusAction } from "@/features/appointment/server/appointment.actions";
import type { AppointmentSummary } from "@/features/appointment/server/appointment.service";

interface AppointmentScheduleProps {
  appointments: readonly AppointmentSummary[];
  canUpdate: boolean;
  showAgent: boolean;
}

/** Day heading, phrased the way someone reading a schedule expects. */
function dayLabel(date: Date): string {
  if (isToday(date)) {
    return `Today · ${format(date, "EEEE d MMM")}`;
  }
  if (isTomorrow(date)) {
    return `Tomorrow · ${format(date, "EEEE d MMM")}`;
  }
  return format(date, "EEEE d MMM");
}

/** Groups appointments into consecutive days, preserving their order. */
function groupByDay(
  appointments: readonly AppointmentSummary[],
): { day: Date; items: AppointmentSummary[] }[] {
  const groups: { day: Date; items: AppointmentSummary[] }[] = [];

  for (const appointment of appointments) {
    const last = groups.at(-1);

    if (last !== undefined && isSameDay(last.day, appointment.startAt)) {
      last.items.push(appointment);
    } else {
      groups.push({ day: appointment.startAt, items: [appointment] });
    }
  }

  return groups;
}

/**
 * A day-grouped schedule rather than a month grid.
 *
 * An agent's question is "what's next", not "what does March look like" — and
 * a grid collapses on a phone, which is where a site visit is actually checked.
 */
export function AppointmentSchedule({
  appointments,
  canUpdate,
  showAgent,
}: AppointmentScheduleProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function setStatus(id: string, status: AppointmentStatus): void {
    startTransition(async () => {
      const result = await changeAppointmentStatusAction({ id, status });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(
        `Marked ${APPOINTMENT_STATUS_LABELS[status].toLowerCase()}.`,
      );
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {groupByDay(appointments).map((group) => (
        <section key={group.day.toISOString()}>
          <h2 className="text-muted-foreground mb-3 text-xs font-medium tracking-wide uppercase">
            {dayLabel(group.day)}
          </h2>

          <ul className="space-y-2">
            {group.items.map((appointment) => (
              <li
                key={appointment.id}
                className="bg-card flex items-start gap-4 rounded-lg border p-4"
              >
                <div className="w-20 shrink-0 text-sm">
                  <p className="font-medium tabular-nums">
                    {format(appointment.startAt, "h:mm a")}
                  </p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {format(appointment.endAt, "h:mm a")}
                  </p>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-md px-2 py-0.5 text-xs font-medium",
                        APPOINTMENT_TYPE_CLASSES[appointment.type],
                      )}
                    >
                      {APPOINTMENT_TYPE_LABELS[appointment.type]}
                    </span>
                    <span
                      className={cn(
                        "text-xs",
                        APPOINTMENT_STATUS_CLASSES[appointment.status],
                      )}
                    >
                      {APPOINTMENT_STATUS_LABELS[appointment.status]}
                    </span>
                  </div>

                  <p className="mt-1.5 font-medium">{appointment.title}</p>

                  <div className="text-muted-foreground mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                    {appointment.leadId !== null &&
                      appointment.leadName !== null && (
                        <Link
                          href={`/leads/${appointment.leadId}`}
                          className="hover:text-foreground underline-offset-4 hover:underline"
                        >
                          {appointment.leadName}
                        </Link>
                      )}

                    {/* A tap-to-call link is the fastest path from "running
                        late" to actually telling the buyer. */}
                    {appointment.leadPhone !== null && (
                      <a
                        href={`tel:${appointment.leadPhone}`}
                        className="hover:text-foreground flex items-center gap-1"
                      >
                        <Phone className="size-3" aria-hidden />
                        {appointment.leadPhone}
                      </a>
                    )}

                    {appointment.propertyId !== null &&
                      appointment.propertyTitle !== null && (
                        <Link
                          href={`/properties/${appointment.propertyId}`}
                          className="hover:text-foreground underline-offset-4 hover:underline"
                        >
                          {appointment.propertyTitle}
                        </Link>
                      )}

                    {appointment.location !== null && (
                      <span className="flex items-center gap-1">
                        <MapPin className="size-3" aria-hidden />
                        {appointment.location}
                      </span>
                    )}

                    {appointment.meetingUrl !== null && (
                      <a
                        href={appointment.meetingUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="hover:text-foreground flex items-center gap-1"
                      >
                        <Video className="size-3" aria-hidden />
                        Join
                      </a>
                    )}

                    {showAgent && appointment.assignedUserName !== null && (
                      <span>{appointment.assignedUserName}</span>
                    )}
                  </div>
                </div>

                {canUpdate && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={isPending}
                        aria-label={`Actions for ${appointment.title}`}
                      >
                        {isPending ? (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <MoreHorizontal className="size-4" aria-hidden />
                        )}
                      </Button>
                    </DropdownMenuTrigger>

                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() =>
                          setStatus(appointment.id, AppointmentStatus.CONFIRMED)
                        }
                      >
                        Mark confirmed
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          setStatus(appointment.id, AppointmentStatus.COMPLETED)
                        }
                      >
                        Mark completed
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onSelect={() =>
                          setStatus(appointment.id, AppointmentStatus.NO_SHOW)
                        }
                      >
                        Mark no-show
                      </DropdownMenuItem>

                      <DropdownMenuSeparator />

                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          setStatus(appointment.id, AppointmentStatus.CANCELLED)
                        }
                      >
                        Cancel appointment
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
