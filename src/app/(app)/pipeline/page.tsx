import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";

import { PipelineBoard } from "@/features/lead/components/pipeline-board";
import { canSeeAllLeads } from "@/features/lead/server/lead-scope";
import { getPipeline } from "@/features/lead/server/pipeline.service";

export const metadata: Metadata = {
  title: "Pipeline",
};

export default async function PipelinePage() {
  const context = await requirePermission("lead:read");
  const columns = await getPipeline(context);

  return (
    <>
      <PageHeader
        title="Pipeline"
        description={
          canSeeAllLeads(context)
            ? "Drag a lead to move it through the stages."
            : "Your deals, stage by stage."
        }
      />

      <PipelineBoard
        columns={columns}
        canUpdate={hasPermission(context.role, "lead:update")}
      />
    </>
  );
}
