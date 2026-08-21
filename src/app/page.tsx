import {
  ArrowRight,
  CalendarCheck,
  Clock,
  FileSpreadsheet,
  Languages,
  ListChecks,
  Mic,
  PhoneCall,
  Repeat,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { CountUp } from "@/components/marketing/count-up";
import { HeroCall } from "@/components/marketing/hero-call";
import {
  LanguageCycler,
  LanguageMarquee,
} from "@/components/marketing/language-cycler";
import { Reveal } from "@/components/marketing/reveal";
import { Spotlight } from "@/components/marketing/spotlight";
import { LANGUAGE_OPTIONS } from "@/features/call/language-catalogue";

export const metadata: Metadata = {
  title: "LeadFlow AI — the AI that calls your property leads",
  description:
    "An AI sales agent that phones every enquiry in minutes, qualifies them in their own language, books site visits and never forgets a follow-up.",
};

/**
 * Marketing landing page.
 *
 * Built around a demonstration rather than adjectives: the hero is a real call
 * playing out, and the language section reads from the same catalogue the
 * calls do. Everything claimed here is something the product actually does —
 * there are no borrowed logos and no invented customer counts, because the one
 * thing a page like this cannot survive is a buyer discovering the first thing
 * they read was untrue.
 */
export default function HomePage() {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        <Hero />
        <Capabilities />
        <Problem />
        <HowItWorks />
        <Features />
        <LanguageSection />
        <ClosingCta />
      </main>

      <SiteFooter />
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="bg-background/70 sticky top-0 z-50 border-b backdrop-blur-xl">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
        <Link href="/" className="text-base font-semibold tracking-tight">
          LeadFlow<span className="text-muted-foreground"> AI</span>
        </Link>

        <nav className="text-muted-foreground hidden items-center gap-7 text-sm md:flex">
          <a href="#how" className="hover:text-foreground transition-colors">
            How it works
          </a>
          <a href="#features" className="hover:text-foreground transition-colors">
            Features
          </a>
          <a href="#languages" className="hover:text-foreground transition-colors">
            Languages
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/sign-up">Get started</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden px-6 pt-16 pb-20 sm:pt-24">
      {/* Background: a masked grid, two drifting aurora blobs and a slow ring.
          All decorative, all switched off under reduced motion. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <div className="hero-grid absolute inset-0 opacity-60" />
        <div className="animate-aurora absolute -top-40 left-1/4 size-[34rem] rounded-full bg-emerald-500/20 blur-[120px]" />
        <div
          className="animate-aurora absolute -top-24 right-1/4 size-[30rem] rounded-full bg-sky-500/20 blur-[120px]"
          style={{ animationDelay: "-7s" }}
        />
        <div className="animate-slow-spin border-foreground/5 absolute -top-[28rem] left-1/2 size-[60rem] -translate-x-1/2 rounded-full border" />
      </div>

      <div className="mx-auto grid w-full max-w-6xl items-center gap-14 lg:grid-cols-[1.05fr_1fr]">
        <div>
          <Reveal>
            <span className="bg-card/70 text-muted-foreground inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs backdrop-blur">
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500/70" />
                <span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
              </span>
              Live on calls in {LANGUAGE_OPTIONS.length} languages
            </span>
          </Reveal>

          <Reveal delay={0.06}>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
              Your leads get a call in{" "}
              <span className="animate-shimmer bg-[linear-gradient(110deg,var(--color-foreground),45%,var(--color-muted-foreground),55%,var(--color-foreground))] bg-clip-text text-transparent">
                two minutes
              </span>
              , not two days.
            </h1>
          </Reveal>

          <Reveal delay={0.12}>
            <p className="text-muted-foreground mt-6 max-w-xl text-lg text-pretty">
              An AI sales agent that phones every enquiry, qualifies them in
              their own language, reads out real inventory, books the site
              visit — and writes it all back to the lead before hanging up.
            </p>
          </Reveal>

          <Reveal delay={0.18}>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="group">
                <Link href="/sign-up">
                  Create your workspace
                  <ArrowRight
                    className="size-4 transition-transform group-hover:translate-x-1"
                    aria-hidden
                  />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#how">See how it works</a>
              </Button>
            </div>
          </Reveal>

          <Reveal delay={0.24}>
            <p className="text-muted-foreground mt-6 text-xs">
              No card required · Set up in minutes · Your numbers, your voice
            </p>
          </Reveal>
        </div>

        <Reveal delay={0.1} y={32}>
          <div className="animate-float">
            <HeroCall />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/** Figures that are product capabilities, not borrowed social proof. */
function Capabilities() {
  return (
    <section className="border-y">
      <div className="mx-auto grid w-full max-w-6xl grid-cols-2 divide-x divide-y md:grid-cols-4 md:divide-y-0">
        {[
          {
            value: <CountUp to={LANGUAGE_OPTIONS.length} />,
            label: "Languages spoken",
          },
          {
            value: (
              <>
                <CountUp to={0.4} decimals={1} />s
              </>
            ),
            label: "Before she answers",
          },
          {
            value: (
              <>
                <CountUp to={10} />×
              </>
            ),
            label: "Calls at once",
          },
          { value: "24/7", label: "Never misses an enquiry" },
        ].map((stat, index) => (
          <Reveal key={index} delay={index * 0.06}>
            <div className="px-6 py-8 text-center">
              <p className="text-3xl font-semibold tracking-tight sm:text-4xl">
                {stat.value}
              </p>
              <p className="text-muted-foreground mt-1 text-sm">{stat.label}</p>
            </div>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Problem() {
  return (
    <section className="px-6 py-24">
      <div className="mx-auto w-full max-w-3xl text-center">
        <Reveal>
          <p className="text-muted-foreground text-sm font-medium">
            The problem
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            A lead that waits an hour has already called someone else.
          </h2>
          <p className="text-muted-foreground mt-5 text-lg text-pretty">
            Enquiries arrive at midnight, on Sundays, while your team is on
            site. By the time anyone dials, the buyer has moved on — and the
            follow-up that was promised gets written on a notepad and lost.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {[
            { icon: Clock, text: "Enquiry at 11pm sits until morning" },
            { icon: PhoneCall, text: "Three attempts, nobody logs them" },
            { icon: ListChecks, text: "The callback nobody remembers" },
          ].map((item, index) => (
            <Reveal key={index} delay={index * 0.08}>
              <div className="bg-card h-full rounded-2xl border p-5 text-left">
                <item.icon className="text-muted-foreground size-5" aria-hidden />
                <p className="mt-3 text-sm">{item.text}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    {
      icon: FileSpreadsheet,
      title: "Bring your leads",
      body: "Import a spreadsheet, or let enquiries land straight in. Duplicates are matched by number, so nobody is called twice.",
    },
    {
      icon: Mic,
      title: "She calls them",
      body: "Within minutes, in their language. She qualifies budget, area and timeline, searches your live inventory and reads back real options.",
    },
    {
      icon: CalendarCheck,
      title: "You get a diary",
      body: "Site visits booked on the call. Transcripts, outcomes and the next follow-up written to the lead automatically.",
    },
  ];

  return (
    <section id="how" className="scroll-mt-20 border-t px-6 py-24">
      <div className="mx-auto w-full max-w-6xl">
        <Reveal>
          <p className="text-muted-foreground text-sm font-medium">
            How it works
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Three steps, and then it runs without you.
          </h2>
        </Reveal>

        <div className="relative mt-14 grid gap-6 md:grid-cols-3">
          {/* The line joining the steps, on wide screens only. */}
          <div
            aria-hidden
            className="via-border absolute top-9 right-[16%] left-[16%] hidden h-px bg-gradient-to-r from-transparent to-transparent md:block"
          />

          {steps.map((step, index) => (
            <Reveal key={step.title} delay={index * 0.12}>
              <div className="relative text-center">
                <div className="bg-card relative z-10 mx-auto flex size-18 items-center justify-center rounded-2xl border shadow-sm">
                  <step.icon className="size-7" aria-hidden />
                </div>
                <p className="text-muted-foreground mt-5 text-xs font-medium">
                  Step {index + 1}
                </p>
                <h3 className="mt-1 text-lg font-medium">{step.title}</h3>
                <p className="text-muted-foreground mx-auto mt-2 max-w-xs text-sm text-pretty">
                  {step.body}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="scroll-mt-20 border-t px-6 py-24">
      <div className="mx-auto w-full max-w-6xl">
        <Reveal>
          <p className="text-muted-foreground text-sm font-medium">
            What it does
          </p>
          <h2 className="mt-3 max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            A sales floor that works while yours is asleep.
          </h2>
        </Reveal>

        <div className="mt-14 grid gap-4 md:grid-cols-3">
          <Reveal className="md:col-span-2">
            <Spotlight className="h-full">
              <PhoneCall className="size-5" aria-hidden />
              <h3 className="mt-4 text-lg font-medium">
                Call a whole list, a few at a time
              </h3>
              <p className="text-muted-foreground mt-2 max-w-lg text-sm text-pretty">
                Filter your leads, press call, and she works down them —
                pausing outside your calling hours, resuming when the window
                opens, and telling you plainly how far she has got.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                {["Pause anytime", "Calling hours respected", "Live progress"].map(
                  (chip) => (
                    <span
                      key={chip}
                      className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-xs"
                    >
                      {chip}
                    </span>
                  ),
                )}
              </div>
            </Spotlight>
          </Reveal>

          <Reveal delay={0.06}>
            <Spotlight className="h-full">
              <Repeat className="size-5" aria-hidden />
              <h3 className="mt-4 text-lg font-medium">Follow-ups that happen</h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">
                Every outcome schedules the next step — a no-answer chased in
                four hours, a promised callback kept to the minute.
              </p>
            </Spotlight>
          </Reveal>

          <Reveal delay={0.12}>
            <Spotlight className="h-full">
              <Sparkles className="size-5" aria-hidden />
              <h3 className="mt-4 text-lg font-medium">She remembers</h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">
                The second call opens where the first left off. No buyer is
                asked their budget twice.
              </p>
            </Spotlight>
          </Reveal>

          <Reveal delay={0.18}>
            <Spotlight className="h-full">
              <Mic className="size-5" aria-hidden />
              <h3 className="mt-4 text-lg font-medium">
                Every call, on the record
              </h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">
                Recording, transcript and a summary on the lead — so you can
                hear exactly what a buyer was told.
              </p>
            </Spotlight>
          </Reveal>

          <Reveal delay={0.24}>
            <Spotlight className="h-full">
              <ShieldCheck className="size-5" aria-hidden />
              <h3 className="mt-4 text-lg font-medium">Roles that hold</h3>
              <p className="text-muted-foreground mt-2 text-sm text-pretty">
                Executives see their own book. Managers see the floor. Only
                admins can spend on a campaign.
              </p>
            </Spotlight>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function LanguageSection() {
  return (
    <section
      id="languages"
      className="relative scroll-mt-20 overflow-hidden border-t px-6 py-24"
    >
      <div
        aria-hidden
        className="animate-aurora pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[36rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-500/10 blur-[130px]"
      />

      <div className="mx-auto w-full max-w-4xl">
        <Reveal>
          <div className="text-center">
            <p className="text-muted-foreground flex items-center justify-center gap-2 text-sm font-medium">
              <Languages className="size-4" aria-hidden />
              Languages
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              She greets them in the language they think in.
            </h2>
          </div>
        </Reveal>

        <Reveal delay={0.1}>
          <div className="bg-card/60 mt-12 rounded-3xl border p-8 backdrop-blur">
            <LanguageCycler />
          </div>
        </Reveal>

        <Reveal delay={0.16}>
          <div className="mt-8">
            <LanguageMarquee />
          </div>
        </Reveal>

        <Reveal delay={0.2}>
          <p className="text-muted-foreground mt-8 text-center text-sm text-pretty">
            Pick one and every call is held to it — she asks a buyer who
            answers in another to switch, and carries on regardless.
          </p>
        </Reveal>
      </div>
    </section>
  );
}

function ClosingCta() {
  return (
    <section className="px-6 py-24">
      <Reveal>
        <div className="relative mx-auto w-full max-w-5xl overflow-hidden rounded-3xl border px-6 py-20 text-center">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div className="animate-aurora absolute -top-32 left-1/3 size-[26rem] rounded-full bg-emerald-500/20 blur-[110px]" />
            <div
              className="animate-aurora absolute -bottom-32 right-1/3 size-[26rem] rounded-full bg-sky-500/20 blur-[110px]"
              style={{ animationDelay: "-9s" }}
            />
          </div>

          <h2 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight text-balance sm:text-5xl">
            Every enquiry called back. Today.
          </h2>
          <p className="text-muted-foreground mx-auto mt-5 max-w-xl text-lg text-pretty">
            Set up your workspace, import your leads, and let her make the first
            call before your team finishes their tea.
          </p>

          <div className="mt-10 flex flex-col justify-center gap-3 sm:flex-row">
            <Button asChild size="lg" className="group">
              <Link href="/sign-up">
                Get started free
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="text-muted-foreground mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm sm:flex-row">
        <span className="text-foreground font-semibold tracking-tight">
          LeadFlow<span className="text-muted-foreground"> AI</span>
        </span>
        <span>© {new Date().getFullYear()} LeadFlow AI</span>
      </div>
    </footer>
  );
}
