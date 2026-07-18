import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { hasPermission } from "@/lib/auth/permissions";
import { requirePermission } from "@/server/auth/context";

import { OrganizationForm } from "@/features/organization/components/organization-form";
import { getOrganization } from "@/features/organization/server/organization.service";

export const metadata: Metadata = {
  title: "Settings",
};

export default async function SettingsPage() {
  const context = await requirePermission("settings:read");
  const organization = await getOrganization(context);

  const canEdit = hasPermission(context.role, "settings:update");

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your organization profile."
      />

      {!canEdit && (
        <Alert className="mb-6">
          <AlertDescription>
            You have read-only access to these settings. Ask an admin to make
            changes.
          </AlertDescription>
        </Alert>
      )}

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">Organization</CardTitle>
          <CardDescription>
            Used across the product and on documents you send to buyers.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <OrganizationForm
            canEdit={canEdit}
            defaultValues={{
              name: organization.name,
              email: organization.email ?? undefined,
              phone: organization.phone ?? undefined,
              address: organization.address ?? undefined,
              timezone: organization.timezone,
              currency: organization.currency,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
