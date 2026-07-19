import { UserRole } from "@prisma/client";
import { z } from "zod";

import { ASSIGNABLE_ROLES } from "@/lib/auth/permissions";
import { passwordSchema } from "@/features/auth/schemas/auth.schema";

/**
 * Roles selectable in the UI. `PLATFORM_OWNER` is excluded at the schema level
 * as well as by the rank check, so it cannot be requested at all.
 */
const assignableRole = z.enum(
  ASSIGNABLE_ROLES as unknown as [UserRole, ...UserRole[]],
);

export const inviteMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "Email is required.")
    .email("Enter a valid email address."),
  role: assignableRole,
});

export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const revokeInvitationSchema = z.object({
  invitationId: z.string().uuid(),
});

export const resendInvitationSchema = revokeInvitationSchema;

export const changeMemberRoleSchema = z.object({
  userId: z.string().uuid(),
  role: assignableRole,
});

export type ChangeMemberRoleInput = z.infer<typeof changeMemberRoleSchema>;

export const removeMemberSchema = z.object({
  userId: z.string().uuid(),
});

/** Accepting an invitation sets the new member's name and password. */
export const acceptInviteSchema = z
  .object({
    token: z.string().min(1, "This invitation link is invalid."),
    name: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(100, "Name must be at most 100 characters."),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
