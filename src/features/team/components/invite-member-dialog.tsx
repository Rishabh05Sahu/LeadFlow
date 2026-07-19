"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { UserRole } from "@prisma/client";
import { Check, Copy, Loader2, UserPlus } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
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
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ROLE_LABELS } from "@/lib/auth/permissions";

import {
  inviteMemberSchema,
  type InviteMemberInput,
} from "@/features/team/schemas/team.schema";
import { inviteMemberAction } from "@/features/team/server/team.actions";

interface InviteMemberDialogProps {
  /** Roles the current user is permitted to grant, resolved on the server. */
  assignableRoles: readonly UserRole[];
}

export function InviteMemberDialog({
  assignableRoles,
}: InviteMemberDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Held only until the dialog closes: the link cannot be retrieved again.
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [invitedEmail, setInvitedEmail] = useState<string>("");

  const defaultRole = assignableRoles.at(-1);

  const form = useForm<InviteMemberInput>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      email: "",
      ...(defaultRole === undefined ? {} : { role: defaultRole }),
    },
  });

  async function onSubmit(values: InviteMemberInput): Promise<void> {
    const result = await inviteMemberAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof InviteMemberInput, { message });
          }
        }
        return;
      }

      if (result.code === "CONFLICT") {
        form.setError("email", { message: result.error });
        return;
      }

      toast.error(result.error);
      return;
    }

    setInviteLink(result.data.inviteUrl);
    setInvitedEmail(result.data.email);
  }

  function handleOpenChange(open: boolean): void {
    setIsOpen(open);

    if (!open) {
      // Reset on close so the next invite starts clean and the previous link
      // is not left on screen.
      setInviteLink(null);
      setInvitedEmail("");
      form.reset();
    }
  }

  const { isSubmitting } = form.formState;

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="size-4" aria-hidden />
          Invite member
        </Button>
      </DialogTrigger>

      <DialogContent>
        {inviteLink === null ? (
          <>
            <DialogHeader>
              <DialogTitle>Invite a team member</DialogTitle>
              <DialogDescription>
                You&apos;ll get a link to share with them.
              </DialogDescription>
            </DialogHeader>

            <Form {...form}>
              <form
                noValidate
                onSubmit={form.handleSubmit(onSubmit)}
                className="space-y-5"
              >
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          type="email"
                          placeholder="colleague@consultancy.com"
                          disabled={isSubmitting}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="role"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Role</FormLabel>
                      <Select
                        value={field.value}
                        onValueChange={field.onChange}
                        disabled={isSubmitting}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a role" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {assignableRoles.map((role) => (
                            <SelectItem key={role} value={role}>
                              {ROLE_LABELS[role]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Determines what they can see and change.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <DialogFooter>
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting && (
                      <Loader2 className="size-4 animate-spin" />
                    )}
                    {isSubmitting ? "Creating invite…" : "Create invite"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </>
        ) : (
          <InviteLinkPanel
            email={invitedEmail}
            link={inviteLink}
            onDone={() => handleOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Shown once an invite exists. The link is not recoverable after this. */
function InviteLinkPanel({
  email,
  link,
  onDone,
}: {
  email: string;
  link: string;
  onDone: () => void;
}) {
  const [hasCopied, setHasCopied] = useState(false);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      setHasCopied(true);
      toast.success("Invite link copied.");
      window.setTimeout(() => setHasCopied(false), 2000);
    } catch {
      // Clipboard access can be denied; the link stays selectable on screen.
      toast.error("Couldn't copy automatically — select the link and copy it.");
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Invite ready</DialogTitle>
        <DialogDescription>
          Send this link to {email}. It expires in 7 days and can only be used
          once.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2">
        <Input readOnly value={link} className="font-mono text-xs" />
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={() => void copy()}
          aria-label="Copy invite link"
        >
          {hasCopied ? (
            <Check className="size-4" aria-hidden />
          ) : (
            <Copy className="size-4" aria-hidden />
          )}
        </Button>
      </div>

      <p className="text-muted-foreground text-xs">
        Copy it now — for security, this link isn&apos;t stored and can&apos;t
        be shown again. You can always issue a new one.
      </p>

      <DialogFooter>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}
