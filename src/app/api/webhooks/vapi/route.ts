import { CallProvider } from "@prisma/client";
import { NextResponse } from "next/server";

import { createLogger } from "@/lib/logger";
import { ingestCallReport } from "@/features/call/server/call-ingest.service";
import { getTelephonyProvider } from "@/server/telephony/registry";
import { parseVapiMessage } from "@/server/telephony/vapi/payloads";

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
 * Always answers 200 once verified, including for payloads it ignores. A
 * provider treats a non-2xx as a failure and retries, so returning an error
 * for a message type we simply do not act on would produce an endless retry
 * loop over normal traffic.
 */
export async function POST(request: Request): Promise<NextResponse> {
  const provider = getTelephonyProvider();

  if (provider === null) {
    // Nothing is configured, so nothing legitimate can be arriving here.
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

  if (message.kind !== "report" || message.report === undefined) {
    // Status pings, transcripts and tool calls all land here too.
    return NextResponse.json({ received: true });
  }

  if (message.organizationId === undefined) {
    // Without the metadata we attach when placing a call there is no way to
    // know whose call this is. Guessing across tenants is the one mistake this
    // codebase must not make, so the report is dropped and logged loudly.
    log.error(
      { providerCallId: message.report.providerCallId },
      "vapi report has no organizationId in metadata — dropping. Inbound calls need per-organization number mapping.",
    );
    return NextResponse.json({ received: true });
  }

  try {
    const ingested = await ingestCallReport(
      {
        organizationId: message.organizationId,
        leadId: message.leadId,
        agentId: message.agentId,
      },
      CallProvider.VAPI,
      message.report,
    );

    if (ingested === null) {
      // Dropped deliberately — an unknown tenant will never become known, so
      // a retry would loop indefinitely.
      log.warn(
        { providerCallId: message.report.providerCallId },
        "vapi report dropped",
      );
    }
  } catch (error) {
    // A 500 makes Vapi retry, which is what we want for a transient database
    // failure — the ingest is idempotent, so a retry is safe.
    log.error({ err: error }, "failed to ingest vapi report");
    return NextResponse.json({ error: "Ingest failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
