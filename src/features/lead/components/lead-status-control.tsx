"use client";

import { LeadStatus } from "@prisma/client";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
  LEAD_STATUS_LABELS,
  LEAD_STATUS_ORDER,
} from "@/features/lead/constants";
import { changeLeadStatusAction } from "@/features/lead/server/lead.actions";

/**
 * Pipeline stage control.
 *
 * Marking a lead lost opens a prompt for the reason: "why do we lose deals" is
 * the question the analytics module exists to answer, and it can only be
 * answered if the reason is captured at the moment it is known.
 */
export function LeadStatusControl({
  leadId,
  status,
  disabled,
}: {
  leadId: string;
  status: LeadStatus;
  disabled: boolean;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isAskingReason, setIsAskingReason] = useState(false);
  const [lostReason, setLostReason] = useState("");

  function commit(next: LeadStatus, reason?: string): void {
    startTransition(async () => {
      const result = await changeLeadStatusAction({
        id: leadId,
        status: next,
        ...(reason === undefined ? {} : { lostReason: reason }),
      });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setIsAskingReason(false);
      setLostReason("");
      toast.success(`Moved to ${LEAD_STATUS_LABELS[next]}.`);
      router.refresh();
    });
  }

  function handleChange(value: string): void {
    const next = value as LeadStatus;

    if (next === LeadStatus.CLOSED_LOST) {
      setIsAskingReason(true);
      return;
    }

    commit(next);
  }

  return (
    <>
      <Select
        value={status}
        onValueChange={handleChange}
        disabled={disabled || isPending}
      >
        <SelectTrigger className="w-56" aria-label="Pipeline stage">
          {isPending ? (
            <span className="flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Updating…
            </span>
          ) : (
            <SelectValue />
          )}
        </SelectTrigger>
        <SelectContent>
          {LEAD_STATUS_ORDER.map((value) => (
            <SelectItem key={value} value={value}>
              {LEAD_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Dialog open={isAskingReason} onOpenChange={setIsAskingReason}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Why was this lead lost?</DialogTitle>
            <DialogDescription>
              Recorded so you can see patterns across lost deals later.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Label htmlFor="lost-reason">Reason</Label>
            <Input
              id="lost-reason"
              value={lostReason}
              onChange={(event) => setLostReason(event.target.value)}
              placeholder="Budget mismatch, bought elsewhere, unreachable…"
              disabled={isPending}
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsAskingReason(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={() => commit(LeadStatus.CLOSED_LOST, lostReason)}
              disabled={isPending || lostReason.trim() === ""}
            >
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Mark as lost
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
