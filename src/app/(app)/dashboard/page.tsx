import {
  CalendarClock,
  Contact,
  ShieldCheck,
  TrendingUp,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasPermission, ROLE_LABELS } from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";
import { requireOrgContext } from "@/server/auth/context";

import {
  LEAD_STATUS_CLASSES,
  LEAD_STATUS_LABELS,
} from "@/features/lead/constants";
import { getLeadStats } from "@/features/lead/server/lead-stats.service";
import { canSeeAllLeads } from "@/features/lead/server/lead-scope";
import { getOrganization } from "@/features/organization/server/organization.service";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const context = await requireOrgContext();
  const canReadLeads = hasPermission(context.role, "lead:read");

  const [organization, stats] = await Promise.all([
    getOrganization(context),
    // Roles without lead access get the workspace summary only.
    canReadLeads ? getLeadStats(context) : Promise.resolve(null),
  ]);

  const firstName = context.name?.split(" ")[0];
  const seesAll = canSeeAllLeads(context);

  return (
    <>
      <PageHeader
        title={`Welcome back${firstName === undefined ? "" : `, ${firstName}`}`}
        description={
          seesAll
            ? "Your consultancy's pipeline at a glance."
            : "Your pipeline at a glance."
        }
      />

      {stats !== null && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={seesAll ? "Total leads" : "Your leads"}
            value={stats.total}
            hint={`${stats.addedThisWeek} added this week`}
            icon={Contact}
          />
          <Stat
            label="Open"
            value={stats.open}
            hint="Still in play"
            icon={TrendingUp}
          />
          <Stat
            label="Closed won"
            value={stats.won}
            hint={
              stats.total === 0
                ? "No deals yet"
                : `${Math.round((stats.won / stats.total) * 100)}% of all leads`
            }
            icon={ShieldCheck}
          />
          <Stat
            label="Follow-ups due"
            value={stats.needingFollowUp}
            hint={
              stats.needingFollowUp === 0
                ? "Nothing overdue"
                : "Overdue — chase these first"
            }
            icon={CalendarClock}
            // The one number a sales manager should act on immediately.
            emphasis={stats.needingFollowUp > 0}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {stats !== null && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Pipeline</CardTitle>
              <CardDescription>Where your leads currently sit.</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.byStatus.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-muted-foreground text-sm">
                    No leads yet. Add your first one to see the pipeline fill
                    up.
                  </p>
                  {hasPermission(context.role, "lead:create") && (
                    <Button asChild size="sm" className="mt-4">
                      <Link href="/leads">Add a lead</Link>
                    </Button>
                  )}
                </div>
              ) : (
                <ul className="space-y-3">
                  {stats.byStatus.map((row) => (
                    <li key={row.status} className="flex items-center gap-3">
                      <span
                        className={cn(
                          "inline-flex w-44 shrink-0 rounded-md px-2 py-1 text-xs font-medium",
                          LEAD_STATUS_CLASSES[row.status],
                        )}
                      >
                        {LEAD_STATUS_LABELS[row.status]}
                      </span>

                      {/* Bar width is relative to the largest stage, so the
                          shape of the pipeline is readable at a glance. */}
                      <span className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
                        <span
                          className="bg-primary block h-full rounded-full"
                          style={{
                            width: `${Math.round((row.count / (stats.byStatus[0]?.count ?? 1)) * 100)}%`,
                          }}
                        />
                      </span>

                      <span className="w-10 text-right text-sm tabular-nums">
                        {row.count}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        )}

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Workspace</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-muted-foreground text-xs">Organization</p>
              <p className="text-sm font-medium">{organization.name}</p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Members</p>
              <p className="text-sm font-medium">
                {organization.memberCount}{" "}
                <Users className="inline size-3" aria-hidden />
              </p>
            </div>
            <div>
              <p className="text-muted-foreground text-xs">Your role</p>
              <p className="text-sm font-medium">{ROLE_LABELS[context.role]}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  hint,
  icon: Icon,
  emphasis = false,
}: {
  label: string;
  value: number;
  hint: string;
  icon: typeof Contact;
  emphasis?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardDescription>{label}</CardDescription>
        <Icon className="text-muted-foreground size-4" aria-hidden />
      </CardHeader>
      <CardContent>
        <p
          className={cn(
            "text-2xl font-semibold tracking-tight tabular-nums",
            emphasis && "text-amber-600 dark:text-amber-400",
          )}
        >
          {value}
        </p>
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      </CardContent>
    </Card>
  );
}
