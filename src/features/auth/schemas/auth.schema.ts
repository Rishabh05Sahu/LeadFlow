import { z } from "zod";

/**
 * Password policy. Length is the dominant factor in resistance to guessing,
 * so the floor is 10 characters rather than a shorter length padded out with
 * composition rules that mostly push users toward predictable substitutions.
 */
export const passwordSchema = z
  .string()
  .min(10, "Password must be at least 10 characters.")
  .max(72, "Password must be at most 72 characters.")
  .refine((value) => /[a-zA-Z]/.test(value) && /[0-9]/.test(value), {
    message: "Password must contain at least one letter and one number.",
  });

/**
 * Order matters: `.trim()` and `.toLowerCase()` must run *before* `.email()`.
 * Zod applies these in sequence, so validating first would reject an address
 * that was pasted with surrounding whitespace.
 */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required.")
  .email("Enter a valid email address.");

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});

export type SignInInput = z.infer<typeof signInSchema>;

/**
 * Sign-up creates both a user and the organization they will own. A consultancy
 * signing up is always the first member of a brand-new tenant.
 */
export const signUpSchema = z
  .object({
    name: z
      .string()
      .min(2, "Enter your full name.")
      .max(100, "Name must be at most 100 characters.")
      .trim(),
    organizationName: z
      .string()
      .min(2, "Enter your company name.")
      .max(100, "Company name must be at most 100 characters.")
      .trim(),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type SignUpInput = z.infer<typeof signUpSchema>;

export const acceptInvitationSchema = z
  .object({
    token: z.string().min(1),
    name: z.string().min(2, "Enter your full name.").max(100).trim(),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;
