import { Building2, ShieldCheck, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { requireOrgContext } from "@/server/auth/context";

import { getOrganization } from "@/features/organization/server/organization.service";

export const metadata: Metadata = {
  title: "Dashboard",
};

export default async function DashboardPage() {
  const context = await requireOrgContext();
  const organization = await getOrganization(context);

  const stats = [
    {
      label: "Workspace",
      value: organization.name,
      hint: `leadflow.ai/${organization.slug}`,
      icon: Building2,
    },
    {
      label: "Active members",
      value: String(organization.memberCount),
      hint:
        organization.memberCount === 1
          ? "Just you so far"
          : "Across your consultancy",
      icon: Users,
    },
    {
      label: "Your role",
      value: ROLE_LABELS[context.role],
      hint: "Determines what you can see and change",
      icon: ShieldCheck,
    },
  ];

  return (
    <>
      <PageHeader
        title={`Welcome back${context.name === null ? "" : `, ${context.name.split(" ")[0]}`}`}
        description="Your workspace at a glance."
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.label}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardDescription>{stat.label}</CardDescription>
                <Icon className="text-muted-foreground size-4" aria-hidden />
              </CardHeader>
              <CardContent>
                <p className="truncate text-2xl font-semibold tracking-tight">
                  {stat.value}
                </p>
                <p className="text-muted-foreground mt-1 text-xs">
                  {stat.hint}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* The dashboard's lead and pipeline metrics arrive with the modules that
          produce them. Stating that plainly is better than showing zeroes that
          look like a reporting bug. */}
      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center gap-3">
            <CardTitle className="text-base">Pipeline metrics</CardTitle>
            <Badge variant="secondary">Coming in Phase 2</Badge>
          </div>
          <CardDescription>
            Lead volume, response times, conversion and revenue forecasting
            appear here once lead capture is live.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" size="sm">
            <Link href="/team">View your team</Link>
          </Button>
        </CardContent>
      </Card>
    </>
  );
}
