"use client";

import { PropertyStatus, PropertyType } from "@prisma/client";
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
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
} from "@/features/property/constants";

const ALL = "__all__";

/**
 * Inventory filters.
 *
 * State lives in the URL so a filtered view is shareable — "here's everything
 * under 1 crore in Whitefield" is a link a manager sends an agent.
 */
export function PropertyFilters({
  projects,
}: {
  projects: readonly { id: string; name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");

  useEffect(() => {
    const current = searchParams.get("search") ?? "";
    if (search === current) {
      return;
    }

    const timer = window.setTimeout(() => apply("search", search), 300);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  function apply(key: string, value: string): void {
    const params = new URLSearchParams(searchParams.toString());

    if (value === "" || value === ALL) {
      params.delete(key);
    } else {
      params.set(key, value);
    }

    params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  }

  const hasFilters = searchParams.toString() !== "";

  return (
    <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="relative flex-1">
        <Search
          className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          aria-hidden
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by title, builder, locality or project"
          className="pl-9"
          aria-label="Search properties"
        />
      </div>

      <Select
        value={searchParams.get("type") ?? ALL}
        onValueChange={(value) => apply("type", value)}
      >
        <SelectTrigger className="lg:w-40" aria-label="Filter by type">
          <SelectValue placeholder="Any type" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any type</SelectItem>
          {Object.values(PropertyType).map((value) => (
            <SelectItem key={value} value={value}>
              {PROPERTY_TYPE_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={searchParams.get("status") ?? ALL}
        onValueChange={(value) => apply("status", value)}
      >
        <SelectTrigger className="lg:w-40" aria-label="Filter by status">
          <SelectValue placeholder="Any status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any status</SelectItem>
          {Object.values(PropertyStatus).map((value) => (
            <SelectItem key={value} value={value}>
              {PROPERTY_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {projects.length > 0 && (
        <Select
          value={searchParams.get("projectId") ?? ALL}
          onValueChange={(value) => apply("projectId", value)}
        >
          <SelectTrigger className="lg:w-48" aria-label="Filter by project">
            <SelectValue placeholder="Any project" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Any project</SelectItem>
            {projects.map((project) => (
              <SelectItem key={project.id} value={project.id}>
                {project.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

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
