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

import { CallingSettingsForm } from "@/features/organization/components/calling-settings-form";
import { VoiceIdentityForm } from "@/features/organization/components/voice-identity-form";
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
      <PageHeader title="Settings" description="Your organization profile." />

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

      <Card className="mt-6 max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">Calling</CardTitle>
          <CardDescription>
            When the AI is allowed to phone buyers. This is what decides whether
            a campaign dials now or waits.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <CallingSettingsForm
            canEdit={canEdit}
            timezone={organization.timezone}
            defaultValues={{
              callingHoursStart: organization.callingHoursStart,
              callingHoursEnd: organization.callingHoursEnd,
              autoCallNewLeads: organization.autoCallNewLeads,
            }}
          />
        </CardContent>
      </Card>

      <Card className="mt-6 max-w-2xl">
        <CardHeader>
          <CardTitle className="text-base">Voice</CardTitle>
          <CardDescription>
            Who the assistant says it is, how it sounds, and which number your
            buyers see.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <VoiceIdentityForm
            canEdit={canEdit}
            companyName={organization.name}
            defaultValues={{
              voiceAgentName: organization.voiceAgentName,
              voicePitch: organization.voicePitch,
              voiceLanguage: organization.voiceLanguage,
              voiceProvider: organization.voiceProvider,
              voiceId: organization.voiceId,
              voiceLanguages: organization.voiceLanguages,
              voicePhoneNumberId: organization.voicePhoneNumberId,
              voiceAssistantId: organization.voiceAssistantId,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
