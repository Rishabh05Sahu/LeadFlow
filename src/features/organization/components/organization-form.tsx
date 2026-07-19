"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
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

import {
  updateOrganizationSchema,
  type UpdateOrganizationInput,
} from "@/features/organization/schemas/organization.schema";
import { updateOrganizationAction } from "@/features/organization/server/organization.actions";

interface OrganizationFormProps {
  defaultValues: UpdateOrganizationInput;
  /** When false the form renders read-only; the server enforces this too. */
  canEdit: boolean;
}

export function OrganizationForm({
  defaultValues,
  canEdit,
}: OrganizationFormProps) {
  const form = useForm<UpdateOrganizationInput>({
    resolver: zodResolver(updateOrganizationSchema),
    defaultValues,
  });

  async function onSubmit(values: UpdateOrganizationInput): Promise<void> {
    const result = await updateOrganizationAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof UpdateOrganizationInput, { message });
          }
        }
        return;
      }

      toast.error(result.error);
      return;
    }

    toast.success("Settings saved.");
    // Re-baseline the form so `isDirty` reflects the newly persisted values.
    form.reset(values);
  }

  const { isSubmitting, isDirty } = form.formState;

  return (
    <Form {...form}>
      {/* noValidate: Zod owns validation, so the browser's native bubbles do
          not preempt our inline, accessible messages. */}
      <form
        noValidate
        onSubmit={form.handleSubmit(onSubmit)}
        className="space-y-6"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Company name</FormLabel>
              <FormControl>
                <Input {...field} disabled={!canEdit || isSubmitting} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Contact email</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    type="email"
                    placeholder="hello@consultancy.com"
                    disabled={!canEdit || isSubmitting}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Phone</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    type="tel"
                    placeholder="+91 98765 43210"
                    disabled={!canEdit || isSubmitting}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="address"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Office address</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  value={field.value ?? ""}
                  placeholder="MG Road, Bengaluru"
                  disabled={!canEdit || isSubmitting}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="timezone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Timezone</FormLabel>
                <FormControl>
                  <Input {...field} disabled={!canEdit || isSubmitting} />
                </FormControl>
                <FormDescription>IANA name, e.g. Asia/Kolkata.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="currency"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Currency</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    maxLength={3}
                    disabled={!canEdit || isSubmitting}
                  />
                </FormControl>
                <FormDescription>3-letter code, e.g. INR.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        {canEdit && (
          <Button type="submit" disabled={isSubmitting || !isDirty}>
            {isSubmitting && <Loader2 className="size-4 animate-spin" />}
            {isSubmitting ? "Saving…" : "Save changes"}
          </Button>
        )}
      </form>
    </Form>
  );
}
