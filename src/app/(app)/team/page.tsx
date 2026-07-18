import { UserStatus } from "@prisma/client";
import { formatDistanceToNow } from "date-fns";
import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";

import { listTeamMembers } from "@/features/team/server/team.service";

export const metadata: Metadata = {
  title: "Team",
};

const STATUS_VARIANT: Record<
  UserStatus,
  "default" | "secondary" | "destructive"
> = {
  [UserStatus.ACTIVE]: "default",
  [UserStatus.INVITED]: "secondary",
  [UserStatus.SUSPENDED]: "destructive",
};

const STATUS_LABEL: Record<UserStatus, string> = {
  [UserStatus.ACTIVE]: "Active",
  [UserStatus.INVITED]: "Invited",
  [UserStatus.SUSPENDED]: "Suspended",
};

export default async function TeamPage() {
  // Enforced server-side; hiding the nav item is not what protects this page.
  const context = await requirePermission("user:read");
  const members = await listTeamMembers(context);

  return (
    <>
      <PageHeader
        title="Team"
        description="Everyone with access to your workspace."
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {members.length} {members.length === 1 ? "member" : "members"}
          </CardTitle>
          <CardDescription>
            Invitations and role management arrive with the next release.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Members of your workspace</caption>
              <thead>
                <tr className="text-muted-foreground border-b text-left">
                  <th scope="col" className="px-6 py-3 font-medium">
                    Name
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Role
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Status
                  </th>
                  <th scope="col" className="px-6 py-3 font-medium">
                    Last active
                  </th>
                </tr>
              </thead>
              <tbody>
                {members.map((member) => (
                  <tr key={member.id} className="border-b last:border-0">
                    <td className="px-6 py-4">
                      <span className="block font-medium">
                        {member.name ?? "—"}
                        {member.id === context.userId && (
                          <span className="text-muted-foreground ml-2 text-xs font-normal">
                            You
                          </span>
                        )}
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        {member.email}
                      </span>
                    </td>
                    <td className="px-6 py-4">{ROLE_LABELS[member.role]}</td>
                    <td className="px-6 py-4">
                      <Badge variant={STATUS_VARIANT[member.status]}>
                        {STATUS_LABEL[member.status]}
                      </Badge>
                    </td>
                    <td className="text-muted-foreground px-6 py-4">
                      {member.lastLoginAt === null
                        ? "Never"
                        : `${formatDistanceToNow(member.lastLoginAt)} ago`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
