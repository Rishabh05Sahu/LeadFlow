"use server";

import { revalidatePath } from "next/cache";

import { requireOrgContext } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";
import { markRead } from "@/server/services/notification.service";
import { z } from "zod";

const markReadSchema = z.object({
  /** Omitted marks everything read. */
  notificationId: z.string().uuid().optional(),
});

/**
 * Marks the caller's notifications read.
 *
 * No permission check beyond being signed in: notifications are personal, and
 * the service scopes every write to the caller's own rows, so there is nothing
 * another user's id could reach.
 */
export async function markNotificationsReadAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("notification.markRead", async () => {
    const context = await requireOrgContext();
    const { notificationId } = markReadSchema.parse(input);

    await markRead(context, notificationId);

    // The bell renders in the authenticated layout, not on one page, so the
    // layout is what has to be revalidated — revalidating a single page path
    // leaves the unread badge stale.
    revalidatePath("/", "layout");
    return null;
  });
}
