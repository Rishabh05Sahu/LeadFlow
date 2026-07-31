import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { env } from "@/config/env";
import { createLogger } from "@/lib/logger";
import { sweepCampaigns } from "@/features/call/server/campaign.service";
import { runDueSchedules } from "@/features/call/server/campaign-schedule.service";

const log = createLogger("cron-campaigns");

/** Prisma is unavailable on the edge. */
export const runtime = "nodejs";

/** A sweep must never be served from a cache. */
export const dynamic = "force-dynamic";

/**
 * Scheduled sweep of calling campaigns.
 *
 * Campaigns normally advance themselves: each finished call's webhook releases
 * the next one. Two things break that chain and neither can repair itself — a
 * call whose report never arrives holds its slot forever, and a campaign paused
 * overnight has nothing to wake it when the calling window reopens. This route
 * is what handles both, so a half-finished list does not sit there until
 * somebody notices.
 *
 * Runs every few minutes. Doing nothing is the normal outcome.
 *
 * Authenticated with a deployment secret rather than a session: there is no
 * user behind a cron trigger. Refuses everything when the secret is unset,
 * because an open endpoint that places calls is worse than one that never runs.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const secret = env.CRON_SECRET;

  if (secret === undefined) {
    log.warn("refusing the campaign sweep: CRON_SECRET is not set");
    return NextResponse.json({ error: "Not configured" }, { status: 404 });
  }

  const presented =
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;

  if (presented === null || !safeEqual(presented, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Schedules first: a campaign they create should be advanced by the same
  // sweep rather than waiting another five minutes to place its first call.
  const schedules = await runDueSchedules();
  const result = await sweepCampaigns();

  const payload = { ...result, schedules };

  if (
    result.releasedEntries > 0 ||
    result.resumedCampaigns > 0 ||
    schedules.started > 0 ||
    schedules.paused > 0
  ) {
    log.info(payload, "campaign sweep made progress");
  }

  return NextResponse.json(payload);
}

/** Constant-time comparison, so a wrong secret cannot be found byte by byte. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");

  if (left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}
