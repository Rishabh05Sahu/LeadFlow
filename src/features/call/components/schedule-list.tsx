"use client";

import { format } from "date-fns";
import { Loader2, Pause, Play, Repeat, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import {
  deleteScheduleAction,
  setScheduleActiveAction,
} from "@/features/call/server/campaign.actions";
import type { ScheduleSummary } from "@/features/call/server/campaign-schedule.service";

/**
 * Recurring campaigns, with the one fact that matters most about each: when it
 * next runs.
 *
 * A schedule is the only thing in the product that places calls with nobody
 * present, so "what is it about to do, and when" has to be legible at a glance
 * rather than buried behind an edit screen.
 */
export function ScheduleList({ schedules }: { schedules: ScheduleSummary[] }) {
  if (schedules.length === 0) {
    return null;
  }

  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-medium">Repeating</h2>
      <div className="grid gap-3">
        {schedules.map((schedule) => (
          <ScheduleRow key={schedule.id} schedule={schedule} />
        ))}
      </div>
    </section>
  );
}

function ScheduleRow({ schedule }: { schedule: ScheduleSummary }) {
  const router = useRouter();
  const [isWorking, setIsWorking] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  function run(
    action: () => Promise<{ success: boolean; error?: string }>,
    message: string,
  ): void {
    setIsWorking(true);

    void (async () => {
      try {
        const result = await action();

        if (!result.success) {
          toast.error(result.error ?? "That didn't work.");
          return;
        }

        toast.success(message);
        setConfirmingDelete(false);
        router.refresh();
      } finally {
        setIsWorking(false);
      }
    })();
  }

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Repeat
              className={cn(
                "size-4",
                schedule.active ? "text-emerald-600" : "text-muted-foreground",
              )}
              aria-hidden
            />
            <span className="font-medium">{schedule.name}</span>
            <span
              className={cn(
                "rounded-md px-2 py-0.5 text-xs font-medium",
                schedule.active
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {schedule.active ? "On" : "Paused"}
            </span>
          </div>

          <p className="text-muted-foreground mt-1 text-xs">
            {schedule.cadence}
            {schedule.active && schedule.nextRunAt !== null && (
              <> · next {format(schedule.nextRunAt, "d MMM, h:mm a")}</>
            )}
            {schedule.lastRunAt !== null && (
              <> · last ran {format(schedule.lastRunAt, "d MMM, h:mm a")}</>
            )}
          </p>

          {/* Why it stopped matters more than that it stopped. */}
          {!schedule.active && schedule.pausedReason !== null && (
            <p className="text-amber-700 dark:text-amber-300 mt-1 text-xs">
              {schedule.pausedReason}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isWorking}
            onClick={() => {
              run(
                () =>
                  setScheduleActiveAction({
                    scheduleId: schedule.id,
                    active: !schedule.active,
                  }),
                schedule.active ? "Paused." : "Back on.",
              );
            }}
          >
            {isWorking ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : schedule.active ? (
              <Pause className="size-4" aria-hidden />
            ) : (
              <Play className="size-4" aria-hidden />
            )}
            {schedule.active ? "Pause" : "Resume"}
          </Button>

          {confirmingDelete ? (
            <>
              <Button
                variant="destructive"
                size="sm"
                disabled={isWorking}
                onClick={() => {
                  run(
                    () => deleteScheduleAction({ scheduleId: schedule.id }),
                    "Schedule deleted.",
                  );
                }}
              >
                Confirm
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={isWorking}
                onClick={() => {
                  setConfirmingDelete(false);
                }}
              >
                Keep
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              disabled={isWorking}
              onClick={() => {
                setConfirmingDelete(true);
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              Delete
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
