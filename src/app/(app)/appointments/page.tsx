import { PropertyStatus, UserStatus } from "@prisma/client";
import { addDays, endOfDay, startOfDay } from "date-fns";
import { CalendarDays } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

import { AppointmentFormDialog } from "@/features/appointment/components/appointment-form-dialog";
import { AppointmentSchedule } from "@/features/appointment/components/appointment-schedule";
import { appointmentFiltersSchema } from "@/features/appointment/schemas/appointment.schema";
import {
  canSeeAllAppointments,
  listAppointments,
} from "@/features/appointment/server/appointment.service";
import { leadScope } from "@/features/lead/server/lead-scope";

export const metadata: Metadata = {
  title: "Appointments",
};

/** How far ahead the schedule looks by default. */
const DEFAULT_WINDOW_DAYS = 30;

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requirePermission("appointment:read");

  const raw = await searchParams;
  const parsed = appointmentFiltersSchema.safeParse(raw);
  const filters = parsed.success
    ? parsed.data
    : appointmentFiltersSchema.parse({});

  // Default to everything from today onwards: a schedule is forward-looking,
  // and yesterday's visits are history rather than plans.
  const from = filters.from ?? startOfDay(new Date());
  // `endOfDay`, not `startOfDay`: a window described as the next 30 days has
  // to include all of the thirtieth day, not stop at midnight on its morning.
  const to = filters.to ?? endOfDay(addDays(from, DEFAULT_WINDOW_DAYS));

  const canCreate = hasPermission(context.role, "appointment:create");

  const [appointments, members, leads, properties] = await Promise.all([
    listAppointments(context, { ...filters, from, to }),
    canCreate
      ? prisma.user.findMany({
          where: {
            organizationId: context.organizationId,
            status: UserStatus.ACTIVE,
            deletedAt: null,
          },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    canCreate
      ? prisma.lead.findMany({
          where: leadScope(context),
          select: { id: true, name: true },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
    canCreate
      ? prisma.property.findMany({
          where: {
            organizationId: context.organizationId,
            deletedAt: null,
            // Only inventory a buyer could actually be shown.
            status: {
              in: [PropertyStatus.AVAILABLE, PropertyStatus.RESERVED],
            },
          },
          select: { id: true, title: true },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const seesAll = canSeeAllAppointments(context);

  const formProps = {
    members: members.map((m) => ({ id: m.id, label: m.name ?? m.email })),
    leads,
    properties,
  };

  return (
    <>
      <PageHeader
        title="Appointments"
        description={
          seesAll
            ? "Site visits and meetings across your team."
            : "Your site visits and meetings."
        }
        action={
          canCreate ? <AppointmentFormDialog {...formProps} /> : undefined
        }
      />

      {appointments.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <CalendarDays
                className="text-muted-foreground size-6"
                aria-hidden
              />
            </div>
            <h2 className="mt-6 font-medium">Nothing scheduled</h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              {canCreate
                ? "Book a site visit — it's the strongest signal a buyer is serious."
                : "Appointments booked for you will appear here."}
            </p>
            {canCreate && (
              <Button asChild variant="outline" size="sm" className="mt-6">
                <Link href="/leads">Pick a lead to meet</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <AppointmentSchedule
          appointments={appointments}
          canUpdate={hasPermission(context.role, "appointment:update")}
          showAgent={seesAll}
        />
      )}
    </>
  );
}
