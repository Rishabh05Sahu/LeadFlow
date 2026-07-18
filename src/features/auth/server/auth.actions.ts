"use server";

import { AuthError } from "next-auth";

import { signIn } from "@/lib/auth";
import type { ActionResult } from "@/server/actions/action-result";
import { fail, ok, withErrorHandling } from "@/server/actions/action-result";

import {
  signInSchema,
  signUpSchema,
} from "@/features/auth/schemas/auth.schema";
import { signUpOrganization } from "@/features/auth/server/auth.service";

/**
 * Registers a new organization, then signs the new administrator in.
 *
 * Returns the destination path instead of redirecting, so the caller can show
 * a success state before navigating.
 */
export async function signUpAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  return withErrorHandling("auth.signUp", async () => {
    const data = signUpSchema.parse(input);

    await signUpOrganization(data);

    await signIn("credentials", {
      email: data.email,
      password: data.password,
      redirect: false,
    });

    // Onboarding (Phase 1, not yet built) will become this destination; until
    // it exists, a new organization goes straight to the dashboard rather than
    // to a stub route.
    return { redirectTo: "/dashboard" };
  });
}

/**
 * Signs an existing user in with email and password.
 *
 * Auth.js reports every credential failure identically, so this cannot — and
 * deliberately does not — tell the user whether the email or the password was
 * the problem.
 */
export async function signInAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signInSchema.safeParse(input);

  if (!parsed.success) {
    return fail(
      "Please correct the highlighted fields.",
      "VALIDATION",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      return fail("Incorrect email or password.", "UNAUTHORIZED");
    }
    throw error;
  }

  return ok({ redirectTo: "/dashboard" });
}
