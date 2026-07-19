"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LeadPriority, LeadSource } from "@prisma/client";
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
import { Form } from "@/components/ui/form";

import {
  LeadFormFields,
  type AssignableMember,
} from "@/features/lead/components/lead-form-fields";
import {
  createLeadSchema,
  type CreateLeadInput,
} from "@/features/lead/schemas/lead.schema";
import {
  createLeadAction,
  updateLeadAction,
} from "@/features/lead/server/lead.actions";

interface LeadFormDialogProps {
  members: readonly AssignableMember[];
  canAssign: boolean;
  /** Present when editing; absent when creating. */
  leadId?: string;
  defaultValues?: Partial<CreateLeadInput>;
  trigger?: ReactNode;
}

const EMPTY: CreateLeadInput = {
  name: "",
  phone: "",
  source: LeadSource.OTHER,
  priority: LeadPriority.MEDIUM,
};

/**
 * Create and edit share one dialog.
 *
 * The fields are identical and the validation rules must not drift between
 * them — two separate forms would inevitably diverge.
 */
export function LeadFormDialog({
  members,
  canAssign,
  leadId,
  defaultValues,
  trigger,
}: LeadFormDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const isEditing = leadId !== undefined;

  const form = useForm<CreateLeadInput>({
    resolver: zodResolver(createLeadSchema),
    defaultValues: { ...EMPTY, ...defaultValues },
  });

  async function onSubmit(values: CreateLeadInput): Promise<void> {
    const result = isEditing
      ? await updateLeadAction({ ...values, id: leadId })
      : await createLeadAction(values);

    if (!result.success) {
      if (result.fieldErrors !== undefined) {
        for (const [field, messages] of Object.entries(result.fieldErrors)) {
          const message = messages[0];
          if (message !== undefined) {
            form.setError(field as keyof CreateLeadInput, { message });
          }
        }
        return;
      }

      toast.error(result.error);
      return;
    }

    toast.success(isEditing ? "Lead updated." : "Lead added.");
    setIsOpen(false);

    if (!isEditing) {
      form.reset(EMPTY);
    }

    router.refresh();
  }

  const { isSubmitting } = form.formState;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        setIsOpen(open);
        if (!open && !isEditing) {
          form.reset(EMPTY);
        }
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="size-4" aria-hidden />
            Add lead
          </Button>
        )}
      </DialogTrigger>

      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit lead" : "Add a lead"}</DialogTitle>
          <DialogDescription>
            Only a name and phone number are required — the rest can be filled
            in as you learn it.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form noValidate onSubmit={form.handleSubmit(onSubmit)}>
            <LeadFormFields
              form={form}
              members={members}
              canAssign={canAssign}
              disabled={isSubmitting}
            />

            <DialogFooter className="mt-6">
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
                {isEditing ? "Save changes" : "Add lead"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
