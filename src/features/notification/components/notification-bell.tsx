"use client";

import { formatDistanceToNow } from "date-fns";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import { markNotificationsReadAction } from "@/features/notification/server/notification.actions";
import type { NotificationSummary } from "@/server/services/notification.service";

interface NotificationBellProps {
  notifications: readonly NotificationSummary[];
  unreadCount: number;
}

/** The unread badge caps its label so a long backlog cannot break the layout. */
function badgeLabel(count: number): string {
  return count > 9 ? "9+" : String(count);
}

export function NotificationBell({
  notifications,
  unreadCount,
}: NotificationBellProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function markAll(): void {
    startTransition(async () => {
      await markNotificationsReadAction({});
      router.refresh();
    });
  }

  function open(notification: NotificationSummary): void {
    startTransition(async () => {
      if (notification.readAt === null) {
        await markNotificationsReadAction({ notificationId: notification.id });
      }

      if (notification.actionUrl !== null) {
        router.push(notification.actionUrl);
      }

      router.refresh();
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={
            unreadCount === 0
              ? "Notifications"
              : `Notifications, ${unreadCount} unread`
          }
        >
          <Bell className="size-4" aria-hidden />
          {unreadCount > 0 && (
            <span
              aria-hidden
              className="bg-primary text-primary-foreground absolute -top-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full text-[10px] font-medium tabular-nums"
            >
              {badgeLabel(unreadCount)}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between">
          <span>Notifications</span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAll}
              disabled={isPending}
              className="text-muted-foreground hover:text-foreground text-xs font-normal"
            >
              Mark all read
            </button>
          )}
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        {notifications.length === 0 ? (
          <p className="text-muted-foreground px-2 py-6 text-center text-sm">
            Nothing yet.
          </p>
        ) : (
          <ul className="max-h-96 overflow-y-auto">
            {notifications.map((notification) => (
              <li key={notification.id}>
                {/* A button rather than a menu item: opening one both marks it
                    read and navigates, which is two effects a menu item's
                    default selection behaviour would race with. */}
                <button
                  type="button"
                  onClick={() => open(notification)}
                  disabled={isPending}
                  className={cn(
                    "hover:bg-accent w-full px-2 py-2.5 text-left text-sm",
                    notification.readAt === null && "bg-accent/40",
                  )}
                >
                  <span className="flex items-start gap-2">
                    {notification.readAt === null && (
                      <span
                        aria-hidden
                        className="bg-primary mt-1.5 size-1.5 shrink-0 rounded-full"
                      />
                    )}
                    <span className="min-w-0">
                      <span className="block font-medium">
                        {notification.title}
                      </span>
                      {notification.body !== null && (
                        <span className="text-muted-foreground block truncate text-xs">
                          {notification.body}
                        </span>
                      )}
                      <span className="text-muted-foreground block text-xs">
                        {formatDistanceToNow(notification.createdAt)} ago
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <DropdownMenuSeparator />

        <div className="p-1">
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link href="/tasks">View your tasks</Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
