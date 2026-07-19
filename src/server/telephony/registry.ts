import type { TelephonyProvider } from "@/server/telephony/provider";

/**
 * Resolves the configured telephony provider, or null when there is none.
 *
 * Null is a supported state, not a broken one. A consultancy that dials from
 * handsets and logs afterwards is using the product exactly as intended — the
 * call record is just as real as one a platform produced. Everything in the
 * call domain works without a provider; a provider only adds the ability to
 * dial from the app and to receive transcripts automatically.
 *
 * No implementation is registered yet. Vapi is the intended first one, and it
 * will be written against the live API rather than guessed at, because an
 * integration that has never made a real call is not evidence of anything.
 */
export function getTelephonyProvider(): TelephonyProvider | null {
  return null;
}

/** Whether calls can be placed from inside the app. */
export function canDialFromApp(): boolean {
  return getTelephonyProvider() !== null;
}
