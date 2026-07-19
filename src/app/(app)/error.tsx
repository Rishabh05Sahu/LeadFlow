"use client";

import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";

/**
 * Error boundary for the authenticated area.
 *
 * Rendering a permission failure as a calm, explained page rather than a raw
 * error screen. The specific cause is deliberately not shown: React strips the
 * message in production and leaves only a digest, and echoing internal detail
 * to the browser would be wrong even if it were available.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The server already logged the full error; this records the digest so a
    // user's report can be matched to that entry.
    console.error("Application error", error.digest ?? error.message);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="bg-muted rounded-full p-3">
        <ShieldAlert className="text-muted-foreground size-6" aria-hidden />
      </div>

      <h1 className="mt-6 text-xl font-semibold tracking-tight">
        This page isn&apos;t available
      </h1>

      <p className="text-muted-foreground mt-2 max-w-md text-sm">
        You may not have permission to view it, or something went wrong on our
        end. If you think you should have access, ask your workspace admin.
      </p>

      <div className="mt-6 flex gap-3">
        <Button onClick={reset} variant="outline">
          Try again
        </Button>
        <Button asChild>
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>

      {error.digest !== undefined && (
        <p className="text-muted-foreground mt-6 font-mono text-xs">
          Reference: {error.digest}
        </p>
      )}
    </div>
  );
}
