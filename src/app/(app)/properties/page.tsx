import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission } from "@/lib/auth/permissions";
import { formatRupees } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";

import { PropertyFilters } from "@/features/property/components/property-filters";
import { PropertyFormDialog } from "@/features/property/components/property-form-dialog";
import {
  formatArea,
  PROPERTY_STATUS_CLASSES,
  PROPERTY_STATUS_LABELS,
  PROPERTY_TYPE_LABELS,
} from "@/features/property/constants";
import { propertyFiltersSchema } from "@/features/property/schemas/property.schema";
import { listProjects } from "@/features/property/server/project.service";
import { listProperties } from "@/features/property/server/property.service";

export const metadata: Metadata = {
  title: "Properties",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function PropertiesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requirePermission("property:read");

  const raw = await searchParams;
  // A hand-edited URL falls back to defaults rather than erroring.
  const parsed = propertyFiltersSchema.safeParse(raw);
  const filters = parsed.success
    ? parsed.data
    : propertyFiltersSchema.parse({});

  const [result, projects] = await Promise.all([
    listProperties(context, filters),
    listProjects(context),
  ]);

  const canCreate = hasPermission(context.role, "property:create");
  const isFiltered = Object.keys(raw).length > 0;

  return (
    <>
      <PageHeader
        title="Properties"
        description="Your inventory."
        action={
          canCreate ? (
            <PropertyFormDialog
              projects={projects.map((p) => ({ id: p.id, name: p.name }))}
            />
          ) : undefined
        }
      />

      <Suspense fallback={<Skeleton className="mb-6 h-9 w-full" />}>
        <PropertyFilters
          projects={projects.map((p) => ({ id: p.id, name: p.name }))}
        />
      </Suspense>

      {result.properties.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <Building2 className="text-muted-foreground size-6" aria-hidden />
            </div>
            <h2 className="mt-6 font-medium">
              {isFiltered
                ? "Nothing matches those filters"
                : "No properties yet"}
            </h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              {isFiltered
                ? "Try widening your search or clearing the filters."
                : canCreate
                  ? "Add your inventory so your team can match it to buyers."
                  : "Properties added by your team will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {result.properties.map((property) => (
              <li key={property.id}>
                <Link
                  href={`/properties/${property.id}`}
                  className="focus-visible:ring-ring block h-full rounded-lg focus-visible:ring-2 focus-visible:outline-none"
                >
                  <Card className="h-full overflow-hidden transition-shadow hover:shadow-md">
                    {property.coverImageUrl === null ? (
                      <div
                        aria-hidden
                        className="bg-muted flex h-40 items-center justify-center"
                      >
                        <Building2
                          className="text-muted-foreground/40 size-8"
                          aria-hidden
                        />
                      </div>
                    ) : (
                      // Plain <img>: media is user-supplied from arbitrary
                      // hosts, which next/image cannot optimise without every
                      // domain being whitelisted up front.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={property.coverImageUrl}
                        alt=""
                        className="h-40 w-full object-cover"
                        loading="lazy"
                      />
                    )}

                    <CardContent className="pt-4">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-medium">{property.title}</h2>
                        <span
                          className={cn(
                            "shrink-0 rounded-md px-2 py-1 text-xs font-medium",
                            PROPERTY_STATUS_CLASSES[property.status],
                          )}
                        >
                          {PROPERTY_STATUS_LABELS[property.status]}
                        </span>
                      </div>

                      <p className="text-muted-foreground mt-1 text-xs">
                        {[property.location, property.city]
                          .filter((part) => part !== null)
                          .join(", ") || "Location not set"}
                      </p>

                      <p className="mt-3 text-lg font-semibold tracking-tight">
                        {property.price === null
                          ? "Price on request"
                          : formatRupees(property.price)}
                      </p>

                      <p className="text-muted-foreground mt-1 text-xs">
                        {[
                          PROPERTY_TYPE_LABELS[property.type],
                          property.configuration,
                          property.areaSqft === null
                            ? null
                            : formatArea(property.areaSqft),
                        ]
                          .filter((part) => part !== null && part !== "")
                          .join(" · ")}
                      </p>

                      {property.projectName !== null && (
                        <p className="text-muted-foreground mt-2 text-xs">
                          {property.projectName}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>

          <Pagination
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            params={raw}
          />
        </>
      )}
    </>
  );
}

function Pagination({
  page,
  pageCount,
  total,
  params,
}: {
  page: number;
  pageCount: number;
  total: number;
  params: Record<string, string | string[] | undefined>;
}) {
  if (pageCount <= 1) {
    return (
      <p className="text-muted-foreground mt-4 text-sm">
        {total} {total === 1 ? "property" : "properties"}
      </p>
    );
  }

  function href(target: number): string {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && key !== "page") {
        next.set(key, value);
      }
    }
    next.set("page", String(target));
    return `/properties?${next.toString()}`;
  }

  return (
    <nav
      aria-label="Pagination"
      className="mt-6 flex items-center justify-between"
    >
      <p className="text-muted-foreground text-sm">
        Page {page} of {pageCount} · {total} properties
      </p>
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm" disabled={page <= 1}>
          <Link href={href(Math.max(1, page - 1))} rel="prev">
            Previous
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          size="sm"
          disabled={page >= pageCount}
        >
          <Link href={href(Math.min(pageCount, page + 1))} rel="next">
            Next
          </Link>
        </Button>
      </div>
    </nav>
  );
}
