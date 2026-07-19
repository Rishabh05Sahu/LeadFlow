"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { TaskPriority } from "@prisma/client";
import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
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

import { TASK_PRIORITY_LABELS } from "@/features/task/constants";
import {
  createTaskSchema,
  type CreateTaskInput,
} from "@/features/task/schemas/task.schema";
import {
  createTaskAction,
  updateTaskAction,
} from "@/features/task/server/task.actions";

const NONE = "__none__";

interface TaskFormDialogProps {
  members: readonly { id: string; label: string }[];
  leads: readonly { id: string; name: string }[];
  taskId?: string;
  defaultValues?: Partial<CreateTaskInput>;
  trigger?: ReactNode;
}

const EMPTY: CreateTaskInput = {
  title: "",
  priority: TaskPriority.MEDIUM,
};

/** Converts a `datetime-local` value to a Date, or undefined when cleared. */
function toDate(value: string): Date | undefined {
  if (value === "") {
    return undefined;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** Formats a Date for a `datetime-local` input, in local time. */
function toInputValue(date: Date | undefined): string {
  if (date === undefined) {
    return "";
  }
  // `toISOString` would shift into UTC and show the wrong local time.
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function TaskFormDialog({
  members,
  leads,
  taskId,
  defaultValues,
  trigger,
}: TaskFormDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const isEditing = taskId !== undefined;

  const form = useForm<CreateTaskInput>({
    resolver: zodResolver(createTaskSchema),
    defaultValues: { ...EMPTY, ...defaultValues },
  });

  async function onSubmit(values: CreateTaskInput): Promise<void> {
    const result = isEditing
      ? await updateTaskAction({ ...values, id: taskId })
      : await createTaskAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof CreateTaskInput, { message });
          }
        }
        return;
      }

      toast.error(result.error);
      return;
    }

    toast.success(isEditing ? "Task updated." : "Task added.");
    setIsOpen(false);

    if (!isEditing) {
      form.reset(EMPTY);
    }

    router.refresh();
  }

  const { isSubmitting } = form.formState;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="size-4" aria-hidden />
            Add task
          </Button>
        )}
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit task" : "Add a task"}</DialogTitle>
          <DialogDescription>
            A follow-up somebody owes. Unassigned tasks come to you.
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
                  <FormLabel>What needs doing</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder="Call back about the Whitefield 3BHK"
                      disabled={isSubmitting}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="dueAt"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Due</FormLabel>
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
                    <FormDescription>Optional.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="priority"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Priority</FormLabel>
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
                        {Object.entries(TASK_PRIORITY_LABELS).map(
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
            </div>

            <FormField
              control={form.control}
              name="assignedUserId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Assign to</FormLabel>
                  <Select
                    value={
                      field.value === "" || field.value === undefined
                        ? NONE
                        : field.value
                    }
                    onValueChange={(value) =>
                      field.onChange(value === NONE ? "" : value)
                    }
                    disabled={isSubmitting}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Me" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value={NONE}>Me</SelectItem>
                      {members.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {member.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {leads.length > 0 && (
              <FormField
                control={form.control}
                name="leadId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>About which lead</FormLabel>
                    <Select
                      value={
                        field.value === "" || field.value === undefined
                          ? NONE
                          : field.value
                      }
                      onValueChange={(value) =>
                        field.onChange(value === NONE ? "" : value)
                      }
                      disabled={isSubmitting}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Not about a lead" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value={NONE}>Not about a lead</SelectItem>
                        {leads.map((lead) => (
                          <SelectItem key={lead.id} value={lead.id}>
                            {lead.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes</FormLabel>
                  <FormControl>
                    <textarea
                      {...field}
                      value={field.value ?? ""}
                      rows={3}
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
                {isEditing ? "Save changes" : "Add task"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
