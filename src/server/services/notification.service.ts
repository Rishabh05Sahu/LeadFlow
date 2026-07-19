import type { NotificationType } from "@prisma/client";

import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

const log = createLogger("notification");

export interface NotifyInput {
  organizationId: string;
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  /** In-app path the notification links to. */
  actionUrl?: string | null;
}

/**
 * Creates an in-app notification.
 *
 * Like auditing, this is observational: failing to notify must never roll back
 * or fail the operation that succeeded. A lead assignment that worked should
 * not report an error because the bell icon could not be updated.
 *
 * Call after the operation it describes has committed.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    await prisma.notification.create({
      data: {
        organizationId: input.organizationId,
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        actionUrl: input.actionUrl ?? null,
      },
    });
  } catch (error) {
    log.error(
      { err: error, type: input.type },
      "failed to create notification",
    );
  }
}

/**
 * Notifies several people at once, skipping `exceptUserId`.
 *
 * Used when an action concerns a group: nobody needs telling about something
 * they just did themselves.
 */
export async function notifyMany(
  userIds: readonly string[],
  input: Omit<NotifyInput, "userId">,
  exceptUserId?: string,
): Promise<void> {
  const recipients = userIds.filter((id) => id !== exceptUserId);

  if (recipients.length === 0) {
    return;
  }

  try {
    await prisma.notification.createMany({
      data: recipients.map((userId) => ({
        organizationId: input.organizationId,
        userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        actionUrl: input.actionUrl ?? null,
      })),
    });
  } catch (error) {
    log.error(
      { err: error, type: input.type },
      "failed to create notifications",
    );
  }
}

export interface NotificationSummary {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  actionUrl: string | null;
  readAt: Date | null;
  createdAt: Date;
}

/** How many notifications the bell shows before "see all". */
const RECENT_LIMIT = 15;

/** Recent notifications for the caller, newest first, with the unread count. */
export async function getNotifications(context: OrgContext): Promise<{
  notifications: NotificationSummary[];
  unreadCount: number;
}> {
  const [notifications, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      // Keyed on the user, not the organization: notifications are personal.
      where: { userId: context.userId },
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        actionUrl: true,
        readAt: true,
        createdAt: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: RECENT_LIMIT,
    }),
    prisma.notification.count({
      where: { userId: context.userId, readAt: null },
    }),
  ]);

  return { notifications, unreadCount };
}

/**
 * Marks notifications read.
 *
 * Scoped to the caller's own rows, so passing another user's id changes
 * nothing rather than marking their notifications read.
 */
export async function markRead(
  context: OrgContext,
  notificationId?: string,
): Promise<void> {
  await prisma.notification.updateMany({
    where: {
      userId: context.userId,
      readAt: null,
      ...(notificationId === undefined ? {} : { id: notificationId }),
    },
    data: { readAt: new Date() },
  });
}
