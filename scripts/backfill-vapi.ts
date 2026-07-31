/**
 * Recovers call reports Vapi already delivered but nothing was listening for.
 *
 * A call's recording, transcript and outcome arrive once, on the end-of-call
 * webhook. If that delivery fails — the server URL pointed at a dev tunnel that
 * has since died, the deployment was behind an auth wall — the report is gone
 * from the app's point of view and the call sits at QUEUED forever, with no
 * recording to play. Vapi keeps its own copy, so the report can be fetched back
 * and replayed through the ordinary ingest path.
 *
 * Replays rather than writes directly: `ingestCallReport` is what the webhook
 * uses, so a backfilled call is indistinguishable from one that arrived on
 * time, and it is idempotent — running this twice is safe.
 *
 *   pnpm backfill           show what would change, write nothing
 *   pnpm backfill --apply   write it
 */

import { CallProvider } from "@prisma/client";

import {
  advanceCampaign,
  finishCampaignEntry,
} from "@/features/call/server/campaign.service";
import { ingestCallReport } from "@/features/call/server/call-ingest.service";
import { parseVapiMessage } from "@/server/telephony/vapi/payloads";

const APPLY = process.argv.includes("--apply");
const LIMIT = 100;

interface VapiCall {
  id: string;
  startedAt?: string;
  endedAt?: string;
  artifact?: { recordingUrl?: string; transcript?: string };
  recordingUrl?: string;
  transcript?: string;
}

/**
 * Rebuilds the webhook envelope Vapi would have posted for a finished call.
 *
 * The REST representation and the webhook payload carry the same fields in a
 * slightly different shape, so this is a reshape rather than an invention —
 * everything here came from Vapi.
 */
function toEndOfCallReport(call: Record<string, unknown>): unknown {
  const started = typeof call.startedAt === "string" ? call.startedAt : undefined;
  const ended = typeof call.endedAt === "string" ? call.endedAt : undefined;

  const durationSeconds =
    started !== undefined && ended !== undefined
      ? Math.max(0, (new Date(ended).getTime() - new Date(started).getTime()) / 1000)
      : 0;

  return {
    message: {
      type: "end-of-call-report",
      endedReason: call.endedReason,
      call: {
        id: call.id,
        type: call.type,
        customer: call.customer,
        metadata: call.metadata,
      },
      // Older calls carry these at the top level rather than under `artifact`.
      artifact: call.artifact ?? {
        recordingUrl: call.recordingUrl,
        transcript: call.transcript,
      },
      analysis: call.analysis,
      startedAt: started,
      endedAt: ended,
      durationSeconds,
      cost: call.cost,
      phoneNumber: { id: call.phoneNumberId },
    },
  };
}

async function main(): Promise<void> {
  const apiKey = process.env.VAPI_API_KEY;

  if (apiKey === undefined || apiKey === "") {
    console.error("VAPI_API_KEY is not set.");
    process.exit(1);
  }

  const response = await fetch(`https://api.vapi.ai/call?limit=${String(LIMIT)}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!response.ok) {
    console.error(`Vapi refused the request (${String(response.status)}).`);
    process.exit(1);
  }

  const calls = (await response.json()) as VapiCall[];

  console.log(`${String(calls.length)} calls fetched from Vapi.`);
  console.log(APPLY ? "Applying." : "Dry run — nothing will be written.\n");

  let ingested = 0;
  let skipped = 0;
  let failed = 0;

  for (const call of calls) {
    const record = call as unknown as Record<string, unknown>;
    const parsed = parseVapiMessage(toEndOfCallReport(record));

    // A call still ringing has no report to recover yet.
    if (parsed.kind !== "report" || parsed.report === undefined) {
      skipped += 1;
      continue;
    }

    // Without the tenant there is nothing to attach the call to. Calls placed
    // before metadata was attached fall in here, and cannot be recovered.
    if (parsed.organizationId === undefined) {
      skipped += 1;
      continue;
    }

    const hasAudio = parsed.report.recordingUrl !== null;
    const label = `${call.id.slice(0, 8)}  ${String(parsed.report.durationSeconds).padStart(4)}s  ${parsed.report.endedReason ?? "-"}`;

    if (!APPLY) {
      console.log(`  ${label}  ${hasAudio ? "recording" : "no recording"}`);
      ingested += 1;
      continue;
    }

    try {
      const result = await ingestCallReport(
        {
          organizationId: parsed.organizationId,
          ...(parsed.leadId === undefined ? {} : { leadId: parsed.leadId }),
          ...(parsed.agentId === undefined ? {} : { agentId: parsed.agentId }),
        },
        CallProvider.VAPI,
        parsed.report,
      );

      if (result === null) {
        skipped += 1;
        continue;
      }

      // A campaign whose call never reported is still holding the slot open.
      // Settling it here is what lets the campaign move on.
      if (parsed.campaignEntryId !== undefined) {
        const finished = await finishCampaignEntry(
          parsed.campaignEntryId,
          result.callId,
        );

        if (finished !== null) {
          await advanceCampaign(finished.campaignId);
        }
      }

      console.log(`  ${label}  ${result.created ? "created" : "updated"}`);
      ingested += 1;
    } catch (error) {
      console.error(`  ${label}  FAILED — ${String(error)}`);
      failed += 1;
    }
  }

  console.log(
    `\n${String(ingested)} ${APPLY ? "ingested" : "recoverable"}, ${String(skipped)} skipped, ${String(failed)} failed.`,
  );
}

void main();
