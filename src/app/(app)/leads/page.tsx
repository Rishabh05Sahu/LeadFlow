import { UserStatus } from "@prisma/client";
import { Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";
import { canDialFromApp } from "@/server/telephony/registry";
import { prisma } from "@/server/db/prisma";

import { StartCampaignDialog } from "@/features/call/components/start-campaign-dialog";
import { countActiveCampaigns } from "@/features/call/server/campaign.service";
import { LeadFilters } from "@/features/lead/components/lead-filters";
import { ImportLeadsDialog } from "@/features/lead/components/import-leads-dialog";
import { LeadFormDialog } from "@/features/lead/components/lead-form-dialog";
import { LeadsTable } from "@/features/lead/components/leads-table";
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
  const canDelete = hasPermission(context.role, "lead:delete");
  const canPurge = hasPermission(context.role, "lead:purge");
  const seesAll = canSeeAllLeads(context);

  // Both must hold: the permission, and a provider that can actually dial.
  const canBulkCall =
    hasPermission(context.role, "call:bulk_place") && canDialFromApp();

  const activeCampaigns = canBulkCall ? await countActiveCampaigns(context) : 0;

  // The calling window, so the start dialog can warn *before* the button that
  // a campaign started now would sit there dialling nobody.
  const org = canBulkCall
    ? await prisma.organization.findUnique({
        where: { id: context.organizationId },
        select: { callingHoursStart: true, callingHoursEnd: true },
      })
    : null;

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
          canCreate || canBulkCall ? (
            <div className="flex flex-wrap items-center gap-2">
              {canBulkCall && result.total > 0 && (
                <StartCampaignDialog
                  filters={filters}
                  total={result.total}
                  callingHours={{
                    start: org?.callingHoursStart ?? 9,
                    end: org?.callingHoursEnd ?? 20,
                  }}
                />
              )}
              {canCreate && (
                <ImportLeadsDialog
                  members={assignableMembers}
                  canAssign={canAssign}
                />
              )}
              {canCreate && (
                <LeadFormDialog
                  members={assignableMembers}
                  canAssign={canAssign}
                />
              )}
            </div>
          ) : undefined
        }
      />

      {activeCampaigns > 0 && (
        <Card className="mb-6">
          <CardContent className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-sm">
              {activeCampaigns === 1
                ? "A campaign is working through a list right now."
                : `${activeCampaigns} campaigns are working through lists right now.`}
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/campaigns">View campaigns</Link>
            </Button>
          </CardContent>
        </Card>
      )}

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
          <LeadsTable
            leads={result.leads}
            seesAll={seesAll}
            canDelete={canDelete}
            canPurge={canPurge}
          />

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
