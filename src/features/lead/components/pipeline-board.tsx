"use client";

import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { LeadStatus } from "@prisma/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { toast } from "sonner";

import { formatBudgetRange } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  LEAD_STATUS_CLASSES,
  LEAD_STATUS_LABELS,
} from "@/features/lead/constants";
import { changeLeadStatusAction } from "@/features/lead/server/lead.actions";
import type {
  PipelineCard,
  PipelineColumn,
} from "@/features/lead/server/pipeline.service";

import { LostReasonDialog } from "@/features/lead/components/lost-reason-dialog";

interface PipelineBoardProps {
  columns: readonly PipelineColumn[];
  canUpdate: boolean;
}

/**
 * Drag-and-drop pipeline.
 *
 * Dragging is an enhancement, not the only route: every card is also a link to
 * the lead, where the same stage change is available from a select. A board
 * that can only be operated by dragging excludes keyboard and screen-reader
 * users entirely.
 */
export function PipelineBoard({ columns, canUpdate }: PipelineBoardProps) {
  const router = useRouter();
  const [, startTransition] = useTransition();

  // A drag should land instantly; waiting for the server would make the card
  // snap back to its old column and then jump forward.
  const [optimisticColumns, moveCard] = useOptimistic(
    columns,
    (current, move: { cardId: string; to: LeadStatus }) => {
      const card = current
        .flatMap((column) => column.cards)
        .find((candidate) => candidate.id === move.cardId);

      if (card === undefined) {
        return current;
      }

      return current.map((column) => {
        if (column.status === move.to) {
          return {
            ...column,
            total: column.total + 1,
            cards: [card, ...column.cards],
          };
        }

        const without = column.cards.filter((c) => c.id !== move.cardId);

        return without.length === column.cards.length
          ? column
          : { ...column, total: Math.max(0, column.total - 1), cards: without };
      });
    },
  );

  /** A drop onto Closed Lost is held here until a reason is given. */
  const [pendingLoss, setPendingLoss] = useState<string | null>(null);

  // A small distance threshold so a click on a card still navigates rather
  // than being swallowed as a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  function commit(cardId: string, to: LeadStatus, lostReason?: string): void {
    startTransition(async () => {
      moveCard({ cardId, to });

      const result = await changeLeadStatusAction({
        id: cardId,
        status: to,
        ...(lostReason === undefined ? {} : { lostReason }),
      });

      if (!result.success) {
        toast.error(result.error);
        // The optimistic move is discarded when the transition settles.
        router.refresh();
        return;
      }

      setPendingLoss(null);
      toast.success(`Moved to ${LEAD_STATUS_LABELS[to]}.`);
      router.refresh();
    });
  }

  function handleDragEnd(event: DragEndEvent): void {
    const to = event.over?.id;
    const cardId = event.active.id;

    if (typeof to !== "string" || typeof cardId !== "string") {
      return;
    }

    const from = optimisticColumns.find((column) =>
      column.cards.some((card) => card.id === cardId),
    );

    if (from === undefined || from.status === to) {
      return;
    }

    // Losing a deal needs a reason, so the drop opens a prompt rather than
    // silently recording an unexplained loss.
    if (to === LeadStatus.CLOSED_LOST) {
      setPendingLoss(cardId);
      return;
    }

    commit(cardId, to as LeadStatus);
  }

  return (
    <>
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {optimisticColumns.map((column) => (
            <Column key={column.status} column={column} canDrop={canUpdate} />
          ))}
        </div>
      </DndContext>

      <LostReasonDialog
        open={pendingLoss !== null}
        onOpenChange={(open) => !open && setPendingLoss(null)}
        onConfirm={(reason) => {
          if (pendingLoss !== null) {
            commit(pendingLoss, LeadStatus.CLOSED_LOST, reason);
          }
        }}
      />
    </>
  );
}

function Column({
  column,
  canDrop,
}: {
  column: PipelineColumn;
  canDrop: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.status,
    disabled: !canDrop,
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={LEAD_STATUS_LABELS[column.status]}
      className={cn(
        "bg-muted/40 flex w-72 shrink-0 flex-col rounded-lg p-3 transition-colors",
        isOver && canDrop && "bg-primary/10 ring-primary/40 ring-2",
      )}
    >
      <header className="mb-3 flex items-center justify-between">
        <span
          className={cn(
            "rounded-md px-2 py-1 text-xs font-medium",
            LEAD_STATUS_CLASSES[column.status],
          )}
        >
          {LEAD_STATUS_LABELS[column.status]}
        </span>
        <span className="text-muted-foreground text-xs tabular-nums">
          {column.total}
        </span>
      </header>

      <ul className="space-y-2">
        {column.cards.map((card) => (
          <li key={card.id}>
            <Card card={card} draggable={canDrop} />
          </li>
        ))}
      </ul>

      {column.cards.length < column.total && (
        <p className="text-muted-foreground mt-2 text-xs">
          +{column.total - column.cards.length} more
        </p>
      )}
    </section>
  );
}

function Card({ card, draggable }: { card: PipelineCard; draggable: boolean }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: card.id, disabled: !draggable });

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      style={
        transform === null
          ? undefined
          : {
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
            }
      }
      className={cn(
        "bg-card rounded-md border p-3 shadow-sm",
        draggable && "cursor-grab active:cursor-grabbing",
        isDragging && "opacity-50",
      )}
    >
      {/* Still a link: dragging is an addition to navigation, not a
          replacement for it. */}
      <Link
        href={`/leads/${card.id}`}
        className="text-sm font-medium hover:underline"
      >
        {card.name}
      </Link>

      <p className="text-muted-foreground mt-1 text-xs">
        {formatBudgetRange(card.budgetMin, card.budgetMax)}
      </p>

      {card.preferredLocation !== null && (
        <p className="text-muted-foreground truncate text-xs">
          {card.preferredLocation}
        </p>
      )}

      {card.assignedUserName !== null && (
        <p className="text-muted-foreground mt-2 truncate text-xs">
          {card.assignedUserName}
        </p>
      )}
    </div>
  );
}
