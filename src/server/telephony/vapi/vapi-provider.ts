import { CallProvider } from "@prisma/client";
import { timingSafeEqual } from "node:crypto";

import { env } from "@/config/env";
import { createLogger } from "@/lib/logger";
import {
  ProviderNotConfiguredError,
  type CallReport,
  type PlaceCallInput,
  type PlaceCallResult,
  type TelephonyProvider,
} from "@/server/telephony/provider";
import { parseVapiMessage } from "@/server/telephony/vapi/payloads";

const log = createLogger("vapi");

const VAPI_API_URL = "https://api.vapi.ai/call";

/** Give up rather than hold a request open if Vapi is slow to accept a call. */
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Vapi voice AI provider.
 *
 * Outbound calls are handed to a configured assistant, which talks to the buyer
 * and reports back over the webhook with a transcript, recording, summary and
 * whatever structured fields the assistant's prompt asked it to extract.
 *
 * The organization, lead and agent are attached as call metadata, and that is
 * what attributes the report when it returns. Deriving the tenant from the
 * phone number instead would mean guessing, and guessing wrong across tenants
 * is the one mistake this codebase must not make.
 */
export class VapiProvider implements TelephonyProvider {
  readonly id = CallProvider.VAPI;

  isConfigured(): boolean {
    return (
      env.VAPI_API_KEY !== undefined &&
      env.VAPI_ASSISTANT_ID !== undefined &&
      env.VAPI_PHONE_NUMBER_ID !== undefined
    );
  }

  async placeCall(input: PlaceCallInput): Promise<PlaceCallResult> {
    const apiKey = env.VAPI_API_KEY;
    // The tenant's own assistant and number win over the deployment defaults,
    // so one consultancy's buyer never sees another's caller ID.
    const assistantId = input.tenant?.assistantId ?? env.VAPI_ASSISTANT_ID;
    const phoneNumberId =
      input.tenant?.phoneNumberId ?? env.VAPI_PHONE_NUMBER_ID;

    if (
      apiKey === undefined ||
      assistantId === undefined ||
      phoneNumberId === undefined
    ) {
      throw new ProviderNotConfiguredError("Vapi");
    }

    const response = await fetch(VAPI_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assistantId,
        phoneNumberId,
        customer: { number: input.toNumber },
        // Available to the assistant's prompt as {{variableName}}, which is
        // how it greets the buyer by name and knows their budget.
        assistantOverrides: {
          variableValues: input.context ?? {},
          ...(input.tenant?.firstMessage === undefined
            ? {}
            : { firstMessage: input.tenant.firstMessage }),
          // Voice and transcriber are overridden per call rather than per
          // assistant, so every tenant keeps running the one maintained script
          // while still sounding like themselves.
          ...(input.tenant?.voiceId === undefined
            ? {}
            : {
                voice: {
                  // Never assume the vendor: an ElevenLabs id sent as Azure
                  // does not fall back, it fails the call outright.
                  provider: input.tenant.voiceProvider ?? "azure",
                  voiceId: input.tenant.voiceId,
                },
              }),
          ...(input.tenant?.languages === undefined ||
          input.tenant.languages.length === 0
            ? {}
            : {
                transcriber: {
                  provider: "soniox",
                  languages: [...input.tenant.languages],
                },
              }),
        },
        // Comes back on the end-of-call report; this is what attributes it.
        metadata: {
          ...(input.leadId === undefined ? {} : { leadId: input.leadId }),
          ...(input.agentId === undefined ? {} : { agentId: input.agentId }),
          ...(input.context ?? {}),
        },
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      log.error(
        { status: response.status, detail: detail.slice(0, 500) },
        "vapi rejected the call request",
      );
      throw new Error(
        `Vapi could not place the call (${String(response.status)}).`,
      );
    }

    const body: unknown = await response.json();
    const id =
      typeof body === "object" &&
      body !== null &&
      "id" in body &&
      typeof body.id === "string"
        ? body.id
        : null;

    if (id === null) {
      throw new Error("Vapi accepted the call but returned no call id.");
    }

    const status =
      typeof body === "object" && body !== null && "status" in body
        ? String(body.status)
        : "queued";

    log.info({ providerCallId: id, status }, "vapi call queued");

    return { providerCallId: id, connected: status === "in-progress" };
  }

  /**
   * Verifies a webhook came from Vapi.
   *
   * Accepts both header styles Vapi supports: the current
   * `Authorization: Bearer <token>` credential, and the legacy `x-vapi-secret`,
   * which is what most existing dashboards are still configured with.
   *
   * Returns false when no secret is configured. Accepting unverified
   * deliveries would let anyone write call records into the database.
   */
  verifyWebhook(_rawBody: string, headers: Headers): boolean {
    const secret = env.VAPI_WEBHOOK_SECRET;

    if (secret === undefined) {
      log.warn("rejecting vapi webhook: VAPI_WEBHOOK_SECRET is not set");
      return false;
    }

    const presented =
      headers.get("x-vapi-secret") ??
      headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
      null;

    if (presented === null) {
      return false;
    }

    return safeEqual(presented, secret);
  }

  parseWebhook(payload: unknown): CallReport | null {
    const parsed = parseVapiMessage(payload);
    return parsed.kind === "report" ? (parsed.report ?? null) : null;
  }
}

/** Constant-time comparison, so a wrong secret cannot be found byte by byte. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");

  // Unequal lengths mean unequal secrets; comparing them would throw.
  if (left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}
