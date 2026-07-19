import { format } from "date-fns";
import { Layers } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";

import { ProjectFormDialog } from "@/features/property/components/project-form-dialog";
import { PROJECT_STATUS_LABELS } from "@/features/property/constants";
import { listProjects } from "@/features/property/server/project.service";

export const metadata: Metadata = {
  title: "Projects",
};

export default async function ProjectsPage() {
  const context = await requirePermission("property:read");
  const projects = await listProjects(context);

  const canCreate = hasPermission(context.role, "property:create");
  const canUpdate = hasPermission(context.role, "property:update");

  return (
    <>
      <PageHeader
        title="Projects"
        description="Developments you sell units in."
        action={canCreate ? <ProjectFormDialog /> : undefined}
      />

      {projects.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-16 text-center">
            <div className="bg-muted rounded-full p-3">
              <Layers className="text-muted-foreground size-6" aria-hidden />
            </div>
            <h2 className="mt-6 font-medium">No projects yet</h2>
            <p className="text-muted-foreground mt-2 max-w-sm text-sm">
              {canCreate
                ? "Group your inventory by development. Resale flats and plots can stay standalone."
                : "Projects added by your team will appear here."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Projects</caption>
                <thead>
                  <tr className="text-muted-foreground border-b text-left">
                    <th scope="col" className="px-6 py-3 font-medium">
                      Project
                    </th>
                    <th scope="col" className="px-6 py-3 font-medium">
                      Status
                    </th>
                    <th scope="col" className="px-6 py-3 font-medium">
                      Units
                    </th>
                    <th scope="col" className="px-6 py-3 font-medium">
                      Possession
                    </th>
                    {canUpdate && (
                      <th scope="col" className="px-6 py-3">
                        <span className="sr-only">Actions</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {projects.map((project) => (
                    <tr key={project.id} className="border-b last:border-0">
                      <td className="px-6 py-4">
                        <span className="block font-medium">
                          {project.name}
                        </span>
                        <span className="text-muted-foreground block text-xs">
                          {[project.builder, project.location, project.city]
                            .filter((part) => part !== null)
                            .join(" · ") || "No details yet"}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="secondary">
                          {PROJECT_STATUS_LABELS[project.status]}
                        </Badge>
                      </td>
                      <td className="px-6 py-4">
                        {project.propertyCount === 0 ? (
                          <span className="text-muted-foreground">None</span>
                        ) : (
                          <Link
                            href={`/properties?projectId=${project.id}`}
                            className="hover:underline"
                          >
                            {project.propertyCount}
                          </Link>
                        )}
                      </td>
                      <td className="text-muted-foreground px-6 py-4">
                        {project.possessionDate === null
                          ? "—"
                          : format(project.possessionDate, "MMM yyyy")}
                      </td>
                      {canUpdate && (
                        <td className="px-6 py-4 text-right">
                          <ProjectFormDialog
                            projectId={project.id}
                            defaultValues={{
                              name: project.name,
                              builder: project.builder ?? undefined,
                              location: project.location ?? undefined,
                              city: project.city ?? undefined,
                              status: project.status,
                            }}
                            trigger={
                              <button
                                type="button"
                                className="text-muted-foreground hover:text-foreground text-sm"
                              >
                                Edit
                              </button>
                            }
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  );
}
