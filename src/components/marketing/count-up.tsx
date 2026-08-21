"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";

/**
 * Counts to a number when it first scrolls into view.
 *
 * Eases out rather than running linearly — a figure that decelerates into
 * place reads as arriving, where a linear one reads as a loading spinner.
 */
export function CountUp({
  to,
  suffix = "",
  decimals = 0,
  duration = 1400,
}: {
  to: number;
  suffix?: string;
  decimals?: number;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-60px" });
  const reduced = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    // Nothing to animate towards until it is on screen, and nothing to animate
    // at all when motion is switched off — the final figure is rendered
    // directly in that case rather than set from here.
    if (!inView || reduced === true) {
      return;
    }

    let frame = 0;
    const started = performance.now();

    const tick = (now: number): void => {
      const progress = Math.min(1, (now - started) / duration);
      // Cubic ease-out.
      setValue(to * (1 - Math.pow(1 - progress, 3)));

      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [inView, to, duration, reduced]);

  // Derived rather than stored: with motion off there is no animation to run,
  // and writing the final value from an effect would only cause a second render.
  const shown = reduced === true ? to : value;

  return (
    <span ref={ref} className="tabular-nums">
      {shown.toFixed(decimals)}
      {suffix}
    </span>
  );
}
