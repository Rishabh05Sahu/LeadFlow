import { z } from "zod";

import { createLogger } from "@/lib/logger";

import {
  bookSiteVisit,
  saveLeadDetails,
  searchProperties,
  type ToolContext,
} from "@/features/call/server/ai-tools.service";

const log = createLogger("vapi-tools");

/**
 * Vapi tool-call handling.
 *
 * The provider's contract is strict and worth stating: respond with a
 * `results` array, echo each `toolCallId` exactly, keep every result a
 * single-line string, and always answer HTTP 200 — a non-200 is discarded
 * entirely, so an error returned as a 500 leaves the assistant waiting in
 * silence with a buyer on the line.
 */

/** Tool names, as declared on the assistant in the Vapi dashboard. */
export const TOOL_NAMES = {
  searchProperties: "search_properties",
  saveLeadDetails: "save_lead_details",
  bookSiteVisit: "book_site_visit",
} as const;

const toolCallSchema = z.object({
  id: z.string(),
  function: z.object({
    name: z.string(),
    // Vapi sends arguments as a JSON *string*, not an object.
    arguments: z.union([z.string(), z.record(z.string(), z.unknown())]),
  }),
});

const toolCallsMessageSchema = z.object({
  toolCalls: z.array(toolCallSchema).min(1),
});

export interface ToolResult {
  toolCallId: string;
  result: string;
}

/** Parses the arguments bag, which arrives as a string or already decoded. */
function readArguments(
  raw: string | Record<string, unknown>,
): Record<string, unknown> {
  if (typeof raw !== "string") {
    return raw;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function num(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  // Models frequently return numbers as strings.
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function bool(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }
  return undefined;
}

/** Collapses a result to one line, as the provider's parser requires. */
function oneLine(text: string): string {
  return text.replace(/\s*\n+\s*/g, " ").trim();
}

/**
 * Runs every tool the assistant asked for and returns their results.
 *
 * A tool that throws yields a spoken-safe message rather than propagating:
 * the assistant reads this out, so an unhandled failure would become dead air
 * in the middle of a sales call.
 */
export async function handleToolCalls(
  message: unknown,
  context: ToolContext,
): Promise<ToolResult[]> {
  const parsed = toolCallsMessageSchema.safeParse(message);

  if (!parsed.success) {
    return [];
  }

  return Promise.all(
    parsed.data.toolCalls.map(async (call) => {
      const args = readArguments(call.function.arguments);

      try {
        const result = await runTool(call.function.name, args, context);
        return { toolCallId: call.id, result: oneLine(result) };
      } catch (error) {
        log.error(
          { err: error, tool: call.function.name, leadId: context.leadId },
          "tool call failed",
        );

        return {
          toolCallId: call.id,
          result:
            "That did not work just now. Tell the caller a colleague will follow up shortly.",
        };
      }
    }),
  );
}

async function runTool(
  name: string,
  args: Record<string, unknown>,
  context: ToolContext,
): Promise<string> {
  switch (name) {
    case TOOL_NAMES.searchProperties:
      return searchProperties(context, {
        ...(num(args.budgetMax) === undefined
          ? {}
          : { budgetMax: num(args.budgetMax) as number }),
        ...(str(args.location) === undefined
          ? {}
          : { location: str(args.location) as string }),
        ...(str(args.configuration) === undefined
          ? {}
          : { configuration: str(args.configuration) as string }),
      });

    case TOOL_NAMES.saveLeadDetails:
      return saveLeadDetails(context, {
        ...(num(args.budgetMin) === undefined
          ? {}
          : { budgetMin: num(args.budgetMin) as number }),
        ...(num(args.budgetMax) === undefined
          ? {}
          : { budgetMax: num(args.budgetMax) as number }),
        ...(str(args.preferredLocation) === undefined
          ? {}
          : { preferredLocation: str(args.preferredLocation) as string }),
        ...(str(args.configuration) === undefined
          ? {}
          : { configuration: str(args.configuration) as string }),
        ...(str(args.timeline) === undefined
          ? {}
          : { timeline: str(args.timeline) as string }),
        ...(bool(args.loanRequired) === undefined
          ? {}
          : { loanRequired: bool(args.loanRequired) as boolean }),
      });

    case TOOL_NAMES.bookSiteVisit:
      return bookSiteVisit(context, {
        ...(str(args.startAt) === undefined
          ? {}
          : { startAt: str(args.startAt) as string }),
        ...(str(args.propertyTitle) === undefined
          ? {}
          : { propertyTitle: str(args.propertyTitle) as string }),
      });

    default:
      log.warn({ tool: name }, "assistant called an unknown tool");
      return "That is not something I can do on this call.";
  }
}
