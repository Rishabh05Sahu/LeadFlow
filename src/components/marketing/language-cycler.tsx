"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useState } from "react";

import { LANGUAGE_OPTIONS } from "@/features/call/language-catalogue";

/**
 * The greeting, rotating through every language the product speaks.
 *
 * Reads from the same catalogue the calls do, so this can never advertise a
 * language that was removed, or miss one that was added — a marketing page
 * that drifts from the product is worse than one that says less.
 */
export function LanguageCycler() {
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (reduced === true) {
      return;
    }

    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % LANGUAGE_OPTIONS.length);
    }, 2600);

    return () => {
      clearInterval(timer);
    };
  }, [reduced]);

  const option = LANGUAGE_OPTIONS[index]!;

  // The greeting is a template; nobody wants to read the variable names.
  const spoken = option.greeting
    .replace("{{leadFirstName}}", "Rishabh")
    .replace("{{agentName}}", "Aarti");

  return (
    <div className="flex min-h-[7.5rem] flex-col items-center justify-center gap-3 text-center">
      <AnimatePresence mode="wait">
        <motion.p
          key={option.code}
          initial={reduced === true ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced === true ? undefined : { opacity: 0, y: -12 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-2xl text-lg font-medium text-balance sm:text-2xl"
        >
          {spoken}
        </motion.p>
      </AnimatePresence>

      <p className="text-muted-foreground text-sm">
        {option.label} · {option.nativeLabel}
      </p>
    </div>
  );
}

/** Every language, as a scrolling strip. */
export function LanguageMarquee() {
  // Rendered twice so the track can loop without a visible seam.
  const track = [...LANGUAGE_OPTIONS, ...LANGUAGE_OPTIONS];

  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_12%,#000_88%,transparent)]">
      <div className="animate-marquee flex w-max gap-3">
        {track.map((option, index) => (
          <span
            key={`${option.code}-${String(index)}`}
            className="bg-card text-muted-foreground rounded-full border px-4 py-2 text-sm whitespace-nowrap"
          >
            <span className="text-foreground">{option.nativeLabel}</span>{" "}
            {option.label}
          </span>
        ))}
      </div>
    </div>
  );
}
