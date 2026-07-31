"use client";

import { LeadPriority } from "@prisma/client";
import { Search, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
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
  LEAD_STATUS_LABELS,
  LEAD_STATUS_ORDER,
} from "@/features/lead/constants";

const ALL = "__all__";

/** Follow-up windows, labelled the way someone picking a calling list reads them. */
const FOLLOW_UP_OPTIONS = [
  { value: "overdue", label: "Follow-up overdue" },
  { value: "today", label: "Follow-up due in 24h" },
  { value: "week", label: "Follow-up due this week" },
] as const;

/**
 * Search and filter controls.
 *
 * State lives in the URL rather than in React state, so a filtered view is
 * shareable, survives a refresh, and lets the server do the filtering — the
 * list is paginated in the database, not in the browser.
 */
export function LeadFilters({
  canFilterByAgent,
}: {
  canFilterByAgent: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  // Debounced: typing should not fire a request per keystroke.
  useEffect(() => {
    const current = searchParams.get("search") ?? "";
    if (search === current) {
      return;
    }

    const timer = window.setTimeout(() => {
      apply("search", search);
    }, 300);

    return () => window.clearTimeout(timer);
    // `apply` is stable for a given pathname/params pair.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function apply(key: string, value: string): void {
    const params = new URLSearchParams(searchParams.toString());

    if (value === "" || value === ALL) {
      params.delete(key);
    } else {
      params.set(key, value);
    }

    // Any filter change invalidates the current page number.
    params.delete("page");

    router.push(`${pathname}?${params.toString()}`);
  }

  const status = searchParams.get("status") ?? ALL;
  const priority = searchParams.get("priority") ?? ALL;
  const followUp = searchParams.get("followUp") ?? ALL;
  const hasFilters =
    search !== "" || status !== ALL || priority !== ALL || canFilterByAgent
      ? searchParams.toString() !== ""
      : false;

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="relative flex-1">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name, phone, email or location"
          className="pl-9"
          aria-label="Search leads"
        />
      </div>

      <Select value={status} onValueChange={(value) => apply("status", value)}>
        <SelectTrigger className="sm:w-48" aria-label="Filter by stage">
          <SelectValue placeholder="All stages" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>All stages</SelectItem>
          {LEAD_STATUS_ORDER.map((value) => (
            <SelectItem key={value} value={value}>
              {LEAD_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={followUp} onValueChange={(value) => apply("followUp", value)}>
        <SelectTrigger className="sm:w-52" aria-label="Filter by follow-up">
          <SelectValue placeholder="Any follow-up" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any follow-up</SelectItem>
          {FOLLOW_UP_OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={priority}
        onValueChange={(value) => apply("priority", value)}
      >
        <SelectTrigger className="sm:w-40" aria-label="Filter by priority">
          <SelectValue placeholder="Any priority" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any priority</SelectItem>
          {Object.values(LeadPriority).map((value) => (
            <SelectItem key={value} value={value}>
              {LEAD_PRIORITY_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {hasFilters && (
        <Button
          variant="ghost"
          onClick={() => {
            setSearch("");
            router.push(pathname);
          }}
        >
          <X className="size-4" aria-hidden />
          Clear
        </Button>
      )}
    </div>
  );
}
