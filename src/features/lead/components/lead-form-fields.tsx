"use client";

import type { UseFormReturn } from "react-hook-form";

import {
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

import {
  LEAD_PRIORITY_LABELS,
  LEAD_PURPOSE_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_TIMELINE_LABELS,
  PROPERTY_TYPE_LABELS,
} from "@/features/lead/constants";
import type { CreateLeadInput } from "@/features/lead/schemas/lead.schema";

export interface AssignableMember {
  id: string;
  label: string;
}

interface LeadFormFieldsProps {
  // Create and update share every field; the update schema only adds an id, so
  // one set of fields serves both forms.
  form: UseFormReturn<CreateLeadInput>;
  members: readonly AssignableMember[];
  canAssign: boolean;
  disabled: boolean;
}

/** Sentinel for "no selection", since a Select item cannot have an empty value. */
const NONE = "__none__";

/** The shared field set for creating and editing a lead. */
export function LeadFormFields({
  form,
  members,
  canAssign,
  disabled,
}: LeadFormFieldsProps) {
  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <h3 className="text-sm font-medium">Contact</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder="Rohit Malhotra"
                    disabled={disabled}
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
                    type="tel"
                    placeholder="+91 98765 43210"
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  value={field.value ?? ""}
                  type="email"
                  placeholder="rohit@example.com"
                  disabled={disabled}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-medium">Requirement</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="budgetMin"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Budget from</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="8000000"
                    disabled={disabled}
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
                <FormDescription>In rupees. 80 lakh = 8000000.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="budgetMax"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Budget to</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    inputMode="numeric"
                    placeholder="12000000"
                    disabled={disabled}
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
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField
            control={form.control}
            name="preferredLocation"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Preferred location</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    placeholder="Whitefield, Sarjapur Road"
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="city"
            render={({ field }) => (
              <FormItem>
                <FormLabel>City</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    placeholder="Bengaluru"
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <EnumSelect
            form={form}
            name="propertyType"
            label="Property type"
            labels={PROPERTY_TYPE_LABELS}
            disabled={disabled}
          />

          <FormField
            control={form.control}
            name="configuration"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Configuration</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    value={field.value ?? ""}
                    placeholder="3BHK"
                    disabled={disabled}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <EnumSelect
            form={form}
            name="purpose"
            label="Purpose"
            labels={LEAD_PURPOSE_LABELS}
            disabled={disabled}
          />
          <EnumSelect
            form={form}
            name="timeline"
            label="Timeline"
            labels={LEAD_TIMELINE_LABELS}
            disabled={disabled}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h3 className="text-sm font-medium">Tracking</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <EnumSelect
            form={form}
            name="source"
            label="Source"
            labels={LEAD_SOURCE_LABELS}
            disabled={disabled}
            required
          />
          <EnumSelect
            form={form}
            name="priority"
            label="Priority"
            labels={LEAD_PRIORITY_LABELS}
            disabled={disabled}
            required
          />
        </div>

        {canAssign && (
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
                  disabled={disabled}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Unassigned" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value={NONE}>Unassigned</SelectItem>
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
                  rows={3}
                  disabled={disabled}
                  placeholder="What did they say? Anything the next person should know."
                  className="border-input bg-transparent placeholder:text-muted-foreground focus-visible:ring-ring w-full rounded-md border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </section>
    </div>
  );
}

/** A select bound to an optional enum field, with a "not set" option. */
function EnumSelect<TName extends keyof CreateLeadInput & string>({
  form,
  name,
  label,
  labels,
  disabled,
  required = false,
}: {
  form: UseFormReturn<CreateLeadInput>;
  name: TName;
  label: string;
  labels: Record<string, string>;
  disabled: boolean;
  required?: boolean;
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
              typeof field.value === "string" && field.value !== ""
                ? field.value
                : NONE
            }
            onValueChange={(value) =>
              field.onChange(value === NONE ? undefined : value)
            }
            disabled={disabled}
          >
            <FormControl>
              <SelectTrigger>
                <SelectValue placeholder="Not set" />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              {!required && <SelectItem value={NONE}>Not set</SelectItem>}
              {Object.entries(labels).map(([value, text]) => (
                <SelectItem key={value} value={value}>
                  {text}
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
