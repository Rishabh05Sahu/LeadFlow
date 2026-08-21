"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A card that lights up where the cursor is.
 *
 * The position is written straight to CSS custom properties rather than held
 * in React state — this fires on every pointer move, and re-rendering a tree
 * at that rate is how a page starts to feel heavy.
 */
export function Spotlight({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      onPointerMove={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty(
          "--spot-x",
          `${String(event.clientX - bounds.left)}px`,
        );
        event.currentTarget.style.setProperty(
          "--spot-y",
          `${String(event.clientY - bounds.top)}px`,
        );
      }}
      className={cn(
        "spotlight-card bg-card rounded-2xl border p-6 transition-transform duration-300 hover:-translate-y-1",
        className,
      )}
    >
      {children}
    </div>
  );
}
