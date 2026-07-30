"use client";

import { CampaignStatus } from "@prisma/client";
import { Loader2, Pause, Play, RotateCcw, Square, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/server/actions/action-result";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { CAMPAIGN_PAUSE_LABELS } from "@/features/call/constants";
import {
  cancelCampaignAction,
  deleteCampaignAction,
  pauseCampaignAction,
  rerunCampaignAction,
  resumeCampaignAction,
} from "@/features/call/server/campaign.actions";

interface CampaignControlsProps {
  campaignId: string;
  status: CampaignStatus;
  /** Calls still on the phone right now, shown when stopping. */
  dialing: number;
  /** Leads on the list, so the re-run dialog can say what it will do. */
  total: number;
}

/**
 * Pause, resume and stop for a running campaign.
 *
 * Stop is the reason this component exists. A bulk dialler whose only exit is
 * waiting for the list to end is a liability, so the control is always present
 * while a campaign can still place calls — never hidden behind a menu.
 */
export function CampaignControls({
  campaignId,
  status,
  dialing,
  total,
}: CampaignControlsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmingStop, setConfirmingStop] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [rerunOpen, setRerunOpen] = useState(false);
  const [rerunMode, setRerunMode] = useState("unreached");
  const [isWorking, setIsWorking] = useState(false);

  const isFinished =
    status === CampaignStatus.COMPLETED ||
    status === CampaignStatus.CANCELLED;

  // A campaign that can still place calls must be stopped before it is
  // deleted, or calls stay in flight for something the user thinks is gone.
  const canDelete = isFinished || status === CampaignStatus.PAUSED;

  function rerun(): void {
    setIsWorking(true);

    void (async () => {
      try {
        const result = await rerunCampaignAction({
          campaignId,
          mode: rerunMode,
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        const { queued, campaignId: fresh, status: freshStatus, pauseReason } =
          result.data;
        const word = queued === 1 ? "lead" : "leads";

        if (freshStatus === "PAUSED") {
          toast.warning(`Not calling yet — ${String(queued)} ${word} queued.`, {
            description:
              pauseReason === null
                ? "The campaign is paused."
                : CAMPAIGN_PAUSE_LABELS[pauseReason],
          });
        } else {
          toast.success(`Calling ${String(queued)} ${word} again.`);
        }

        setRerunOpen(false);
        router.push(`/campaigns/${fresh}`);
      } finally {
        setIsWorking(false);
      }
    })();
  }

  function remove(): void {
    setIsWorking(true);

    void (async () => {
      try {
        const result = await deleteCampaignAction({ campaignId });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success("Campaign deleted. The calls it placed are kept.");
        setConfirmingDelete(false);
        router.push("/campaigns");
      } finally {
        setIsWorking(false);
      }
    })();
  }

  function run(
    action: (input: unknown) => Promise<ActionResult<null>>,
    message: string,
  ): void {
    startTransition(async () => {
      const result = await action({ campaignId });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(message);
      setConfirmingStop(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {isFinished ? null : status === CampaignStatus.SCHEDULED ? (
        // Nothing to pause or resume yet — it has not started. Stopping it is
        // the only meaningful control until its time comes.
        null
      ) : status === CampaignStatus.RUNNING ? (
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => {
            run(pauseCampaignAction, "Paused. Calls already ringing will finish.");
          }}
        >
          {isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Pause className="size-4" aria-hidden />
          )}
          Pause
        </Button>
      ) : (
        <Button
          size="sm"
          disabled={isPending}
          onClick={() => {
            run(resumeCampaignAction, "Calling again.");
          }}
        >
          {isPending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
          Resume
        </Button>
      )}

      {!isFinished && (
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setConfirmingStop(true);
          }}
        >
          <Square className="size-4" aria-hidden />
          Stop
        </Button>
      )}

      <Button
        variant="outline"
        size="sm"
        disabled={isWorking}
        onClick={() => {
          setRerunOpen(true);
        }}
      >
        <RotateCcw className="size-4" aria-hidden />
        Re-run
      </Button>

      {canDelete && (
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

      {/* Stopping cannot be undone, so it asks — unlike pause, which can. */}
      <Dialog open={confirmingStop} onOpenChange={setConfirmingStop}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Stop this campaign?</DialogTitle>
            <DialogDescription>
              Nobody else on the list will be called. This cannot be undone —
              to pick it up again later, pause it instead.
              {dialing > 0 &&
                ` ${String(dialing)} ${dialing === 1 ? "call is" : "calls are"} on the phone right now and will finish normally.`}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmingStop(false);
              }}
              disabled={isPending}
            >
              Keep calling
            </Button>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() => {
                run(cancelCampaignAction, "Campaign stopped.");
              }}
            >
              {isPending && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              Stop campaign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Re-running builds a new campaign rather than resetting this one, so
          the first run's transcripts survive. */}
      <Dialog open={rerunOpen} onOpenChange={setRerunOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Run this list again?</DialogTitle>
            <DialogDescription>
              This creates a new campaign. The calls and transcripts from this
              one are kept exactly as they are.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Select value={rerunMode} onValueChange={setRerunMode}>
              <SelectTrigger aria-label="Who to call again">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unreached">
                  Only the ones we never spoke to
                </SelectItem>
                <SelectItem value="all">
                  Everyone on the list ({total})
                </SelectItem>
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              {rerunMode === "unreached"
                ? "Skips buyers already spoken to, so nobody is rung twice for nothing."
                : "Calls every lead again, including those already reached."}
            </p>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setRerunOpen(false);
              }}
              disabled={isWorking}
            >
              Cancel
            </Button>
            <Button onClick={rerun} disabled={isWorking}>
              {isWorking && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              Start again
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmingDelete} onOpenChange={setConfirmingDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this campaign?</DialogTitle>
            <DialogDescription>
              It comes off the campaigns list. Every call it placed stays on its
              lead, with the transcript — deleting the campaign does not unsay
              anything to a buyer.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmingDelete(false);
              }}
              disabled={isWorking}
            >
              Keep it
            </Button>
            <Button variant="destructive" onClick={remove} disabled={isWorking}>
              {isWorking && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
