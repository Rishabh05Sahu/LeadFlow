import { UserStatus } from "@prisma/client";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft, Mail, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { formatBudgetRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";
import { canDialFromApp } from "@/server/telephony/registry";
import { prisma } from "@/server/db/prisma";

import { AiCallButton } from "@/features/call/components/ai-call-button";
import { LogCallDialog } from "@/features/call/components/log-call-dialog";
import {
  CALL_OUTCOME_CLASSES,
  CALL_OUTCOME_LABELS,
  formatDuration,
} from "@/features/call/constants";
import { listCallsForLead } from "@/features/call/server/call.service";
import { LeadFormDialog } from "@/features/lead/components/lead-form-dialog";
import { LeadStatusControl } from "@/features/lead/components/lead-status-control";
import {
  LEAD_PRIORITY_CLASSES,
  LEAD_PRIORITY_LABELS,
  LEAD_PURPOSE_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_TIMELINE_LABELS,
  PROPERTY_TYPE_LABELS,
} from "@/features/lead/constants";
import { getLead } from "@/features/lead/server/lead.service";

export const metadata: Metadata = {
  title: "Lead",
};

export default async function LeadDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requirePermission("lead:read");
  const { id } = await params;

  // Scoped: a lead in another tenant — or another agent's, when the caller
  // lacks `lead:read_all` — throws NotFound rather than rendering.
  const lead = await getLead(context, id);

  const canUpdate = hasPermission(context.role, "lead:update");
  const canAssign = hasPermission(context.role, "lead:assign");
  const canLogCall = hasPermission(context.role, "call:log");
  // Both must hold: the permission, and a provider that can actually dial.
  const canAiCall =
    hasPermission(context.role, "call:place") && canDialFromApp();

  const calls = hasPermission(context.role, "call:read")
    ? await listCallsForLead(context, lead.id)
    : [];

  const members = canAssign
    ? await prisma.user.findMany({
        where: {
          organizationId: context.organizationId,
          status: UserStatus.ACTIVE,
          deletedAt: null,
        },
        select: { id: true, name: true, email: true },
        orderBy: { name: "asc" },
      })
    : [];

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-4 -ml-2">
        <Link href="/leads">
          <ArrowLeft className="size-4" aria-hidden />
          Back to leads
        </Link>
      </Button>

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{lead.name}</h1>

          <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-4 text-sm">
            {/* Tel and mailto links: on a phone this is the fastest path from
                reading a lead to actually contacting them. */}
            <a
              href={`tel:${lead.phone}`}
              className="hover:text-foreground flex items-center gap-1.5"
            >
              <Phone className="size-3.5" aria-hidden />
              {lead.phone}
            </a>
            {lead.email !== null && (
              <a
                href={`mailto:${lead.email}`}
                className="hover:text-foreground flex items-center gap-1.5"
              >
                <Mail className="size-3.5" aria-hidden />
                {lead.email}
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAiCall && <AiCallButton leadId={lead.id} leadName={lead.name} />}
          {canLogCall && (
            <LogCallDialog
              leadId={lead.id}
              leadName={lead.name}
              leadPhone={lead.phone}
            />
          )}
          {canUpdate && (
            <LeadStatusControl
              leadId={lead.id}
              status={lead.status}
              disabled={!canUpdate}
            />
          )}
          {canUpdate && (
            <LeadFormDialog
              leadId={lead.id}
              canAssign={canAssign}
              members={members.map((member) => ({
                id: member.id,
                label: member.name ?? member.email,
              }))}
              defaultValues={{
                name: lead.name,
                phone: lead.phone,
                email: lead.email ?? undefined,
                budgetMin: lead.budgetMin ?? undefined,
                budgetMax: lead.budgetMax ?? undefined,
                preferredLocation: lead.preferredLocation ?? undefined,
                city: lead.city ?? undefined,
                propertyType: lead.propertyType ?? undefined,
                configuration: lead.configuration ?? undefined,
                purpose: lead.purpose ?? undefined,
                timeline: lead.timeline ?? undefined,
                loanRequired: lead.loanRequired ?? undefined,
                source: lead.source,
                priority: lead.priority,
                notes: lead.notes ?? undefined,
                assignedUserId: lead.assignedUserId ?? "",
              }}
              trigger={<Button variant="outline">Edit</Button>}
            />
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Requirement</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
              <Detail label="Budget">
                {formatBudgetRange(lead.budgetMin, lead.budgetMax)}
              </Detail>
              <Detail label="Location">
                {lead.preferredLocation ?? "—"}
                {lead.city !== null && `, ${lead.city}`}
              </Detail>
              <Detail label="Property type">
                {lead.propertyType === null
                  ? "—"
                  : PROPERTY_TYPE_LABELS[lead.propertyType]}
              </Detail>
              <Detail label="Configuration">{lead.configuration ?? "—"}</Detail>
              <Detail label="Purpose">
                {lead.purpose === null
                  ? "—"
                  : LEAD_PURPOSE_LABELS[lead.purpose]}
              </Detail>
              <Detail label="Timeline">
                {lead.timeline === null
                  ? "—"
                  : LEAD_TIMELINE_LABELS[lead.timeline]}
              </Detail>
              <Detail label="Home loan">
                {lead.loanRequired === null
                  ? "—"
                  : lead.loanRequired
                    ? "Required"
                    : "Not required"}
              </Detail>
              <Detail label="Source">{LEAD_SOURCE_LABELS[lead.source]}</Detail>
            </CardContent>
          </Card>

          {lead.notes !== null && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-wrap">{lead.notes}</p>
              </CardContent>
            </Card>
          )}

          {calls.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Calls</CardTitle>
                <CardDescription>
                  What was said, and how it went.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-4">
                  {calls.map((call) => (
                    <li key={call.id} className="text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        {call.outcome !== null && (
                          <span
                            className={cn(
                              "rounded-md px-2 py-0.5 text-xs font-medium",
                              CALL_OUTCOME_CLASSES[call.outcome],
                            )}
                          >
                            {CALL_OUTCOME_LABELS[call.outcome]}
                          </span>
                        )}
                        <span className="text-muted-foreground text-xs">
                          {format(call.startedAt, "d MMM, h:mm a")}
                          {call.durationSeconds > 0 &&
                            ` · ${formatDuration(call.durationSeconds)}`}
                          {call.agentName !== null && ` · ${call.agentName}`}
                        </span>
                      </div>

                      {call.notes !== null && (
                        <p className="mt-1 whitespace-pre-wrap">{call.notes}</p>
                      )}

                      {call.summary !== null && (
                        <p className="text-muted-foreground mt-1 text-xs">
                          {call.summary}
                        </p>
                      )}

                      {/* Served through the app, not straight from the
                          provider: its URL is a private bucket path that will
                          not play, and the signed form expires. */}
                      {call.recordingUrl !== null && (
                        <audio
                          controls
                          preload="none"
                          src={`/api/calls/${call.id}/recording`}
                          className="mt-2 w-full"
                        >
                          Your browser cannot play this recording.
                        </audio>
                      )}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">History</CardTitle>
              <CardDescription>
                Everything that has happened to this lead.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="space-y-4">
                {lead.activities.map((activity) => (
                  <li key={activity.id} className="flex gap-3 text-sm">
                    <span
                      aria-hidden
                      className="bg-border mt-1.5 size-2 shrink-0 rounded-full"
                    />
                    <div className="min-w-0">
                      <p>{activity.summary}</p>
                      <p className="text-muted-foreground text-xs">
                        {activity.actorName ?? "System"} ·{" "}
                        <time dateTime={activity.createdAt.toISOString()}>
                          {format(activity.createdAt, "d MMM yyyy, h:mm a")}
                        </time>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Detail label="Owner">
              {lead.assignedUserName ?? "Unassigned"}
            </Detail>
            <Detail label="Priority">
              <span className={cn(LEAD_PRIORITY_CLASSES[lead.priority])}>
                {LEAD_PRIORITY_LABELS[lead.priority]}
              </span>
            </Detail>
            <Detail label="Added">
              {formatDistanceToNow(lead.createdAt)} ago
            </Detail>
            {lead.nextFollowUpAt !== null && (
              <Detail label="Next follow-up">
                {format(lead.nextFollowUpAt, "d MMM yyyy")}
              </Detail>
            )}
            {lead.lostReason !== null && (
              <Detail label="Lost because">{lead.lostReason}</Detail>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}
