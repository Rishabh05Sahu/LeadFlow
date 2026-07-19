"use server";

import { z } from "zod";

import { requireOrgContext } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  globalSearch,
  type SearchResults,
} from "@/features/lead/server/pipeline.service";

const searchSchema = z.object({
  query: z.string().trim().max(100),
});

/**
 * Global search.
 *
 * No permission gate of its own: each entity is queried under its own scope
 * inside the service, so results can only ever contain what the caller could
 * already reach by navigating.
 */
export async function globalSearchAction(
  input: unknown,
): Promise<ActionResult<SearchResults>> {
  return withErrorHandling("search.global", async () => {
    const context = await requireOrgContext();
    const { query } = searchSchema.parse(input);

    return globalSearch(context, query);
  });
}
