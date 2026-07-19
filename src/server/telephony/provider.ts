import type { CallDirection, CallOutcome, CallProvider } from "@prisma/client";

/**
 * Telephony provider contract.
 *
 * Modelled on how AI voice platforms actually behave — an assistant takes the
 * call, and the outcome arrives later over a webhook carrying a transcript,
 * recording and summary. That shape also fits plain telephony (where the AI
 * fields simply stay empty), so adopting it does not tie the domain to any one
 * vendor.
 *
 * Nothing above this interface knows which provider is configured. Swapping
 * Vapi for Exotel is a config change and one new implementation.
 */

export interface PlaceCallInput {
  /** E.164 where possible, but stored as the consultancy recorded it. */
  toNumber: string;
  /** Lead the call concerns, so the webhook can be matched back to it. */
  leadId?: string;
  /** Agent placing it. Absent when an AI assistant handles the call alone. */
  agentId?: string;
  /** Free-form context handed to an AI assistant — buyer name, budget, notes. */
  context?: Record<string, unknown>;
}

export interface PlaceCallResult {
  /** The provider's identifier, stored so webhooks can find the record. */
  providerCallId: string;
  /** False when the provider accepted the request but has not dialled yet. */
  connected: boolean;
}

/**
 * The normalised shape of a finished call.
 *
 * Every provider reports completion differently; each implementation is
 * responsible for translating its own payload into this, so the service layer
 * never branches on vendor.
 */
export interface CallReport {
  providerCallId: string;
  direction: CallDirection;
  fromNumber: string | null;
  toNumber: string | null;
  durationSeconds: number;
  recordingUrl: string | null;
  transcript: string | null;
  summary: string | null;
  /** Provider's hang-up reason, e.g. "customer-ended-call". */
  endedReason: string | null;
  /** Structured fields an assistant extracted, following the org's prompt. */
  extractedData: Record<string, unknown> | null;
  /** Provider's cost in minor units, with its currency. */
  costMinorUnits: number | null;
  costCurrency: string | null;
  startedAt: Date;
  endedAt: Date | null;
  /** Present when the provider or an AI judged the result. */
  outcome: CallOutcome | null;
}

export interface TelephonyProvider {
  readonly id: CallProvider;

  /** Whether the provider is configured well enough to place a call. */
  isConfigured(): boolean;

  /**
   * Starts an outbound call.
   *
   * @throws when the provider is not configured, so a missing credential
   *   surfaces as an error rather than a call that silently never happens.
   */
  placeCall(input: PlaceCallInput): Promise<PlaceCallResult>;

  /**
   * Verifies a webhook actually came from the provider.
   *
   * Returns false rather than throwing, so an unverified delivery is dropped
   * quietly instead of turning into an error page for an attacker to probe.
   */
  verifyWebhook(rawBody: string, headers: Headers): boolean;

  /**
   * Translates a webhook payload into a {@link CallReport}.
   *
   * Returns null for payloads that are not call completions — providers send
   * status pings and tool callbacks over the same endpoint.
   */
  parseWebhook(payload: unknown): CallReport | null;
}

/**
 * Raised when an operation needs a provider that has not been configured.
 *
 * Distinct from a generic failure so the UI can say "connect a provider"
 * rather than "something went wrong".
 */
export class ProviderNotConfiguredError extends Error {
  constructor(provider: string) {
    super(
      `${provider} is not configured. Add its credentials in Settings to place calls from the app.`,
    );
    this.name = "ProviderNotConfiguredError";
  }
}
