"use client";

import { Building2, Contact, Layers, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

import { globalSearchAction } from "@/features/lead/server/search.actions";
import type { SearchResults } from "@/features/lead/server/pipeline.service";

const EMPTY: SearchResults = { leads: [], properties: [], projects: [] };

/** Shortest query worth sending; below this the server returns nothing anyway. */
const MIN_QUERY = 2;

/**
 * Global search across leads, properties and projects.
 *
 * Opens with ⌘K / Ctrl-K. Results are fetched from the server rather than
 * filtered client-side, so search covers the whole workspace rather than
 * whatever a page happened to load.
 */
export function GlobalSearch() {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [isPending, startTransition] = useTransition();

  // Guards against an earlier, slower response overwriting a later one.
  const latestQuery = useRef("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setIsOpen((open) => !open);
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    latestQuery.current = trimmed;

    if (trimmed.length < MIN_QUERY) {
      return;
    }

    const timer = window.setTimeout(() => {
      startTransition(async () => {
        const result = await globalSearchAction({ query: trimmed });

        // Ignore a response that arrived after the query moved on.
        if (result.success && latestQuery.current === trimmed) {
          setResults(result.data);
        }
      });
    }, 200);

    return () => window.clearTimeout(timer);
  }, [query]);

  function go(href: string): void {
    // Navigate before closing: closing first unmounts this subtree while the
    // push is still in flight, and the navigation is dropped.
    router.push(href);
    setIsOpen(false);
    setQuery("");
  }

  const trimmedQuery = query.trim();
  // Derived rather than cleared in the effect: whether results should show is
  // a function of the current query, and calling setState in an effect body to
  // blank them would trigger a cascading render.
  const visible = trimmedQuery.length < MIN_QUERY ? EMPTY : results;

  const total =
    visible.leads.length + visible.properties.length + visible.projects.length;

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setIsOpen(true)}
        aria-label="Search"
      >
        <Search className="size-4" aria-hidden />
      </Button>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) {
            setQuery("");
          }
        }}
      >
        <DialogContent className="top-24 max-w-lg translate-y-0 p-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Search</DialogTitle>
            <DialogDescription>
              Search leads, properties and projects.
            </DialogDescription>
          </DialogHeader>

          <div className="border-b p-3">
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search leads, properties, projects…"
              aria-label="Search query"
              className="border-0 shadow-none focus-visible:ring-0"
            />
          </div>

          <div className="max-h-80 overflow-y-auto p-2">
            {trimmedQuery.length < MIN_QUERY ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                Type at least {MIN_QUERY} characters.
              </p>
            ) : isPending && total === 0 ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                Searching…
              </p>
            ) : total === 0 ? (
              <p className="text-muted-foreground px-2 py-6 text-center text-sm">
                Nothing found for “{trimmedQuery}”.
              </p>
            ) : (
              <>
                <Group label="Leads">
                  {visible.leads.map((lead) => (
                    <Result
                      key={lead.id}
                      icon={<Contact className="size-4" aria-hidden />}
                      title={lead.name}
                      subtitle={lead.phone}
                      onSelect={() => go(`/leads/${lead.id}`)}
                    />
                  ))}
                </Group>

                <Group label="Properties">
                  {visible.properties.map((property) => (
                    <Result
                      key={property.id}
                      icon={<Building2 className="size-4" aria-hidden />}
                      title={property.title}
                      subtitle={property.city}
                      onSelect={() => go(`/properties/${property.id}`)}
                    />
                  ))}
                </Group>

                <Group label="Projects">
                  {visible.projects.map((project) => (
                    <Result
                      key={project.id}
                      icon={<Layers className="size-4" aria-hidden />}
                      title={project.name}
                      subtitle={project.city}
                      onSelect={() => go(`/properties?projectId=${project.id}`)}
                    />
                  ))}
                </Group>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Renders nothing when the group is empty, so headings never dangle. */
function Group({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode[];
}) {
  if (children.length === 0) {
    return null;
  }

  return (
    <section className="mb-2">
      <h3 className="text-muted-foreground px-2 py-1 text-xs font-medium">
        {label}
      </h3>
      <ul>{children}</ul>
    </section>
  );
}

function Result({
  icon,
  title,
  subtitle,
  onSelect,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string | null;
  onSelect: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        className="hover:bg-accent focus-visible:bg-accent flex w-full items-center gap-3 rounded-md px-2 py-2 text-left focus-visible:outline-none"
      >
        <span className="text-muted-foreground shrink-0">{icon}</span>
        <span className="min-w-0">
          <span className="block truncate text-sm">{title}</span>
          {subtitle !== null && (
            <span className="text-muted-foreground block truncate text-xs">
              {subtitle}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}
