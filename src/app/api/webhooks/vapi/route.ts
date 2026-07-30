import { CallProvider } from "@prisma/client";
import { NextResponse } from "next/server";

import { createLogger } from "@/lib/logger";
import {
  advanceCampaign,
  finishCampaignEntry,
} from "@/features/call/server/campaign.service";
import { failureNote } from "@/features/call/call-status-policy";
import {
  ingestCallReport,
  reconcileCallStatus,
} from "@/features/call/server/call-ingest.service";
import {
  resolveInboundCaller,
  resolveOrganizationByPhoneNumber,
} from "@/features/call/server/inbound.service";
import { getTelephonyProvider } from "@/server/telephony/registry";
import { parseVapiMessage } from "@/server/telephony/vapi/payloads";
import { handleToolCalls } from "@/server/telephony/vapi/tool-calls";

const log = createLogger("vapi-webhook");

/** Prisma and crypto are unavailable on the edge. */
export const runtime = "nodejs";

/**
 * Vapi server webhook.
 *
 * Public by necessity — Vapi has no session — so the shared secret is the only
 * thing standing between this endpoint and anyone able to write call records.
 * Every delivery is verified before its body is looked at.
 *
 * Answers 200 for anything it chooses not to act on. A provider treats a
 * non-2xx as a failure and retries, so erroring on a message type we ignore
 * would turn ordinary traffic into a retry loop. Tool calls in particular
 * *must* be 200 even when they fail: Vapi discards any other status, leaving
 * the assistant silent with a buyer on the line.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const provider = getTelephonyProvider();

  if (provider === null) {
    return NextResponse.json({ error: "Not configured" }, { status: 404 });
  }

  const rawBody = await request.text();

  if (!provider.verifyWebhook(rawBody, request.headers)) {
    log.warn("rejected an unverified vapi webhook");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const message = parseVapiMessage(payload);

  // Outbound calls carry the tenant in metadata we attached. Inbound calls
  // carry none, so the number the buyer *dialled* identifies the consultancy —
  // never the caller's own number, which could match leads in several tenants.
  const organizationId =
    message.organizationId ??
    (message.phoneNumberId === undefined
      ? undefined
      : ((await resolveOrganizationByPhoneNumber(message.phoneNumberId)) ??
        undefined));

  if (message.kind === "tool-calls") {
    if (organizationId === undefined) {
      log.error("tool call on a call that maps to no organization");
      return NextResponse.json({ results: [] });
    }

    const results = await handleToolCalls(message.raw, {
      organizationId,
      leadId: message.leadId ?? null,
    });

    return NextResponse.json({ results });
  }

  // A call that dies before it rings — an unverified number, a barred
  // destination — never sends an end-of-call report. Its status update is the
  // only word we get, so it is what settles the call and frees the campaign
  // slot the call was holding.
  if (message.kind === "status") {
    if (message.providerCallId === undefined || message.status === undefined) {
      return NextResponse.json({ received: true });
    }

    const { failed } = await reconcileCallStatus({
      providerCallId: message.providerCallId,
      status: message.status,
      endedReason: message.endedReason ?? null,
      endedMessage: message.endedMessage ?? null,
    });

    if (failed && message.campaignEntryId !== undefined) {
      const settled = await finishCampaignEntry(message.campaignEntryId, null, {
        reason: failureNote(
          message.endedReason ?? null,
          message.endedMessage ?? null,
        ),
      });

      if (settled !== null) {
        await advanceCampaign(settled.campaignId);
      }
    }

    return NextResponse.json({ received: true });
  }

  if (message.kind !== "report" || message.report === undefined) {
    return NextResponse.json({ received: true });
  }

  if (organizationId === undefined) {
    log.error(
      { providerCallId: message.report.providerCallId },
      "call report maps to no organization — dropping",
    );
    return NextResponse.json({ received: true });
  }

  try {
    // An inbound call from an unknown number becomes a lead. A buyer who rang
    // and was never recorded is the exact loss this product exists to prevent.
    const leadId =
      message.leadId ??
      (await resolveInboundCaller(
        organizationId,
        message.report.direction,
        message.callerNumber ?? message.report.toNumber,
      ));

    const ingested = await ingestCallReport(
      {
        organizationId,
        leadId: leadId ?? undefined,
        agentId: message.agentId,
      },
      CallProvider.VAPI,
      message.report,
    );

    if (ingested === null) {
      log.warn(
        { providerCallId: message.report.providerCallId },
        "vapi report dropped",
      );
    }

    // A campaign call finishing is what releases the next one. Done after the
    // ingest so the entry is never marked complete for a report that failed to
    // store, and outside its transaction so a campaign that cannot advance
    // still leaves the call itself recorded.
    if (message.campaignEntryId !== undefined) {
      const finished = await finishCampaignEntry(
        message.campaignEntryId,
        ingested?.callId ?? null,
      );

      if (finished !== null) {
        await advanceCampaign(finished.campaignId);
      }
    }
  } catch (error) {
    // A 500 makes Vapi retry, which is right for a transient database failure —
    // the ingest is idempotent, so a retry is safe.
    log.error({ err: error }, "failed to ingest vapi report");
    return NextResponse.json({ error: "Ingest failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
