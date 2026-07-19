import { format } from "date-fns";
import { PhoneCall } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requirePermission } from "@/server/auth/context";
import { canDialFromApp } from "@/server/telephony/registry";
import { cn } from "@/lib/utils";

import {
  CALL_DIRECTION_LABELS,
  CALL_OUTCOME_CLASSES,
  CALL_OUTCOME_LABELS,
  formatDuration,
} from "@/features/call/constants";
import { callFiltersSchema } from "@/features/call/schemas/call.schema";
import {
  canSeeAllCalls,
  getCallStats,
  listCalls,
} from "@/features/call/server/call.service";

export const metadata: Metadata = {
  title: "Calls",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function CallsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const context = await requirePermission("call:read");

  const raw = await searchParams;
  const parsed = callFiltersSchema.safeParse(raw);
  const filters = parsed.success ? parsed.data : callFiltersSchema.parse({});

  const [result, stats] = await Promise.all([
    listCalls(context, filters),
    getCallStats(context),
  ]);

  const seesAll = canSeeAllCalls(context);

  return (
    <>
      <PageHeader
        title="Calls"
        description={
          seesAll ? "Every call your team has made." : "The calls you've made."
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Calls today" value={String(stats.today)} />
        <Stat
          label="Reached the buyer"
          value={`${stats.connectedToday}`}
          hint={
            stats.today === 0
              ? "No calls yet"
              : `${stats.connectRate}% connect rate`
          }
        />
        <Stat
          label="Callbacks promised"
          value={String(stats.awaitingCallback)}
          hint={
            stats.awaitingCallback > 0 ? "Keep the promise" : "None outstanding"
          }
        />
      </div>

      {!canDialFromApp() && (
        <Card className="mb-6">
          <CardContent className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-muted-foreground text-sm">
              Calls are dialled on your phone and logged here. Connect a voice
              provider to dial from the app and capture recordings
              automatically.
            </p>
          </CardContent>
        </Card>
      )}

      {result.calls.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <PhoneCall className="text-muted-foreground size-6" aria-hidden />
            </div>
            <h2 className="mt-6 font-medium">No calls logged yet</h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              Open a lead and log a call — the outcome schedules the follow-up
              for you.
            </p>
            <Button asChild variant="outline" size="sm" className="mt-6">
              <Link href="/leads">Go to leads</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Call log</caption>
                <thead>
                  <tr className="text-muted-foreground border-b text-left">
                    <th scope="col" className="px-6 py-3 font-medium">
                      Lead
                    </th>
                    <th scope="col" className="px-6 py-3 font-medium">
                      Outcome
                    </th>
                    <th scope="col" className="px-6 py-3 font-medium">
                      Length
                    </th>
                    {seesAll && (
                      <th scope="col" className="px-6 py-3 font-medium">
                        Agent
                      </th>
                    )}
                    <th scope="col" className="px-6 py-3 font-medium">
                      When
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.calls.map((call) => (
                    <tr key={call.id} className="border-b last:border-0">
                      <td className="px-6 py-4">
                        {call.leadId === null ? (
                          <span className="text-muted-foreground">
                            Unmatched number
                          </span>
                        ) : (
                          <Link
                            href={`/leads/${call.leadId}`}
                            className="font-medium hover:underline"
                          >
                            {call.leadName}
                          </Link>
                        )}
                        <span className="text-muted-foreground block text-xs">
                          {CALL_DIRECTION_LABELS[call.direction]}
                          {call.notes !== null && ` · ${call.notes}`}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {call.outcome !== null && (
                          <span
                            className={cn(
                              "inline-flex rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap",
                              CALL_OUTCOME_CLASSES[call.outcome],
                            )}
                          >
                            {CALL_OUTCOME_LABELS[call.outcome]}
                          </span>
                        )}
                      </td>
                      <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                        {formatDuration(call.durationSeconds)}
                      </td>
                      {seesAll && (
                        <td className="text-muted-foreground px-6 py-4">
                          {call.agentName ?? "—"}
                        </td>
                      )}
                      <td className="text-muted-foreground px-6 py-4 whitespace-nowrap">
                        {format(call.startedAt, "d MMM, h:mm a")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <p className="text-muted-foreground mt-4 text-sm">
        {result.total} {result.total === 1 ? "call" : "calls"}
      </p>
    </>
  );
}

function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <p className="text-muted-foreground text-xs">{label}</p>
        <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {value}
        </p>
        {hint !== undefined && (
          <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
        )}
      </CardContent>
    </Card>
  );
}
