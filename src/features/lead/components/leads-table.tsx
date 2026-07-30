"use client";

import { formatDistanceToNow } from "date-fns";
import { Loader2, Trash2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatBudgetRange } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  LEAD_PRIORITY_CLASSES,
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_CLASSES,
  LEAD_STATUS_LABELS,
} from "@/features/lead/constants";
import { deleteLeadsAction } from "@/features/lead/server/lead.actions";
import type { LeadSummary } from "@/features/lead/server/lead.service";

interface LeadsTableProps {
  leads: readonly LeadSummary[];
  /** Whether to show the owner column. */
  seesAll: boolean;
  /** Whether the caller may remove leads, which is what selection is for. */
  canDelete: boolean;
}

/**
 * The leads list, with selection for the roles allowed to remove leads.
 *
 * Selection covers the current page only. Extending it to "everything matching
 * these filters" would mean a button that deletes rows the person never saw,
 * and the count beside it could not be trusted.
 */
export function LeadsTable({ leads, seesAll, canDelete }: LeadsTableProps) {
  const router = useRouter();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const allSelected = leads.length > 0 && selected.size === leads.length;
  const someSelected = selected.size > 0 && !allSelected;

  function toggle(id: string, checked: boolean): void {
    setSelected((current) => {
      const next = new Set(current);

      if (checked) {
        next.add(id);
      } else {
        next.delete(id);
      }

      return next;
    });
  }

  function toggleAll(checked: boolean): void {
    setSelected(checked ? new Set(leads.map((lead) => lead.id)) : new Set());
  }

  function confirmDelete(): void {
    setIsDeleting(true);

    void (async () => {
      try {
        const result = await deleteLeadsAction({ ids: [...selected] });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        const { deleted, missed, callsCancelled } = result.data;

        toast.success(
          `Deleted ${String(deleted)} ${deleted === 1 ? "lead" : "leads"}.`,
          {
            description:
              callsCancelled > 0
                ? `${String(callsCancelled)} queued campaign ${callsCancelled === 1 ? "call was" : "calls were"} cancelled.`
                : missed > 0
                  ? `${String(missed)} were already gone.`
                  : undefined,
          },
        );

        setSelected(new Set());
        setConfirming(false);
        router.refresh();
      } finally {
        setIsDeleting(false);
      }
    })();
  }

  return (
    <>
      {/* Sticks to the bottom so the count stays visible while scrolling a
          long list — the number of buyers about to be removed is the one thing
          that must not scroll off screen. */}
      {selected.size > 0 && (
        <div className="sticky bottom-4 z-10 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 shadow-lg">
          <p className="text-sm font-medium">
            {selected.size} {selected.size === 1 ? "lead" : "leads"} selected
          </p>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelected(new Set());
              }}
            >
              <X className="size-4" aria-hidden />
              Clear
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirming(true);
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              Delete
            </Button>
          </div>
        </div>
      )}

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Leads</caption>
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  {canDelete && (
                    <th scope="col" className="w-10 px-4 py-3">
                      <Checkbox
                        checked={
                          allSelected
                            ? true
                            : someSelected
                              ? "indeterminate"
                              : false
                        }
                        onCheckedChange={(checked) => {
                          toggleAll(checked === true);
                        }}
                        aria-label="Select every lead on this page"
                      />
                    </th>
                  )}
                  <th scope="col" className="px-6 py-3 font-medium">
                    Lead
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Budget
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Stage
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Priority
                  </th>
                  {seesAll && (
                    <th scope="col" className="px-6 py-3 font-medium">
                      Owner
                    </th>
                  )}
                  <th scope="col" className="px-6 py-3 font-medium">
                    Added
                  </th>
                </tr>
              </thead>
              <tbody>
                {leads.map((lead) => {
                  const isSelected = selected.has(lead.id);

                  return (
                    <tr
                      key={lead.id}
                      className={cn(
                        "hover:bg-muted/40 border-b last:border-0",
                        isSelected && "bg-muted/60",
                      )}
                    >
                      {canDelete && (
                        <td className="px-4 py-4">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={(checked) => {
                              toggle(lead.id, checked === true);
                            }}
                            aria-label={`Select ${lead.name}`}
                          />
                        </td>
                      )}

                      <td className="px-6 py-4">
                        <Link
                          href={`/leads/${lead.id}`}
                          className="font-medium hover:underline"
                        >
                          {lead.name}
                        </Link>
                        <span className="text-muted-foreground block text-xs">
                          {lead.phone}
                          {lead.preferredLocation !== null &&
                            ` · ${lead.preferredLocation}`}
                        </span>
                      </td>

                      <td className="px-6 py-4 whitespace-nowrap">
                        {formatBudgetRange(lead.budgetMin, lead.budgetMax)}
                      </td>

                      <td className="px-6 py-4">
                        <span
                          className={cn(
                            "inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
                            LEAD_STATUS_CLASSES[lead.status],
                          )}
                        >
                          {LEAD_STATUS_LABELS[lead.status]}
                        </span>
                      </td>

                      <td
                        className={cn(
                          "px-6 py-4",
                          LEAD_PRIORITY_CLASSES[lead.priority],
                        )}
                      >
                        {LEAD_PRIORITY_LABELS[lead.priority]}
                      </td>

                      {seesAll && (
                        <td className="text-muted-foreground px-6 py-4">
                          {lead.assignedUserName ?? "Unassigned"}
                        </td>
                      )}

                      <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                        {formatDistanceToNow(lead.createdAt)} ago
                        <span className="block text-xs">
                          {LEAD_SOURCE_LABELS[lead.source]}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Delete {selected.size}{" "}
              {selected.size === 1 ? "lead" : "leads"}?
            </DialogTitle>
            <DialogDescription>
              They come off your pipeline and out of the lists. Their call
              history and activity are kept, so reporting still adds up — but
              this is not something the app can undo for you.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirming(false);
              }}
              disabled={isDeleting}
            >
              Keep them
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={isDeleting}
            >
              {isDeleting && (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              )}
              {isDeleting ? "Deleting…" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
