"use client";

import { Loader2, Megaphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  DEFAULT_CONCURRENCY,
  MAX_CAMPAIGN_LEADS,
  MAX_CONCURRENCY,
} from "@/features/call/campaign-policy";
import { CAMPAIGN_PAUSE_LABELS } from "@/features/call/constants";
import {
  createScheduleAction,
  startCampaignAction,
} from "@/features/call/server/campaign.actions";

interface StartCampaignDialogProps {
  /** The filters the leads list is currently showing. */
  filters: Record<string, unknown>;
  /** How many leads those filters match, for the confirmation copy. */
  total: number;
  /** The organization's calling window, so the dialog can warn before it starts. */
  callingHours: { start: number; end: number };
}

/** Formats an hour of the day the way the calling-hours setting reads. */
function hourLabel(hour: number): string {
  const suffix = hour < 12 || hour === 24 ? "am" : "pm";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(twelve)}${suffix}`;
}

/** A datetime-local value for the next whole hour, as a sensible default. */
function defaultScheduleValue(): string {
  const next = new Date();
  next.setMinutes(0, 0, 0);
  next.setHours(next.getHours() + 1);

  const offset = next.getTimezoneOffset() * 60_000;
  return new Date(next.getTime() - offset).toISOString().slice(0, 16);
}

/** Windows offered for leaving out anyone recently rung. */
const SKIP_WINDOWS = [
  { value: "0", label: "Call everyone on the list" },
  { value: "24", label: "Skip anyone called in the last day" },
  { value: "72", label: "Skip anyone called in the last 3 days" },
  { value: "168", label: "Skip anyone called in the last week" },
] as const;

/**
 * Hands the leads currently on screen to the AI to call.
 *
 * Deliberately states the number of buyers before the button that dials them:
 * this is the most expensive action in the product, and the one thing a person
 * must not misjudge is how many people are about to receive a phone call.
 *
 * Sends the filters rather than a list of ids — the server resolves them again
 * under the caller's own scope, so what is dialled is exactly what the caller
 * can see.
 */
export function StartCampaignDialog({
  filters,
  total,
  callingHours,
}: StartCampaignDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [concurrency, setConcurrency] = useState(String(DEFAULT_CONCURRENCY));
  const [skipHours, setSkipHours] = useState("24");
  const [when, setWhen] = useState<"now" | "later" | "repeat">("now");
  const [repeatHour, setRepeatHour] = useState("10");
  const [scheduledFor, setScheduledFor] = useState(defaultScheduleValue);

  const overCap = total > MAX_CAMPAIGN_LEADS;

  // Warn before the button, not after. Starting a campaign at ten at night
  // does nothing at all, and finding that out from an empty campaign page is
  // what makes the feature look broken.
  const chosenHour =
    when === "now"
      ? new Date().getHours()
      : when === "repeat"
        ? Number(repeatHour)
        : (() => {
            const parsed = new Date(scheduledFor);
            return Number.isNaN(parsed.getTime()) ? null : parsed.getHours();
          })();

  const outsideHours =
    chosenHour !== null &&
    (chosenHour < callingHours.start || chosenHour >= callingHours.end);

  function submit(): void {
    setIsSubmitting(true);

    void (async () => {
      try {
        if (when === "repeat") {
          const result = await createScheduleAction({
            name: name.trim() === "" ? "Daily follow-ups" : name.trim(),
            filters,
            concurrency: Number(concurrency),
            skipCalledWithinHours: Number(skipHours),
            hour: Number(repeatHour),
            minute: 0,
            daysOfWeek: [],
          });

          if (!result.success) {
            toast.error(result.error);
            return;
          }

          toast.success(`Set up: ${result.data.cadence}.`, {
            description:
              "It builds a fresh list from these filters every time it runs.",
          });

          setOpen(false);
          router.push("/campaigns");
          return;
        }

        const result = await startCampaignAction({
          filters,
          ...(name.trim() === "" ? {} : { name: name.trim() }),
          concurrency: Number(concurrency),
          skipCalledWithinHours: Number(skipHours),
          ...(when === "later" ? { scheduledFor } : {}),
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        const { queued, skipped, campaignId, status, pauseReason } = result.data;
        const leadWord = queued === 1 ? "lead" : "leads";
        const skippedNote =
          skipped === 0
            ? undefined
            : `${String(skipped)} skipped — already called recently, or no number on file.`;

        // Report what the campaign is actually doing. Saying "calling" when it
        // is parked is the difference between a feature people trust and one
        // they give up on.
        if (status === "SCHEDULED") {
          toast.success(
            `Scheduled ${String(queued)} ${leadWord} for ${new Date(scheduledFor).toLocaleString()}.`,
            { description: skippedNote },
          );
        } else if (status === "PAUSED") {
          toast.warning(`Not calling yet — ${String(queued)} ${leadWord} queued.`, {
            description:
              pauseReason === null
                ? "The campaign is paused."
                : CAMPAIGN_PAUSE_LABELS[pauseReason],
          });
        } else {
          toast.success(`Calling ${String(queued)} ${leadWord} now.`, {
            description: skippedNote,
          });
        }

        setOpen(false);
        router.push(`/campaigns/${campaignId}`);
      } finally {
        setIsSubmitting(false);
      }
    })();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" disabled={total === 0}>
          <Megaphone className="size-4" aria-hidden />
          Call these leads
        </Button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Call {total} {total === 1 ? "lead" : "leads"}?
          </DialogTitle>
          <DialogDescription>
            The AI works down the list, a few at a time, and logs every
            conversation against its lead. You can pause or stop it at any
            point.
          </DialogDescription>
        </DialogHeader>

        {overCap ? (
          <p className="text-destructive text-sm">
            That is more than a single campaign can hold ({MAX_CAMPAIGN_LEADS}{" "}
            leads). Narrow the filters and run it in batches.
          </p>
        ) : (
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="campaign-name">Name (optional)</Label>
              <Input
                id="campaign-name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                }}
                placeholder="Monday cold list"
                maxLength={120}
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="campaign-concurrency">Calls at once</Label>
              <Select value={concurrency} onValueChange={setConcurrency}>
                <SelectTrigger id="campaign-concurrency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: MAX_CONCURRENCY }, (_, index) => {
                    const value = String(index + 1);
                    return (
                      <SelectItem key={value} value={value}>
                        {index === 0
                          ? "1 — strictly one at a time"
                          : `${value} at a time`}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              <p className="text-muted-foreground text-xs">
                More at once finishes sooner, but several buyers may want a
                person at the same moment.
              </p>
            </div>

            <div className="grid gap-2">
              <Label>When</Label>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  type="button"
                  variant={when === "now" ? "default" : "outline"}
                  onClick={() => {
                    setWhen("now");
                  }}
                >
                  Start now
                </Button>
                <Button
                  type="button"
                  variant={when === "later" ? "default" : "outline"}
                  onClick={() => {
                    setWhen("later");
                  }}
                >
                  Once, later
                </Button>
                <Button
                  type="button"
                  variant={when === "repeat" ? "default" : "outline"}
                  onClick={() => {
                    setWhen("repeat");
                  }}
                >
                  Repeat daily
                </Button>
              </div>

              {when === "later" && (
                <Input
                  type="datetime-local"
                  aria-label="Start the campaign at"
                  value={scheduledFor}
                  onChange={(event) => {
                    setScheduledFor(event.target.value);
                  }}
                  className="mt-1"
                />
              )}

              {when === "repeat" && (
                <div className="mt-1 grid gap-2">
                  <Select value={repeatHour} onValueChange={setRepeatHour}>
                    <SelectTrigger aria-label="Run every day at">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: 24 }, (_, hour) => (
                        <SelectItem key={hour} value={String(hour)}>
                          Every day at {hourLabel(hour)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-muted-foreground text-xs">
                    Each run rebuilds the list from these filters — so a
                    follow-up schedule calls whoever is due that morning, not
                    the {total} on screen today.
                  </p>
                </div>
              )}

              {outsideHours && (
                <p className="text-amber-700 dark:text-amber-300 text-xs">
                  {when === "now"
                    ? `It is outside your calling hours (${hourLabel(callingHours.start)}–${hourLabel(callingHours.end)}), so the campaign will wait and start itself when the window reopens.`
                    : `That time is outside your calling hours (${hourLabel(callingHours.start)}–${hourLabel(callingHours.end)}). The campaign will wait until the window opens.`}
                </p>
              )}
            </div>

            <div className="grid gap-2">
              <Label htmlFor="campaign-skip">Recently called</Label>
              <Select value={skipHours} onValueChange={setSkipHours}>
                <SelectTrigger id="campaign-skip">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SKIP_WINDOWS.map((window) => (
                    <SelectItem key={window.value} value={window.value}>
                      {window.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setOpen(false);
            }}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button onClick={submit} disabled={isSubmitting || overCap}>
            {isSubmitting && (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            )}
            {isSubmitting
              ? when === "now"
                ? "Starting…"
                : "Scheduling…"
              : when === "now"
                ? "Start calling"
                : when === "later"
                  ? "Schedule campaign"
                  : "Set up daily run"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
