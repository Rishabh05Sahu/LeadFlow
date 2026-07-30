import { CampaignStatus, type CallOutcome } from "@prisma/client";
import { format, formatDistanceToNow } from "date-fns";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";

import { CampaignControls } from "@/features/call/components/campaign-controls";
import { CampaignLiveRefresh } from "@/features/call/components/campaign-live-refresh";
import {
  CALL_OUTCOME_LABELS,
  CAMPAIGN_ENTRY_CLASSES,
  CAMPAIGN_ENTRY_LABELS,
  CAMPAIGN_PAUSE_LABELS,
  CAMPAIGN_STATUS_CLASSES,
  CAMPAIGN_STATUS_LABELS,
  formatDuration,
} from "@/features/call/constants";
import { getCampaign } from "@/features/call/server/campaign.service";

export const metadata: Metadata = {
  title: "Campaign",
};

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const context = await requirePermission("call:bulk_place");
  const { id } = await params;

  // Scoped: a campaign in another tenant throws NotFound rather than rendering,
  // so this page cannot be used to probe for other organizations' work.
  const campaign = await getCampaign(context, id);

  const isLive =
    campaign.status === CampaignStatus.SCHEDULED ||
    campaign.status === CampaignStatus.RUNNING ||
    campaign.status === CampaignStatus.PAUSED;

  return (
    <>
      <Link
        href="/campaigns"
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1 text-sm"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All campaigns
      </Link>

      <PageHeader
        title={campaign.name}
        description={`Started by ${campaign.startedByName ?? "someone since removed"} · ${formatDistanceToNow(campaign.createdAt)} ago`}
        action={
          <CampaignControls
            campaignId={campaign.id}
            status={campaign.status}
            dialing={campaign.dialing}
            total={campaign.total}
          />
        }
      />

      {isLive && <CampaignLiveRefresh />}

      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat
          label="Status"
          value={CAMPAIGN_STATUS_LABELS[campaign.status]}
          hint={
            campaign.status === CampaignStatus.SCHEDULED &&
            campaign.scheduledFor !== null
              ? `Starts ${format(campaign.scheduledFor, "d MMM, h:mm a")}`
              : campaign.status === CampaignStatus.PAUSED &&
                  campaign.pauseReason !== null
                ? CAMPAIGN_PAUSE_LABELS[campaign.pauseReason]
                : campaign.completedAt !== null
                  ? `Finished ${format(campaign.completedAt, "d MMM, h:mm a")}`
                  : undefined
          }
          className={CAMPAIGN_STATUS_CLASSES[campaign.status]}
        />
        <Stat
          label="Called"
          value={`${String(campaign.settled)} / ${String(campaign.total)}`}
          hint={`${String(campaign.progress)}% through the list`}
        />
        <Stat
          label="On the phone"
          value={String(campaign.dialing)}
          hint={`Up to ${String(campaign.concurrency)} at a time`}
        />
        <Stat
          label="Waiting"
          value={String(
            Math.max(0, campaign.total - campaign.settled - campaign.dialing),
          )}
          hint={
            campaign.status === CampaignStatus.CANCELLED
              ? "Stopped — these were never called"
              : undefined
          }
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Leads on this campaign</caption>
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  <th scope="col" className="px-6 py-3 font-medium">
                    Lead
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    State
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Outcome
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Length
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Called
                  </th>
                </tr>
              </thead>
              <tbody>
                {campaign.entries.map((entry) => (
                  <tr key={entry.id} className="border-b last:border-0">
                    <td className="px-6 py-4">
                      <Link
                        href={`/leads/${entry.leadId}`}
                        className="font-medium hover:underline"
                      >
                        {entry.leadName}
                      </Link>
                      <span className="text-muted-foreground block text-xs">
                        {entry.leadPhone}
                      </span>
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={cn(
                          "inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
                          CAMPAIGN_ENTRY_CLASSES[entry.status],
                        )}
                      >
                        {CAMPAIGN_ENTRY_LABELS[entry.status]}
                      </span>
                      {/* Why it was skipped or failed matters more than that it was. */}
                      {entry.reason !== null && (
                        <span className="text-muted-foreground block max-w-56 text-xs">
                          {entry.reason}
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      {entry.callOutcome === null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <>
                          {CALL_OUTCOME_LABELS[entry.callOutcome as CallOutcome]}
                          {entry.callSummary !== null && (
                            <span className="text-muted-foreground block max-w-md text-xs">
                              {entry.callSummary}
                            </span>
                          )}
                        </>
                      )}
                    </td>

                    <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                      {entry.durationSeconds === null
                        ? "—"
                        : formatDuration(entry.durationSeconds)}
                    </td>

                    <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                      {entry.dialedAt === null
                        ? "—"
                        : format(entry.dialedAt, "d MMM, h:mm a")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </>
  );
}

function Stat({
  label,
  value,
  hint,
  className,
}: {
  label: string;
  value: string;
  hint?: string | undefined;
  className?: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-muted-foreground text-xs">{label}</p>
        <p
          className={cn(
            "mt-1 inline-flex rounded-md text-2xl font-semibold tracking-tight tabular-nums",
            className !== undefined && "px-2 py-1 text-base",
            className,
          )}
        >
          {value}
        </p>
        {hint !== undefined && (
          <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
        )}
      </CardContent>
    </Card>
  );
}
