"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Re-fetches the page while a campaign is still calling.
 *
 * A campaign advances from a webhook, not from anything the viewer does, so a
 * static page would show a stale count until it was reloaded by hand — and the
 * whole point of watching a campaign is seeing it move. Polls rather than
 * streams: the page is already a server component, and a refresh every few
 * seconds costs one cheap query.
 *
 * Rendered only for campaigns that can still change, so a finished list stops
 * polling instead of asking forever.
 */
export function CampaignLiveRefresh({
  intervalMs = 10_000,
}: {
  intervalMs?: number;
}) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => {
      // Skip while the tab is hidden — nobody is looking, and a backgrounded
      // tab left open overnight should not keep querying.
      if (document.visibilityState === "visible") {
        router.refresh();
      }
    }, intervalMs);

    return () => {
      clearInterval(timer);
    };
  }, [router, intervalMs]);

  return null;
}
