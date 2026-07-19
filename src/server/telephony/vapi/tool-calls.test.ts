import { describe, expect, it, vi, beforeEach } from "vitest";

import {
  handleToolCalls,
  TOOL_NAMES,
} from "@/server/telephony/vapi/tool-calls";

// The tools themselves hit the database; this suite is about the dispatcher —
// argument decoding, the response envelope, and never letting a failure become
// silence on a live call.
vi.mock("@/features/call/server/ai-tools.service", () => ({
  searchProperties: vi.fn(),
  saveLeadDetails: vi.fn(),
  bookSiteVisit: vi.fn(),
}));

const tools = await import("@/features/call/server/ai-tools.service");

const CONTEXT = { organizationId: "org-1", leadId: "lead-1" };

function message(name: string, args: unknown, id = "call_1") {
  return { toolCalls: [{ id, function: { name, arguments: args } }] };
}

beforeEach(() => {
  vi.mocked(tools.searchProperties).mockResolvedValue("A flat");
  vi.mocked(tools.saveLeadDetails).mockResolvedValue("Saved.");
  vi.mocked(tools.bookSiteVisit).mockResolvedValue("Booked.");
});

describe("response envelope", () => {
  it("echoes the toolCallId exactly", async () => {
    // The provider matches the response to the request by this id; getting it
    // wrong loses the result entirely.
    const results = await handleToolCalls(
      message(TOOL_NAMES.searchProperties, "{}", "call_xyz789"),
      CONTEXT,
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.toolCallId).toBe("call_xyz789");
  });

  it("answers every call in a batch", async () => {
    const results = await handleToolCalls(
      {
        toolCalls: [
          {
            id: "a",
            function: { name: TOOL_NAMES.searchProperties, arguments: "{}" },
          },
          {
            id: "b",
            function: { name: TOOL_NAMES.saveLeadDetails, arguments: "{}" },
          },
        ],
      },
      CONTEXT,
    );

    expect(results.map((r) => r.toolCallId)).toEqual(["a", "b"]);
  });

  it("collapses results to a single line", async () => {
    // Line breaks break the provider's parser.
    vi.mocked(tools.searchProperties).mockResolvedValue(
      "Line one\nLine two\n  Line three",
    );

    const results = await handleToolCalls(
      message(TOOL_NAMES.searchProperties, "{}"),
      CONTEXT,
    );

    expect(results[0]?.result).toBe("Line one Line two Line three");
    expect(results[0]?.result).not.toContain("\n");
  });

  it("returns a spoken-safe message when a tool throws", async () => {
    // This result is read aloud. An unhandled failure would be dead air with a
    // buyer on the line.
    vi.mocked(tools.bookSiteVisit).mockRejectedValue(new Error("db down"));

    const results = await handleToolCalls(
      message(TOOL_NAMES.bookSiteVisit, "{}"),
      CONTEXT,
    );

    expect(results).toHaveLength(1);
    expect(results[0]?.result).toMatch(/colleague will follow up/i);
  });

  it("answers an unknown tool rather than failing", async () => {
    const results = await handleToolCalls(
      message("summon_helicopter", "{}"),
      CONTEXT,
    );

    expect(results[0]?.result).toMatch(/not something I can do/i);
  });
});

describe("argument decoding", () => {
  it("parses arguments delivered as a JSON string", async () => {
    // Vapi sends `arguments` as a string, not an object.
    await handleToolCalls(
      message(
        TOOL_NAMES.searchProperties,
        '{"budgetMax":12000000,"location":"Whitefield"}',
      ),
      CONTEXT,
    );

    expect(tools.searchProperties).toHaveBeenCalledWith(CONTEXT, {
      budgetMax: 12000000,
      location: "Whitefield",
    });
  });

  it("accepts arguments already decoded to an object", async () => {
    await handleToolCalls(
      message(TOOL_NAMES.searchProperties, { location: "Indiranagar" }),
      CONTEXT,
    );

    expect(tools.searchProperties).toHaveBeenCalledWith(CONTEXT, {
      location: "Indiranagar",
    });
  });

  it("coerces numbers a model returned as strings", async () => {
    // Language models do this constantly.
    await handleToolCalls(
      message(TOOL_NAMES.saveLeadDetails, '{"budgetMax":"9500000"}'),
      CONTEXT,
    );

    expect(tools.saveLeadDetails).toHaveBeenCalledWith(CONTEXT, {
      budgetMax: 9500000,
    });
  });

  it("coerces booleans a model returned as strings", async () => {
    await handleToolCalls(
      message(TOOL_NAMES.saveLeadDetails, '{"loanRequired":"true"}'),
      CONTEXT,
    );

    expect(tools.saveLeadDetails).toHaveBeenCalledWith(CONTEXT, {
      loanRequired: true,
    });
  });

  it("omits blank and unparseable values rather than writing them", async () => {
    // An empty string must never overwrite a known budget or locality.
    await handleToolCalls(
      message(
        TOOL_NAMES.saveLeadDetails,
        '{"preferredLocation":"   ","budgetMin":"abc"}',
      ),
      CONTEXT,
    );

    expect(tools.saveLeadDetails).toHaveBeenCalledWith(CONTEXT, {});
  });

  it("survives malformed JSON in the arguments", async () => {
    await handleToolCalls(
      message(TOOL_NAMES.searchProperties, "{not valid json"),
      CONTEXT,
    );

    expect(tools.searchProperties).toHaveBeenCalledWith(CONTEXT, {});
  });

  it("returns nothing for a message with no tool calls", async () => {
    expect(await handleToolCalls({ toolCalls: [] }, CONTEXT)).toEqual([]);
    expect(await handleToolCalls({}, CONTEXT)).toEqual([]);
    expect(await handleToolCalls(null, CONTEXT)).toEqual([]);
  });
});
