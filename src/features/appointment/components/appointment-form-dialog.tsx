"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AppointmentType } from "@prisma/client";
import { Loader2, Plus } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { APPOINTMENT_TYPE_LABELS } from "@/features/appointment/constants";
import {
  createAppointmentSchema,
  type CreateAppointmentInput,
} from "@/features/appointment/schemas/appointment.schema";
import {
  createAppointmentAction,
  updateAppointmentAction,
} from "@/features/appointment/server/appointment.actions";

const NONE = "__none__";

/** Default booking length, in minutes. */
const DEFAULT_DURATION = 60;

interface AppointmentFormDialogProps {
  members: readonly { id: string; label: string }[];
  leads: readonly { id: string; name: string }[];
  properties: readonly { id: string; title: string }[];
  appointmentId?: string;
  defaultValues?: Partial<CreateAppointmentInput>;
  trigger?: ReactNode;
}

function toInputValue(date: Date | undefined): string {
  if (date === undefined) {
    return "";
  }
  // Offsetting keeps `datetime-local` in the user's local time rather than UTC.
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

/** Next round hour, as a sensible default start time. */
function nextHour(): Date {
  const date = new Date();
  date.setMinutes(0, 0, 0);
  date.setHours(date.getHours() + 1);
  return date;
}

export function AppointmentFormDialog({
  members,
  leads,
  properties,
  appointmentId,
  defaultValues,
  trigger,
}: AppointmentFormDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const isEditing = appointmentId !== undefined;

  const start = defaultValues?.startAt ?? nextHour();
  const empty: CreateAppointmentInput = {
    title: "",
    type: AppointmentType.SITE_VISIT,
    startAt: start,
    endAt:
      defaultValues?.endAt ??
      new Date(start.getTime() + DEFAULT_DURATION * 60_000),
  };

  const form = useForm<CreateAppointmentInput>({
    resolver: zodResolver(createAppointmentSchema),
    defaultValues: { ...empty, ...defaultValues },
  });

  async function onSubmit(values: CreateAppointmentInput): Promise<void> {
    const result = isEditing
      ? await updateAppointmentAction({ ...values, id: appointmentId })
      : await createAppointmentAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof CreateAppointmentInput, { message });
          }
        }
        return;
      }

      // A clash is actionable against the time, so it belongs on that field.
      if (result.code === "CONFLICT") {
        form.setError("startAt", { message: result.error });
        return;
      }

      toast.error(result.error);
      return;
    }

    toast.success(isEditing ? "Appointment updated." : "Appointment booked.");
    setIsOpen(false);

    if (!isEditing) {
      form.reset(empty);
    }

    router.refresh();
  }

  const { isSubmitting } = form.formState;
  // `useWatch` rather than `form.watch()`: the latter returns a function React
  // Compiler cannot memoize, so it skips optimising the whole component.
  const type = useWatch({ control: form.control, name: "type" });

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="size-4" aria-hidden />
            Book appointment
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? "Edit appointment" : "Book an appointment"}
          </DialogTitle>
          <DialogDescription>
            Site visits move the lead forward automatically once completed.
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
              name="title"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Title</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Site visit — Prestige Lakeside"
                      disabled={isSubmitting}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Type</FormLabel>
                  <Select
                    value={field.value}
                    onValueChange={field.onChange}
                    disabled={isSubmitting}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {Object.entries(APPOINTMENT_TYPE_LABELS).map(
                        ([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="startAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Starts</FormLabel>
                    <FormControl>
                      <Input
                        type="datetime-local"
                        disabled={isSubmitting}
                        value={toInputValue(field.value)}
                        onChange={(event) => {
                          const next = toDate(event.target.value);
                          field.onChange(next);
                          // Keep the end time after the start without making
                          // the user re-enter it.
                          if (next !== undefined) {
                            const end = form.getValues("endAt");
                            if (end === undefined || end <= next) {
                              form.setValue(
                                "endAt",
                                new Date(
                                  next.getTime() + DEFAULT_DURATION * 60_000,
                                ),
                              );
                            }
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="endAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Ends</FormLabel>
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
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {leads.length > 0 && (
              <PickerField
                form={form}
                name="leadId"
                label="Lead"
                placeholder="No lead"
                options={leads.map((lead) => ({
                  value: lead.id,
                  label: lead.name,
                }))}
                disabled={isSubmitting}
              />
            )}

            {type === AppointmentType.SITE_VISIT && properties.length > 0 && (
              <PickerField
                form={form}
                name="propertyId"
                label="Property"
                placeholder="No property"
                options={properties.map((property) => ({
                  value: property.id,
                  label: property.title,
                }))}
                disabled={isSubmitting}
              />
            )}

            <PickerField
              form={form}
              name="assignedUserId"
              label="Agent"
              placeholder="Me"
              options={members.map((member) => ({
                value: member.id,
                label: member.label,
              }))}
              disabled={isSubmitting}
            />

            {type === AppointmentType.ONLINE_MEETING ? (
              <FormField
                control={form.control}
                name="meetingUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Meeting link</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value ?? ""}
                        placeholder="https://meet.google.com/…"
                        disabled={isSubmitting}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : (
              <FormField
                control={form.control}
                name="location"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Location</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value ?? ""}
                        placeholder="Site gate, Whitefield"
                        disabled={isSubmitting}
                      />
                    </FormControl>
                    <FormDescription>
                      Optional when a property is selected.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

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
                      rows={2}
                      disabled={isSubmitting}
                      className="border-input placeholder:text-muted-foreground focus-visible:ring-ring w-full rounded-md border bg-transparent px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                    />
                  </FormControl>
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
                {isEditing ? "Save changes" : "Book"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/** A select over optional relations, where "" means unset. */
function PickerField({
  form,
  name,
  label,
  placeholder,
  options,
  disabled,
}: {
  form: ReturnType<typeof useForm<CreateAppointmentInput>>;
  name: "leadId" | "propertyId" | "assignedUserId";
  label: string;
  placeholder: string;
  options: readonly { value: string; label: string }[];
  disabled: boolean;
}) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <Select
            value={
              field.value === "" || field.value === undefined
                ? NONE
                : field.value
            }
            onValueChange={(value) =>
              field.onChange(value === NONE ? "" : value)
            }
            disabled={disabled}
          >
            <FormControl>
              <SelectTrigger>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value={NONE}>{placeholder}</SelectItem>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
