import { UserStatus } from "@prisma/client";
import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";

import { leadScope } from "@/features/lead/server/lead-scope";
import { TaskFilters } from "@/features/task/components/task-filters";
import { TaskFormDialog } from "@/features/task/components/task-form-dialog";
import { TaskList } from "@/features/task/components/task-list";
import { taskFiltersSchema } from "@/features/task/schemas/task.schema";
import { canSeeAllTasks, listTasks } from "@/features/task/server/task.service";

export const metadata: Metadata = {
  title: "Tasks",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function TasksPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requirePermission("task:read");

  const raw = await searchParams;
  const parsed = taskFiltersSchema.safeParse(raw);
  const filters = parsed.success ? parsed.data : taskFiltersSchema.parse({});

  const canCreate = hasPermission(context.role, "task:create");

  const [result, members, leads] = await Promise.all([
    listTasks(context, filters),
    canCreate
      ? prisma.user.findMany({
          where: {
            organizationId: context.organizationId,
            status: UserStatus.ACTIVE,
            deletedAt: null,
          },
          select: { id: true, name: true, email: true },
          orderBy: { name: "asc" },
        })
      : Promise.resolve([]),
    // Only leads the caller may see can be attached to a task.
    canCreate
      ? prisma.lead.findMany({
          where: leadScope(context),
          select: { id: true, name: true },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  const seesAll = canSeeAllTasks(context);
  const isFiltered = Object.keys(raw).length > 0;

  const formProps = {
    members: members.map((m) => ({ id: m.id, label: m.name ?? m.email })),
    leads,
  };

  return (
    <>
      <PageHeader
        title="Tasks"
        description={
          seesAll ? "Follow-ups across your team." : "Your follow-ups."
        }
        action={canCreate ? <TaskFormDialog {...formProps} /> : undefined}
      />

      {result.overdueCount > 0 && (
        <Card className="border-red-500/30 bg-red-500/5 mb-6">
          <CardContent className="flex items-center justify-between py-4">
            <p className="text-sm">
              <span className="font-medium text-red-700 dark:text-red-400">
                {result.overdueCount} overdue
              </span>{" "}
              <span className="text-muted-foreground">
                {result.overdueCount === 1 ? "task needs" : "tasks need"}{" "}
                attention.
              </span>
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href="/tasks?due=overdue">Show overdue</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <Suspense fallback={<Skeleton className="mb-6 h-9 w-full" />}>
        <TaskFilters />
      </Suspense>

      {result.tasks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <CheckCircle2
                className="text-muted-foreground size-6"
                aria-hidden
              />
            </div>
            <h2 className="mt-6 font-medium">
              {isFiltered ? "Nothing matches those filters" : "No tasks yet"}
            </h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              {isFiltered
                ? "Try clearing the filters."
                : canCreate
                  ? "Add a follow-up so it doesn't get forgotten."
                  : "Tasks assigned to you will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <TaskList
              tasks={result.tasks}
              canUpdate={hasPermission(context.role, "task:update")}
              canDelete={hasPermission(context.role, "task:delete")}
              showOwner={seesAll}
            />
          </CardContent>
        </Card>
      )}

      {result.pageCount > 1 && (
        <Pagination
          page={result.page}
          pageCount={result.pageCount}
          total={result.total}
          params={raw}
        />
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
  function href(target: number): string {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (typeof value === "string" && key !== "page") {
        next.set(key, value);
      }
    }
    next.set("page", String(target));
    return `/tasks?${next.toString()}`;
  }

  return (
    <nav
      aria-label="Pagination"
      className="mt-4 flex items-center justify-between"
    >
      <p className="text-muted-foreground text-sm">
        Page {page} of {pageCount} · {total} tasks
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
