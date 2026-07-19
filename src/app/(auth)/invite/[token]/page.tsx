import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/auth/permissions";

import { AcceptInviteForm } from "@/features/team/components/accept-invite-form";
import { previewInvitation } from "@/features/team/server/invitation.service";

export const metadata: Metadata = {
  title: "Accept your invitation",
  // An invitation link should never be indexed or sent as a referrer.
  robots: { index: false, follow: false },
};

/**
 * Invitation acceptance.
 *
 * A public route — the invitee has no account yet, so the token is the only
 * credential. Every invalid, expired, revoked or already-used token renders
 * the same message, so this page cannot be used to probe which addresses were
 * invited or whether a token was once valid.
 */
export default async function AcceptInvitePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invitation = await previewInvitation(token);

  if (invitation === null) {
    return (
      <Card>
        <CardHeader>
          <CardTitle asChild className="text-xl">
            <h1>This invitation isn&apos;t valid</h1>
          </CardTitle>
          <CardDescription>
            The link may have expired, already been used, or been revoked.
            Invitations are valid for 7 days.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <p className="text-muted-foreground text-sm">
            Ask whoever invited you to send a new link.
          </p>
        </CardContent>

        <CardFooter>
          <Button asChild variant="outline">
            <Link href="/sign-in">Go to sign in</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1>Join {invitation.organizationName}</h1>
        </CardTitle>
        <CardDescription>
          You&apos;ve been invited as {ROLE_LABELS[invitation.role]}. Set a
          password to finish setting up your account.
        </CardDescription>
      </CardHeader>

      <CardContent>
        <AcceptInviteForm token={token} email={invitation.email} />
      </CardContent>
    </Card>
  );
}
