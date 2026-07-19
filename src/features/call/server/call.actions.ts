"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  logCallRefined,
  placeCallSchema,
} from "@/features/call/schemas/call.schema";
import {
  logCall,
  placeAiCall,
  type LogCallResult,
} from "@/features/call/server/call.service";

/**
 * Records a call and its outcome. Requires `call:log`.
 *
 * The outcome drives a follow-up, so this is the action that keeps a lead from
 * going quiet — see `logCall`.
 */
export async function logCallAction(
  input: unknown,
): Promise<ActionResult<LogCallResult>> {
  return withErrorHandling("call.log", async () => {
    const context = await requirePermission("call:log");
    const data = logCallRefined.parse(input);

    const result = await logCall(context, data);

    revalidatePath("/calls");
    revalidatePath("/tasks");
    revalidatePath(`/leads/${data.leadId}`);
    revalidatePath("/dashboard");

    return result;
  });
}

/**
 * Places an AI call to a lead. Requires `call:place`.
 *
 * Returns immediately once the provider accepts. The conversation, transcript
 * and outcome arrive later over the webhook — a call takes minutes, and
 * holding a request open for it would be absurd.
 */
export async function placeAiCallAction(
  input: unknown,
): Promise<ActionResult<{ providerCallId: string }>> {
  return withErrorHandling("call.place", async () => {
    const context = await requirePermission("call:place");
    const { leadId } = placeCallSchema.parse(input);

    return placeAiCall(context, leadId);
  });
}
