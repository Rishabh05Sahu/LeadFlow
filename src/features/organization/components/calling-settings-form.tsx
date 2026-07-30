"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { formatHour } from "@/features/call/campaign-policy";
import { updateCallingSettingsAction } from "@/features/organization/server/organization.actions";

interface CallingSettingsFormProps {
  canEdit: boolean;
  timezone: string;
  defaultValues: {
    callingHoursStart: number;
    callingHoursEnd: number;
    autoCallNewLeads: boolean;
  };
}

/** Every whole hour, as the start of a window. */
const START_HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** End hours run to 24, so a window can close at midnight. */
const END_HOURS = Array.from({ length: 24 }, (_, index) => index + 1);

/**
 * When the AI may call, and whether it calls new leads on its own.
 *
 * These two settings decide whether a campaign started right now dials or sits
 * there waiting, which makes them the difference between the feature working
 * and the feature looking broken. They were previously only reachable through
 * the database.
 */
export function CallingSettingsForm({
  canEdit,
  timezone,
  defaultValues,
}: CallingSettingsFormProps) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);

  const [start, setStart] = useState(String(defaultValues.callingHoursStart));
  const [end, setEnd] = useState(String(defaultValues.callingHoursEnd));
  const [autoCall, setAutoCall] = useState(defaultValues.autoCallNewLeads);

  const startHour = Number(start);
  const endHour = Number(end);
  const sameHour = startHour === endHour;
  // A window that runs past midnight is legitimate, but rare enough that it is
  // worth saying out loud rather than letting someone discover it at 2am.
  const wrapsMidnight = endHour < startHour;

  const dirty =
    startHour !== defaultValues.callingHoursStart ||
    endHour !== defaultValues.callingHoursEnd ||
    autoCall !== defaultValues.autoCallNewLeads;

  function save(): void {
    setIsSaving(true);

    void (async () => {
      try {
        const result = await updateCallingSettingsAction({
          callingHoursStart: startHour,
          callingHoursEnd: endHour,
          autoCallNewLeads: autoCall,
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success(
          `The AI may call between ${formatHour(startHour)} and ${formatHour(endHour)}.`,
        );
        router.refresh();
      } finally {
        setIsSaving(false);
      }
    })();
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
        <div className="grid gap-2">
          <Label htmlFor="calling-start">Start calling at</Label>
          <Select value={start} onValueChange={setStart} disabled={!canEdit}>
            <SelectTrigger id="calling-start">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {START_HOURS.map((hour) => (
                <SelectItem key={hour} value={String(hour)}>
                  {formatHour(hour)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="calling-end">Stop calling at</Label>
          <Select value={end} onValueChange={setEnd} disabled={!canEdit}>
            <SelectTrigger id="calling-end">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {END_HOURS.map((hour) => (
                <SelectItem key={hour} value={String(hour)}>
                  {formatHour(hour)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <p className="text-muted-foreground text-xs">
        In {timezone}. Outside this window the AI places no calls — a campaign
        waits and starts itself when the window reopens.
      </p>

      {sameHour && (
        <p className="text-destructive text-xs">
          Choose a window — the start and end cannot be the same hour.
        </p>
      )}

      {wrapsMidnight && !sameHour && (
        <p className="text-amber-700 dark:text-amber-300 text-xs">
          This window runs overnight, so the AI may ring buyers after midnight.
        </p>
      )}

      <div className="flex items-start gap-3">
        <Checkbox
          id="auto-call"
          checked={autoCall}
          onCheckedChange={(checked) => {
            setAutoCall(checked === true);
          }}
          disabled={!canEdit}
        />
        <div className="grid gap-1">
          <Label htmlFor="auto-call" className="font-normal">
            Call new leads automatically
          </Label>
          <p className="text-muted-foreground text-xs">
            The moment a lead is saved, the AI rings them — inside calling hours
            only.
          </p>
        </div>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={save} disabled={isSaving || sameHour || !dirty}>
            {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {isSaving ? "Saving…" : "Save calling hours"}
          </Button>
        </div>
      )}
    </div>
  );
}
