import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

import { SignInForm } from "@/features/auth/components/sign-in-form";

export const metadata: Metadata = {
  title: "Sign in",
};

function FormFallback() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

export default function SignInPage() {
  return (
    <Card>
      <CardHeader>
        <CardTitle asChild className="text-xl">
          <h1>Sign in</h1>
        </CardTitle>
        <CardDescription>
          Welcome back. Pick up where your pipeline left off.
        </CardDescription>
      </CardHeader>

      <CardContent>
        {/* The form reads search params, so it needs a Suspense boundary. */}
        <Suspense fallback={<FormFallback />}>
          <SignInForm />
        </Suspense>
      </CardContent>

      <CardFooter>
        <p className="text-muted-foreground text-sm">
          New to LeadFlow?{" "}
          <Link
            href="/sign-up"
            className="text-foreground font-medium underline-offset-4 hover:underline"
          >
            Create a workspace
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
