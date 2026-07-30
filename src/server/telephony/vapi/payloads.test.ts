import { CallDirection, CallOutcome } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  outcomeFromEndedReason,
  parseVapiMessage,
} from "@/server/telephony/vapi/payloads";

/**
 * A representative end-of-call report, shaped as Vapi documents it.
 *
 * The nesting matters as much as the values: `artifact` and `analysis` are
 * separate objects, and getting either path wrong silently discards the
 * transcript or the summary.
 */
function report(overrides: Record<string, unknown> = {}) {
  return {
    message: {
      type: "end-of-call-report",
      endedReason: "customer-ended-call",
      startedAt: "2026-07-19T10:00:00.000Z",
      endedAt: "2026-07-19T10:04:30.000Z",
      durationSeconds: 270,
      cost: 0.42,
      call: {
        id: "call_abc123",
        type: "outboundPhoneCall",
        customer: { number: "+919876543210" },
        metadata: {
          organizationId: "org-1",
          leadId: "lead-1",
          agentId: "agent-1",
        },
      },
      artifact: {
        transcript: "AI: Hello… Buyer: I'm looking for a 3BHK in Whitefield.",
        recordingUrl: "https://storage.vapi.ai/call_abc123.wav",
        stereoRecordingUrl: "https://storage.vapi.ai/call_abc123-stereo.wav",
      },
      analysis: {
        summary: "Buyer wants a 3BHK in Whitefield, budget around 1.2 crore.",
        structuredData: { budget: 12000000, locality: "Whitefield" },
      },
      ...overrides,
    },
  };
}

describe("parseVapiMessage — end of call report", () => {
  it("extracts the fields the product stores", () => {
    const parsed = parseVapiMessage(report());

    expect(parsed.kind).toBe("report");
    expect(parsed.report?.providerCallId).toBe("call_abc123");
    expect(parsed.report?.transcript).toContain("3BHK in Whitefield");
    expect(parsed.report?.summary).toContain("1.2 crore");
    expect(parsed.report?.recordingUrl).toBe(
      "https://storage.vapi.ai/call_abc123.wav",
    );
    expect(parsed.report?.durationSeconds).toBe(270);
    expect(parsed.report?.toNumber).toBe("+919876543210");
    expect(parsed.report?.endedReason).toBe("customer-ended-call");
  });

  it("carries the tenant, lead and agent through from metadata", () => {
    // This is what attributes a report. Losing it would orphan the call.
    const parsed = parseVapiMessage(report());

    expect(parsed.organizationId).toBe("org-1");
    expect(parsed.leadId).toBe("lead-1");
    expect(parsed.agentId).toBe("agent-1");
  });

  it("keeps the assistant's structured extraction", () => {
    const parsed = parseVapiMessage(report());

    expect(parsed.report?.extractedData).toEqual({
      budget: 12000000,
      locality: "Whitefield",
    });
  });

  it("stores cost in the provider's own currency, not converted", () => {
    // Baking an exchange rate into stored data makes it quietly wrong forever.
    const parsed = parseVapiMessage(report());

    expect(parsed.report?.costMinorUnits).toBe(42);
    expect(parsed.report?.costCurrency).toBe("USD");
  });

  it("reads the direction from the call type", () => {
    expect(parseVapiMessage(report()).report?.direction).toBe(
      CallDirection.OUTBOUND,
    );

    const inbound = parseVapiMessage(
      report({
        call: {
          id: "call_in",
          type: "inboundPhoneCall",
          customer: { number: "+919000000000" },
        },
      }),
    );

    expect(inbound.report?.direction).toBe(CallDirection.INBOUND);
  });

  it("parses timestamps into dates", () => {
    const parsed = parseVapiMessage(report());

    expect(parsed.report?.startedAt.toISOString()).toBe(
      "2026-07-19T10:00:00.000Z",
    );
    expect(parsed.report?.endedAt?.toISOString()).toBe(
      "2026-07-19T10:04:30.000Z",
    );
  });

  it("falls back to the mono recording being absent", () => {
    const parsed = parseVapiMessage(
      report({
        artifact: {
          stereoRecordingUrl: "https://storage.vapi.ai/only-stereo.wav",
        },
      }),
    );

    expect(parsed.report?.recordingUrl).toBe(
      "https://storage.vapi.ai/only-stereo.wav",
    );
  });

  it("survives a report with no artifact or analysis", () => {
    // A short or failed call carries neither. Dropping the whole report over
    // a missing recording would lose the fact that the call happened at all.
    const parsed = parseVapiMessage(
      report({ artifact: undefined, analysis: undefined }),
    );

    expect(parsed.kind).toBe("report");
    expect(parsed.report?.transcript).toBeNull();
    expect(parsed.report?.summary).toBeNull();
    expect(parsed.report?.recordingUrl).toBeNull();
  });

  it("treats a report with no metadata as unattributable", () => {
    const parsed = parseVapiMessage(
      report({
        call: { id: "call_x", type: "inboundPhoneCall" },
      }),
    );

    // The route drops these rather than guessing a tenant.
    expect(parsed.kind).toBe("report");
    expect(parsed.organizationId).toBeUndefined();
  });
});

describe("parseVapiMessage — other message types", () => {
  it("recognises a status update", () => {
    const parsed = parseVapiMessage({
      message: {
        type: "status-update",
        status: "ringing",
        call: { id: "call_abc123", metadata: { organizationId: "org-1" } },
      },
    });

    expect(parsed.kind).toBe("status");
    expect(parsed.status).toBe("ringing");
    expect(parsed.providerCallId).toBe("call_abc123");
  });

  it("carries the failure detail from a call that never connected", () => {
    // The only message a refused number ever produces. Losing the reason here
    // means the call can never be settled and its campaign slot never freed.
    const parsed = parseVapiMessage({
      message: {
        type: "status-update",
        status: "ended",
        endedReason: "call.start.error-get-transport",
        endedMessage:
          "Couldn't Create Twilio Call. Twilio Error: The number +918982597809 is unverified.",
        call: {
          id: "call_failed",
          metadata: {
            organizationId: "org-1",
            leadId: "lead-1",
            campaignEntryId: "entry-1",
          },
        },
      },
    });

    expect(parsed.kind).toBe("status");
    expect(parsed.endedReason).toBe("call.start.error-get-transport");
    expect(parsed.endedMessage).toContain("unverified");
    expect(parsed.organizationId).toBe("org-1");
    expect(parsed.leadId).toBe("lead-1");
    // Without this the campaign waits on the stale-entry sweeper instead.
    expect(parsed.campaignEntryId).toBe("entry-1");
  });

  it("leaves the failure fields unset on an ordinary status update", () => {
    const parsed = parseVapiMessage({
      message: {
        type: "status-update",
        status: "in-progress",
        call: { id: "call_live", metadata: {} },
      },
    });

    expect(parsed.endedReason).toBeUndefined();
    expect(parsed.campaignEntryId).toBeUndefined();
  });

  it("ignores the message types the product does not act on", () => {
    // Vapi sends all of these to the same endpoint; treating an unknown type
    // as an error would turn normal traffic into a retry storm.
    for (const type of [
      "transcript",
      "speech-update",
      "conversation-update",
      "hang",
      "user-interrupted",
    ]) {
      expect(parseVapiMessage({ message: { type } }).kind).toBe("ignored");
    }
  });

  it("recognises a tool call and carries its context", () => {
    // The assistant asking to *do* something — book a visit, search stock.
    const parsed = parseVapiMessage({
      message: {
        type: "tool-calls",
        toolCalls: [
          {
            id: "call_1",
            function: { name: "book_site_visit", arguments: "{}" },
          },
        ],
        call: {
          id: "c1",
          metadata: { organizationId: "org-1", leadId: "lead-1" },
        },
      },
    });

    expect(parsed.kind).toBe("tool-calls");
    expect(parsed.organizationId).toBe("org-1");
    expect(parsed.leadId).toBe("lead-1");
    expect(parsed.raw).toBeDefined();
  });

  it("reads the phone number id, which is how an inbound call is attributed", () => {
    const parsed = parseVapiMessage({
      message: {
        type: "end-of-call-report",
        durationSeconds: 30,
        phoneNumber: { id: "pn_abc" },
        call: {
          id: "c2",
          type: "inboundPhoneCall",
          customer: { number: "+919000000000" },
        },
      },
    });

    expect(parsed.phoneNumberId).toBe("pn_abc");
    expect(parsed.callerNumber).toBe("+919000000000");
    // No metadata on an inbound call, so the tenant must come from the number.
    expect(parsed.organizationId).toBeUndefined();
  });

  it("ignores malformed payloads instead of throwing", () => {
    for (const payload of [null, {}, { message: null }, "nonsense", 42]) {
      expect(() => parseVapiMessage(payload)).not.toThrow();
      expect(parseVapiMessage(payload).kind).toBe("ignored");
    }
  });

  it("ignores a report whose call id is missing", () => {
    expect(
      parseVapiMessage({
        message: { type: "end-of-call-report", call: {} },
      }).kind,
    ).toBe("ignored");
  });
});

describe("outcomeFromEndedReason", () => {
  it("recognises an unanswered call", () => {
    expect(outcomeFromEndedReason("customer-did-not-answer", 0)).toBe(
      CallOutcome.NO_ANSWER,
    );
  });

  it("recognises a busy line", () => {
    expect(outcomeFromEndedReason("customer-busy", 0)).toBe(CallOutcome.BUSY);
  });

  it("recognises voicemail", () => {
    expect(outcomeFromEndedReason("voicemail", 12)).toBe(CallOutcome.VOICEMAIL);
  });

  it("treats a call of real length as connected", () => {
    expect(outcomeFromEndedReason("customer-ended-call", 270)).toBe(
      CallOutcome.CONNECTED,
    );
    expect(outcomeFromEndedReason("assistant-ended-call", 45)).toBe(
      CallOutcome.CONNECTED,
    );
  });

  it("treats a call that barely lasted as unanswered", () => {
    // Two seconds is a failed connection, not a conversation.
    expect(outcomeFromEndedReason("customer-ended-call", 2)).toBe(
      CallOutcome.NO_ANSWER,
    );
  });

  it("never infers disinterest from how the line closed", () => {
    // Whether a buyer was interested is a judgement about the conversation,
    // not about the hang-up reason. It stays for the AI or a human to decide.
    const inferred = [
      outcomeFromEndedReason("customer-ended-call", 300),
      outcomeFromEndedReason("assistant-ended-call", 300),
      outcomeFromEndedReason("silence-timed-out", 300),
    ];

    expect(inferred).not.toContain(CallOutcome.NOT_INTERESTED);
  });

  it("returns null when the provider gave no reason", () => {
    expect(outcomeFromEndedReason(null, 100)).toBeNull();
  });

  it("is case insensitive", () => {
    expect(outcomeFromEndedReason("Customer-Busy", 0)).toBe(CallOutcome.BUSY);
  });
});
