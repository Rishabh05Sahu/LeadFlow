import { UserStatus } from "@prisma/client";
import { formatDistanceToNow } from "date-fns";
import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission } from "@/lib/auth/permissions";
import { formatBudgetRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { requirePermission } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

import { LeadFilters } from "@/features/lead/components/lead-filters";
import { LeadFormDialog } from "@/features/lead/components/lead-form-dialog";
import {
  LEAD_PRIORITY_CLASSES,
  LEAD_PRIORITY_LABELS,
  LEAD_SOURCE_LABELS,
  LEAD_STATUS_CLASSES,
  LEAD_STATUS_LABELS,
} from "@/features/lead/constants";
import { leadFiltersSchema } from "@/features/lead/schemas/lead.schema";
import { canSeeAllLeads } from "@/features/lead/server/lead-scope";
import { listLeads } from "@/features/lead/server/lead.service";

export const metadata: Metadata = {
  title: "Leads",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requirePermission("lead:read");

  const raw = await searchParams;
  // Unparseable filters fall back to defaults rather than erroring: a hand-
  // edited URL should not break the page.
  const parsed = leadFiltersSchema.safeParse(raw);
  const filters = parsed.success ? parsed.data : leadFiltersSchema.parse({});

  const [result, members] = await Promise.all([
    listLeads(context, filters),
    prisma.user.findMany({
      where: {
        organizationId: context.organizationId,
        status: UserStatus.ACTIVE,
        deletedAt: null,
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const canCreate = hasPermission(context.role, "lead:create");
  const canAssign = hasPermission(context.role, "lead:assign");
  const seesAll = canSeeAllLeads(context);

  const assignableMembers = members.map((member) => ({
    id: member.id,
    label: member.name ?? member.email,
  }));

  return (
    <>
      <PageHeader
        title="Leads"
        description={
          seesAll ? "Every buyer in your pipeline." : "Buyers assigned to you."
        }
        action={
          canCreate ? (
            <LeadFormDialog members={assignableMembers} canAssign={canAssign} />
          ) : undefined
        }
      />

      {/* Filters read the query string, so they need a Suspense boundary. */}
      <Suspense fallback={<Skeleton className="mb-6 h-9 w-full" />}>
        <LeadFilters canFilterByAgent={seesAll} />
      </Suspense>

      {result.leads.length === 0 ? (
        <EmptyState
          canCreate={canCreate}
          isFiltered={result.total === 0 && Object.keys(raw).length > 0}
        />
      ) : (
        <>
          <Card>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Leads</caption>
                  <thead>
                    <tr className="text-muted-foreground border-b text-left">
                      <th scope="col" className="px-6 py-3 font-medium">
                        Lead
                      </th>
                      <th scope="col" className="px-6 py-3 font-medium">
                        Budget
                      </th>
                      <th scope="col" className="px-6 py-3 font-medium">
                        Stage
                      </th>
                      <th scope="col" className="px-6 py-3 font-medium">
                        Priority
                      </th>
                      {seesAll && (
                        <th scope="col" className="px-6 py-3 font-medium">
                          Owner
                        </th>
                      )}
                      <th scope="col" className="px-6 py-3 font-medium">
                        Added
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.leads.map((lead) => (
                      <tr
                        key={lead.id}
                        className="hover:bg-muted/40 border-b last:border-0"
                      >
                        <td className="px-6 py-4">
                          <Link
                            href={`/leads/${lead.id}`}
                            className="font-medium hover:underline"
                          >
                            {lead.name}
                          </Link>
                          <span className="text-muted-foreground block text-xs">
                            {lead.phone}
                            {lead.preferredLocation !== null &&
                              ` · ${lead.preferredLocation}`}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          {formatBudgetRange(lead.budgetMin, lead.budgetMax)}
                        </td>
                        <td className="px-6 py-4">
                          <span
                            className={cn(
                              "inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
                              LEAD_STATUS_CLASSES[lead.status],
                            )}
                          >
                            {LEAD_STATUS_LABELS[lead.status]}
                          </span>
                        </td>
                        <td
                          className={cn(
                            "px-6 py-4",
                            LEAD_PRIORITY_CLASSES[lead.priority],
                          )}
                        >
                          {LEAD_PRIORITY_LABELS[lead.priority]}
                        </td>
                        {seesAll && (
                          <td className="text-muted-foreground px-6 py-4">
                            {lead.assignedUserName ?? "Unassigned"}
                          </td>
                        )}
                        <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                          {formatDistanceToNow(lead.createdAt)} ago
                          <span className="block text-xs">
                            {LEAD_SOURCE_LABELS[lead.source]}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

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

function EmptyState({
  canCreate,
  isFiltered,
}: {
  canCreate: boolean;
  isFiltered: boolean;
}) {
  return (
    <Card>
      <CardContent className="flex flex-col items-center py-16 text-center">
        <div className="bg-muted rounded-full p-3">
          <Users className="text-muted-foreground size-6" aria-hidden />
        </div>

        <h2 className="mt-6 font-medium">
          {isFiltered ? "No leads match those filters" : "No leads yet"}
        </h2>
        <p className="text-muted-foreground mt-2 max-w-sm text-sm">
          {isFiltered
            ? "Try widening your search or clearing the filters."
            : canCreate
              ? "Add your first buyer and it will appear here with its full history."
              : "Leads assigned to you will appear here."}
        </p>
      </CardContent>
    </Card>
  );
}

/** Page links that preserve the active filters. */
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
        {total} {total === 1 ? "lead" : "leads"}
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
    return `/leads?${next.toString()}`;
  }

  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex items-center justify-between"
    >
      <p className="text-muted-foreground text-sm">
        Page {page} of {pageCount} · {total} leads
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
