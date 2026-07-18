import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Shell for the unauthenticated routes: a centred card on a subtly tinted
 * backdrop, with the marketing site one click away.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center px-4 py-12">
      {/* Decorative wash; hidden from assistive technology. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,--theme(--color-primary/8%),transparent)]"
      />

      <Link
        href="/"
        className="text-foreground mb-8 text-lg font-semibold tracking-tight"
      >
        LeadFlow<span className="text-primary"> AI</span>
      </Link>

      <main className="w-full max-w-md">{children}</main>
    </div>
  );
}
