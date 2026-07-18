import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/**
 * Marketing landing page.
 *
 * Intentionally minimal for now — the full sectioned marketing site (problem,
 * solution, previews, testimonials, pricing, FAQ) is a separate piece of work.
 * This exists so the root route is real rather than a framework placeholder.
 */
export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="flex h-16 items-center justify-between px-6 lg:px-10">
        <span className="text-base font-semibold tracking-tight">
          LeadFlow<span className="text-primary"> AI</span>
        </span>

        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </div>
      </header>

      <main className="relative flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,--theme(--color-primary/10%),transparent)]"
        />

        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          Never lose another property lead again.
        </h1>

        <p className="text-muted-foreground mt-6 max-w-2xl text-lg text-pretty">
          AI answers calls, qualifies buyers, books site visits and follows up
          automatically — so your sales team stays focused on closing deals.
        </p>

        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Button asChild size="lg">
            <Link href="/sign-up">
              Create your workspace
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </div>
      </main>

      <footer className="text-muted-foreground border-t px-6 py-6 text-center text-sm lg:px-10">
        © {new Date().getFullYear()} LeadFlow AI
      </footer>
    </div>
  );
}
