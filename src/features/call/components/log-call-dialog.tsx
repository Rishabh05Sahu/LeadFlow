"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CallDirection, CallOutcome } from "@prisma/client";
import { Loader2, Phone, PhoneCall } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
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
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

import { CALL_OUTCOME_LABELS } from "@/features/call/constants";
import { followUpPolicyFor } from "@/features/call/follow-up-policy";
import {
  logCallSchema,
  type LogCallInput,
} from "@/features/call/schemas/call.schema";
import { logCallAction } from "@/features/call/server/call.actions";

interface LogCallDialogProps {
  leadId: string;
  leadName: string;
  leadPhone: string;
  trigger?: ReactNode;
}

/** Outcomes in the order an agent is likely to need them. */
const OUTCOME_ORDER: readonly CallOutcome[] = [
  CallOutcome.CONNECTED,
  CallOutcome.NO_ANSWER,
  CallOutcome.BUSY,
  CallOutcome.VOICEMAIL,
  CallOutcome.CALL_BACK_LATER,
  CallOutcome.NOT_INTERESTED,
  CallOutcome.WRONG_NUMBER,
];

function toInputValue(date: Date | undefined): string {
  if (date === undefined) {
    return "";
  }
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function toDate(value: string): Date | undefined {
  if (value === "") {
    return undefined;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Records what happened on a call.
 *
 * Two clicks in the common case — tap the outcome, tap save. This is filled in
 * seconds after hanging up, usually on a phone, and every extra required field
 * is a reason it does not get filled in at all.
 */
export function LogCallDialog({
  leadId,
  leadName,
  leadPhone,
  trigger,
}: LogCallDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  const form = useForm<LogCallInput>({
    resolver: zodResolver(logCallSchema),
    defaultValues: {
      leadId,
      direction: CallDirection.OUTBOUND,
      outcome: CallOutcome.CONNECTED,
      createFollowUp: false,
    },
  });

  const outcome = useWatch({ control: form.control, name: "outcome" });
  const createFollowUp = useWatch({
    control: form.control,
    name: "createFollowUp",
  });

  const policy = followUpPolicyFor(outcome);

  /** Picking an outcome re-applies its default follow-up decision. */
  function chooseOutcome(next: CallOutcome): void {
    form.setValue("outcome", next);
    form.setValue("createFollowUp", followUpPolicyFor(next).followUpByDefault);
  }

  async function onSubmit(values: LogCallInput): Promise<void> {
    const result = await logCallAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof LogCallInput, { message });
          }
        }
        return;
      }

      toast.error(result.error);
      return;
    }

    toast.success(
      result.data.followUpTaskId === null
        ? "Call logged."
        : "Call logged and follow-up scheduled.",
    );

    setIsOpen(false);
    form.reset({
      leadId,
      direction: CallDirection.OUTBOUND,
      outcome: CallOutcome.CONNECTED,
      createFollowUp: false,
    });
    router.refresh();
  }

  const { isSubmitting } = form.formState;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <PhoneCall className="size-4" aria-hidden />
            Log call
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Log a call with {leadName}</DialogTitle>
          <DialogDescription>
            What happened decides the follow-up.
          </DialogDescription>
        </DialogHeader>

        {/* Dialling happens on the handset; this link is the fastest route to
            it, and the form is waiting when the agent comes back. */}
        <Button asChild variant="secondary" className="w-full">
          <a href={`tel:${leadPhone}`}>
            <Phone className="size-4" aria-hidden />
            Call {leadPhone}
          </a>
        </Button>

        <Form {...form}>
          <form
            noValidate
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-5"
          >
            <FormField
              control={form.control}
              name="direction"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Direction</FormLabel>
                  <div className="flex gap-2">
                    {Object.values(CallDirection).map((value) => (
                      <Button
                        key={value}
                        type="button"
                        variant={field.value === value ? "default" : "outline"}
                        size="sm"
                        disabled={isSubmitting}
                        onClick={() => field.onChange(value)}
                      >
                        {value === CallDirection.OUTBOUND
                          ? "I called them"
                          : "They called me"}
                      </Button>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Plain markup, not FormItem/FormLabel: those require a
                FormField context, and this control writes to the form through
                setValue rather than being registered as a field.

                Buttons rather than a select: this is the one field that must
                be answered, and a grid is one tap instead of three. */}
            <fieldset className="grid gap-2">
              <legend className="mb-2 text-sm leading-none font-medium">
                What happened
              </legend>
              <div className="grid grid-cols-2 gap-2">
                {OUTCOME_ORDER.map((value) => (
                  <Button
                    key={value}
                    type="button"
                    variant={outcome === value ? "default" : "outline"}
                    size="sm"
                    disabled={isSubmitting}
                    aria-pressed={outcome === value}
                    onClick={() => chooseOutcome(value)}
                    className="justify-start"
                  >
                    {CALL_OUTCOME_LABELS[value]}
                  </Button>
                ))}
              </div>
            </fieldset>

            {outcome === CallOutcome.CALL_BACK_LATER && (
              <FormField
                control={form.control}
                name="callBackAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>When do they want the callback?</FormLabel>
                    <FormControl>
                      <Input
                        type="datetime-local"
                        disabled={isSubmitting}
                        value={toInputValue(field.value)}
                        onChange={(event) =>
                          field.onChange(toDate(event.target.value))
                        }
                      />
                    </FormControl>
                    <FormDescription>
                      The follow-up is scheduled for exactly this time.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="durationMinutes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>How long (minutes)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      inputMode="numeric"
                      placeholder="5"
                      disabled={isSubmitting}
                      value={field.value ?? ""}
                      onChange={(event) =>
                        field.onChange(
                          event.target.value === ""
                            ? undefined
                            : Number(event.target.value),
                        )
                      }
                    />
                  </FormControl>
                  <FormDescription>Optional.</FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <textarea
                      {...field}
                      value={field.value ?? ""}
                      rows={3}
                      disabled={isSubmitting}
                      placeholder="What did they say? Budget, timeline, objections."
                      className="border-input placeholder:text-muted-foreground focus-visible:ring-ring w-full rounded-md border bg-transparent px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="createFollowUp"
              render={({ field }) => (
                <FormItem>
                  <div
                    className={cn(
                      "flex items-start gap-3 rounded-md border p-3",
                      createFollowUp && "border-primary/40 bg-primary/5",
                    )}
                  >
                    <FormControl>
                      <input
                        type="checkbox"
                        id="create-follow-up"
                        checked={field.value}
                        disabled={
                          isSubmitting || policy.followUpAfterHours === 0
                        }
                        onChange={(event) =>
                          field.onChange(event.target.checked)
                        }
                        className="border-input accent-primary mt-0.5 size-4 rounded"
                      />
                    </FormControl>
                    <div className="min-w-0">
                      <Label
                        htmlFor="create-follow-up"
                        className="cursor-pointer text-sm font-medium"
                      >
                        Schedule the follow-up
                      </Label>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {policy.followUpAfterHours === 0
                          ? "This outcome doesn't need chasing."
                          : `“${policy.taskTitle}”, due in ${policy.followUpAfterHours} hours.`}
                      </p>
                    </div>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Loader2 className="size-4 animate-spin" />}
                Save call
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
