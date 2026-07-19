"use client";

import type { UserRole } from "@prisma/client";
import { Loader2, MoreHorizontal } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS } from "@/lib/auth/permissions";

import {
  changeMemberRoleAction,
  removeMemberAction,
} from "@/features/team/server/team.actions";

interface MemberActionsProps {
  userId: string;
  name: string;
  role: UserRole;
  /** Roles the viewer may grant. Empty when they may not change this member. */
  assignableRoles: readonly UserRole[];
  canRemove: boolean;
}

/**
 * Per-member row actions.
 *
 * Which options appear is decided on the server from the viewer's rank; the
 * same rules are re-checked in the action, so a hidden option is not what
 * prevents the operation.
 */
export function MemberActions({
  userId,
  name,
  role,
  assignableRoles,
  canRemove,
}: MemberActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isConfirmingRemoval, setIsConfirmingRemoval] = useState(false);

  const canChangeRole = assignableRoles.length > 0;

  if (!canChangeRole && !canRemove) {
    return null;
  }

  function handleRoleChange(next: string): void {
    if (next === role) {
      return;
    }

    startTransition(async () => {
      const result = await changeMemberRoleAction({ userId, role: next });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(`${name} is now ${ROLE_LABELS[next as UserRole]}.`);
      router.refresh();
    });
  }

  function handleRemove(): void {
    startTransition(async () => {
      const result = await removeMemberAction({ userId });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setIsConfirmingRemoval(false);
      toast.success(`${name} was removed.`);
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={isPending}
            aria-label={`Actions for ${name}`}
          >
            {isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <MoreHorizontal className="size-4" aria-hidden />
            )}
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-48">
          {canChangeRole && (
            <>
              <DropdownMenuLabel>Change role</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={role}
                onValueChange={handleRoleChange}
              >
                {assignableRoles.map((option) => (
                  <DropdownMenuRadioItem key={option} value={option}>
                    {ROLE_LABELS[option]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </>
          )}

          {canChangeRole && canRemove && <DropdownMenuSeparator />}

          {canRemove && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => setIsConfirmingRemoval(true)}
            >
              Remove from workspace
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={isConfirmingRemoval} onOpenChange={setIsConfirmingRemoval}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {name}?</DialogTitle>
            <DialogDescription>
              They lose access immediately. Their activity history is kept, and
              you can invite them back later.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsConfirmingRemoval(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleRemove}
              disabled={isPending}
            >
              {isPending && <Loader2 className="size-4 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
