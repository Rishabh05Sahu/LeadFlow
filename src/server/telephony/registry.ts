import { env } from "@/config/env";
import type { TelephonyProvider } from "@/server/telephony/provider";
import { VapiProvider } from "@/server/telephony/vapi/vapi-provider";

/**
 * The configured telephony provider, or null when there is none.
 *
 * Null is a supported state, not a broken one. A consultancy that dials from
 * handsets and logs afterwards is using the product as intended — the call
 * record is as real as one a platform produced. A provider only adds the
 * ability to dial from the app and to receive transcripts automatically.
 *
 * Resolution is deployment-level. Per-organization credentials — so each
 * consultancy brings its own Vapi assistant and number — are the next step for
 * a multi-tenant rollout, and this is the single place that would change.
 */
let cached: TelephonyProvider | null | undefined;

export function getTelephonyProvider(): TelephonyProvider | null {
  if (cached !== undefined) {
    return cached;
  }

  const vapi = new VapiProvider();
  cached = vapi.isConfigured() ? vapi : null;

  return cached;
}

/** Whether calls can be placed from inside the app. */
export function canDialFromApp(): boolean {
  return getTelephonyProvider() !== null;
}

/** Whether webhook deliveries can be verified, which gates the endpoint. */
export function isWebhookConfigured(): boolean {
  return env.VAPI_WEBHOOK_SECRET !== undefined;
}
