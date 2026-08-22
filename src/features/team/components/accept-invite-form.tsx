"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";

import {
  acceptInviteSchema,
  type AcceptInviteInput,
} from "@/features/team/schemas/team.schema";
import { acceptInviteAction } from "@/features/team/server/team.actions";

interface AcceptInviteFormProps {
  token: string;
  /** Shown read-only: the address is fixed by the invitation, not chosen. */
  email: string;
}

export function AcceptInviteForm({ token, email }: AcceptInviteFormProps) {
  const router = useRouter();

  const form = useForm<AcceptInviteInput>({
    resolver: zodResolver(acceptInviteSchema),
    defaultValues: {
      token,
      name: "",
      password: "",
      confirmPassword: "",
    },
  });

  async function onSubmit(values: AcceptInviteInput): Promise<void> {
    const result = await acceptInviteAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof AcceptInviteInput, { message });
          }
        }
        return;
      }

      toast.error(result.error);
      return;
    }

    // Deliberately not signed in automatically: the account was just created
    // with a password the person chose, and signing in proves they have it.
    toast.success("Your account is ready. Sign in to continue.");
    router.push(`/sign-in?email=${encodeURIComponent(result.data.email)}`);
  }

  const { isSubmitting } = form.formState;

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-5"
      >
        {/* Plain markup, not FormItem/FormLabel: this field is not part of the
            form state, and the Form* primitives require a FormField context. */}
        <div className="grid gap-2">
          <Label htmlFor="invited-email">Email</Label>
          <Input id="invited-email" value={email} readOnly disabled />
          <p className="text-muted-foreground text-sm">
            Set by your invitation and can&apos;t be changed here.
          </p>
        </div>

        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Your name</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="name"
                  placeholder="Anjali Nair"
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
              <FormLabel>Choose a password</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                />
              </FormControl>
              <FormDescription>
                At least 10 characters, including a letter and a number.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="confirmPassword"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Confirm password</FormLabel>
              <FormControl>
                <PasswordInput
                  {...field}
                  autoComplete="new-password"
                  disabled={isSubmitting}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="w-full" disabled={isSubmitting}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" />}
          {isSubmitting ? "Creating your account…" : "Join the team"}
        </Button>
      </form>
    </Form>
  );
}
