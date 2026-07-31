import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";

import { CALL_OUTCOME_LABELS } from "@/features/call/constants";
import { summariseGap } from "@/features/call/call-memory-policy";

const log = createLogger("call-memory");

/**
 * What the assistant is told about the last time it rang this buyer.
 *
 * Without it every call starts cold: the same greeting, the same questions,
 * to somebody who answered them a week ago. A buyer who has to repeat their
 * budget to the same company twice concludes nobody wrote it down — which,
 * from their side, is exactly what happened.
 *
 * One line, because it is read into a prompt that must stay short, and because
 * the details themselves already reach the assistant as separate variables.
 *
 * Returns an empty string when there is nothing worth mentioning, so the
 * prompt renders as though the field were not there at all.
 */
export async function lastCallMemory(leadId: string): Promise<string> {
  try {
    const previous = await prisma.call.findFirst({
      where: {
        leadId,
        deletedAt: null,
        // A call that never connected tells the buyer nothing they would
        // recognise, so referring to it would be baffling.
        durationSeconds: { gt: 15 },
      },
      select: { summary: true, outcome: true, startedAt: true },
      orderBy: { startedAt: "desc" },
    });

    if (previous === null) {
      return "";
    }

    const gap = summariseGap(previous.startedAt, new Date());
    const outcome =
      previous.outcome === null
        ? null
        : CALL_OUTCOME_LABELS[previous.outcome].toLowerCase();

    const parts = [
      `You already spoke to them ${gap}`,
      outcome === null ? null : `(${outcome})`,
      previous.summary === null ? null : `— ${trim(previous.summary)}`,
    ].filter((part) => part !== null);

    return `${parts.join(" ")}.`;
  } catch (error) {
    // A call must still be placed if the memory lookup fails; starting cold is
    // far better than not ringing at all.
    log.error({ err: error, leadId }, "could not build call memory");
    return "";
  }
}

/** Keeps the summary to something that can be spoken from, not read aloud. */
function trim(summary: string): string {
  const clean = summary.replace(/\s+/g, " ").trim();

  return clean.length <= 400 ? clean : `${clean.slice(0, 400)}…`;
}
