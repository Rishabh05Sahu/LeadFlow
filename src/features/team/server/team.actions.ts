"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  acceptInviteSchema,
  changeMemberRoleSchema,
  inviteMemberSchema,
  removeMemberSchema,
  resendInvitationSchema,
  revokeInvitationSchema,
} from "@/features/team/schemas/team.schema";
import {
  acceptInvitation,
  inviteMember,
  resendInvitation,
  revokeInvitation,
} from "@/features/team/server/invitation.service";
import {
  changeMemberRole,
  removeMember,
} from "@/features/team/server/team.service";

/** Builds the absolute link an invitee follows to accept. */
function inviteUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return `${base}/invite/${token}`;
}

/**
 * Invites someone to the organization.
 *
 * Returns the acceptance link for the admin to share. It is shown once and
 * cannot be retrieved again — only its digest is stored.
 */
export async function inviteMemberAction(
  input: unknown,
): Promise<ActionResult<{ email: string; inviteUrl: string }>> {
  return withErrorHandling("team.invite", async () => {
    const context = await requirePermission("user:invite");
    const data = inviteMemberSchema.parse(input);

    const invitation = await inviteMember(context, data);

    revalidatePath("/team");

    return {
      email: invitation.email,
      inviteUrl: inviteUrl(invitation.token),
    };
  });
}

/** Revokes an outstanding invitation. */
export async function revokeInvitationAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("team.revokeInvitation", async () => {
    const context = await requirePermission("user:invite");
    const { invitationId } = revokeInvitationSchema.parse(input);

    await revokeInvitation(context, invitationId);

    revalidatePath("/team");
    return null;
  });
}

/** Issues a fresh link for an invitation, invalidating the previous one. */
export async function resendInvitationAction(
  input: unknown,
): Promise<ActionResult<{ email: string; inviteUrl: string }>> {
  return withErrorHandling("team.resendInvitation", async () => {
    const context = await requirePermission("user:invite");
    const { invitationId } = resendInvitationSchema.parse(input);

    const invitation = await resendInvitation(context, invitationId);

    revalidatePath("/team");

    return {
      email: invitation.email,
      inviteUrl: inviteUrl(invitation.token),
    };
  });
}

/** Changes a member's role. */
export async function changeMemberRoleAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("team.changeRole", async () => {
    const context = await requirePermission("user:update");
    const { userId, role } = changeMemberRoleSchema.parse(input);

    await changeMemberRole(context, userId, role);

    revalidatePath("/team");
    return null;
  });
}

/** Removes a member from the organization. */
export async function removeMemberAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("team.removeMember", async () => {
    const context = await requirePermission("user:delete");
    const { userId } = removeMemberSchema.parse(input);

    await removeMember(context, userId);

    revalidatePath("/team");
    return null;
  });
}

/**
 * Accepts an invitation and creates the member's account.
 *
 * Deliberately unauthenticated — the invitee has no account yet. The token is
 * the sole credential, which is why it is high-entropy, single-use and
 * time-limited.
 */
export async function acceptInviteAction(
  input: unknown,
): Promise<ActionResult<{ email: string }>> {
  return withErrorHandling("team.acceptInvite", async () => {
    const data = acceptInviteSchema.parse(input);

    const result = await acceptInvitation(data);

    return { email: result.email };
  });
}
