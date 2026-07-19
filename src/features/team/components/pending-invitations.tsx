"use client";

import { formatDistanceToNow } from "date-fns";
import { Copy, Loader2, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ROLE_LABELS } from "@/lib/auth/permissions";

import type { PendingInvitation } from "@/features/team/server/invitation.service";
import {
  resendInvitationAction,
  revokeInvitationAction,
} from "@/features/team/server/team.actions";

interface PendingInvitationsProps {
  invitations: readonly PendingInvitation[];
  canManage: boolean;
}

/** Outstanding invitations, with the ability to re-issue or cancel a link. */
export function PendingInvitations({
  invitations,
  canManage,
}: PendingInvitationsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [freshLink, setFreshLink] = useState<string | null>(null);

  if (invitations.length === 0) {
    return null;
  }

  function handleResend(invitationId: string): void {
    startTransition(async () => {
      const result = await resendInvitationAction({ invitationId });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      setFreshLink(result.data.inviteUrl);
      router.refresh();
    });
  }

  function handleRevoke(invitationId: string): void {
    startTransition(async () => {
      const result = await revokeInvitationAction({ invitationId });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success("Invitation revoked.");
      router.refresh();
    });
  }

  return (
    <>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-base">
            {invitations.length} pending{" "}
            {invitations.length === 1 ? "invitation" : "invitations"}
          </CardTitle>
          <CardDescription>
            People who have been invited but haven&apos;t joined yet.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Pending invitations</caption>
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  <th scope="col" className="px-6 py-3 font-medium">
                    Email
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Role
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Expires
                  </th>
                  {canManage && <th scope="col" className="px-6 py-3" />}
                </tr>
              </thead>
              <tbody>
                {invitations.map((invitation) => (
                  <tr key={invitation.id} className="border-b last:border-0">
                    <td className="px-6 py-4 font-medium">
                      {invitation.email}
                    </td>
                    <td className="px-6 py-4">
                      <Badge variant="secondary">
                        {ROLE_LABELS[invitation.role]}
                      </Badge>
                    </td>
                    <td className="text-muted-foreground px-6 py-4">
                      in {formatDistanceToNow(invitation.expiresAt)}
                    </td>
                    {canManage && (
                      <td className="px-6 py-4 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              disabled={isPending}
                              aria-label={`Actions for ${invitation.email}`}
                            >
                              {isPending ? (
                                <Loader2
                                  className="size-4 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <MoreHorizontal
                                  className="size-4"
                                  aria-hidden
                                />
                              )}
                            </Button>
                          </DropdownMenuTrigger>

                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => handleResend(invitation.id)}
                            >
                              Get a new link
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => handleRevoke(invitation.id)}
                            >
                              Revoke invitation
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <NewLinkDialog link={freshLink} onClose={() => setFreshLink(null)} />
    </>
  );
}

/** Surfaces a re-issued link, which invalidates the previous one. */
function NewLinkDialog({
  link,
  onClose,
}: {
  link: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={link !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New invite link</DialogTitle>
          <DialogDescription>
            The previous link no longer works. Share this one instead.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Input readOnly value={link ?? ""} className="font-mono text-xs" />
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Copy invite link"
            onClick={() => {
              if (link !== null) {
                void navigator.clipboard
                  .writeText(link)
                  .then(() => toast.success("Invite link copied."))
                  .catch(() =>
                    toast.error("Couldn't copy — select it instead."),
                  );
              }
            }}
          >
            <Copy className="size-4" aria-hidden />
          </Button>
        </div>

        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
