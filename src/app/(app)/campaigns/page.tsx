import { CampaignStatus } from "@prisma/client";
import { format, formatDistanceToNow } from "date-fns";
import { Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";

import { CampaignLiveRefresh } from "@/features/call/components/campaign-live-refresh";
import { ScheduleList } from "@/features/call/components/schedule-list";
import {
  CAMPAIGN_PAUSE_LABELS,
  CAMPAIGN_STATUS_CLASSES,
  CAMPAIGN_STATUS_LABELS,
} from "@/features/call/constants";
import {
  listCampaigns,
  type CampaignSummary,
} from "@/features/call/server/campaign.service";
import { listSchedules } from "@/features/call/server/campaign-schedule.service";

export const metadata: Metadata = {
  title: "Campaigns",
};

export default async function CampaignsPage() {
  const context = await requirePermission("call:bulk_place");

  const [campaigns, schedules] = await Promise.all([
    listCampaigns(context),
    listSchedules(context),
  ]);

  const hasLiveCampaign = campaigns.some(
    (campaign) =>
      campaign.status === CampaignStatus.SCHEDULED ||
      campaign.status === CampaignStatus.RUNNING ||
      campaign.status === CampaignStatus.PAUSED,
  );

  return (
    <>
      <PageHeader
        title="Campaigns"
        description="Lists the AI is working through, one call at a time."
        action={
          <Button asChild variant="outline">
            <Link href="/leads">Start one from leads</Link>
          </Button>
        }
      />

      {hasLiveCampaign && <CampaignLiveRefresh />}

      <ScheduleList schedules={schedules} />

      {campaigns.length === 0 && schedules.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <Megaphone className="text-muted-foreground size-6" aria-hidden />
            </div>
            <h2 className="mt-6 font-medium">No campaigns yet</h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              Filter your leads down to the list you want called, then hand it
              to the AI. It works through them a few at a time and logs every
              conversation.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-6">
              <Link href="/leads">Go to leads</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {campaigns.map((campaign) => (
            <CampaignCard key={campaign.id} campaign={campaign} />
          ))}
        </div>
      )}
    </>
  );
}

function CampaignCard({ campaign }: { campaign: CampaignSummary }) {
  const isLive = campaign.status === CampaignStatus.RUNNING;

  return (
    <Card className="transition-colors hover:border-foreground/20">
      <CardContent className="py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href={`/campaigns/${campaign.id}`}
              className="font-medium hover:underline"
            >
              {campaign.name}
            </Link>
            <p className="text-muted-foreground mt-1 text-xs">
              {campaign.startedByName ?? "Someone since removed"} ·{" "}
              {formatDistanceToNow(campaign.createdAt)} ago
              {isLive && ` · ${String(campaign.concurrency)} at a time`}
            </p>
          </div>

          <span
            className={cn(
              "inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
              CAMPAIGN_STATUS_CLASSES[campaign.status],
            )}
          >
            {CAMPAIGN_STATUS_LABELS[campaign.status]}
            {campaign.dialing > 0 && ` · ${String(campaign.dialing)} ringing`}
          </span>
        </div>

        <div className="mt-4">
          <div
            className="bg-muted h-1.5 w-full overflow-hidden rounded-full"
            role="progressbar"
            aria-valuenow={campaign.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${campaign.name} progress`}
          >
            <div
              className={cn(
                "h-full rounded-full transition-all",
                isLive ? "bg-emerald-500" : "bg-muted-foreground/40",
              )}
              style={{ width: `${String(campaign.progress)}%` }}
            />
          </div>

          <p className="text-muted-foreground mt-2 text-xs tabular-nums">
            {campaign.settled} of {campaign.total} called · {campaign.progress}%
          </p>
        </div>

        {campaign.status === CampaignStatus.PAUSED &&
          campaign.pauseReason !== null && (
            <p className="text-muted-foreground mt-3 text-xs">
              {CAMPAIGN_PAUSE_LABELS[campaign.pauseReason]}
            </p>
          )}

        {campaign.status === CampaignStatus.SCHEDULED &&
          campaign.scheduledFor !== null && (
            <p className="text-muted-foreground mt-3 text-xs">
              Starts {format(campaign.scheduledFor, "d MMM, h:mm a")}
            </p>
          )}
      </CardContent>
    </Card>
  );
}
