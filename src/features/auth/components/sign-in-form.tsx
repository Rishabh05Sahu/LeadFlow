"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";

import {
  signInSchema,
  type SignInInput,
} from "@/features/auth/schemas/auth.schema";
import { signInAction } from "@/features/auth/server/auth.actions";

/** Maps Auth.js error codes in the query string to readable copy. */
const ERROR_MESSAGES: Record<string, string> = {
  NoAccount:
    "No LeadFlow account is linked to that Google address. Ask your admin for an invitation.",
  AccountInactive: "That account is no longer active. Contact your admin.",
  OAuthAccountNotLinked:
    "That email is already registered with a different sign-in method.",
};

export function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const form = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const errorCode = searchParams.get("error");
  const providerError =
    errorCode === null ? null : (ERROR_MESSAGES[errorCode] ?? null);

  async function onSubmit(values: SignInInput): Promise<void> {
    const result = await signInAction(values);

    if (!result.success) {
      // Field-level errors render inline; anything else is a toast.
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof SignInInput, { message });
          }
        }
        return;
      }

      form.setError("password", { message: result.error });
      return;
    }

    toast.success("Welcome back.");

    const callbackUrl = searchParams.get("callbackUrl");
    // Only same-origin relative paths are honoured, so a crafted callbackUrl
    // cannot turn sign-in into an open redirect.
    const destination =
      callbackUrl !== null && callbackUrl.startsWith("/")
        ? callbackUrl
        : result.data.redirectTo;

    router.push(destination);
    router.refresh();
  }

  const { isSubmitting } = form.formState;

  return (
    <Form {...form}>
      {/* noValidate: Zod owns validation, so the browser's native bubbles do
          not preempt our inline, accessible messages. */}
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-5"
      >
        {providerError !== null && (
          <p
            role="alert"
            className="border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm"
          >
            {providerError}
          </p>
        )}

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
                  autoComplete="email"
                  placeholder="you@consultancy.com"
                  disabled={isSubmitting}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="password"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Password</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="current-password"
                  placeholder="••••••••••"
                  disabled={isSubmitting}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" />}
          {isSubmitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </Form>
  );
}
