"use client";

import { Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

import { placeAiCallAction } from "@/features/call/server/call.actions";

/**
 * Hands a lead to the AI assistant to call.
 *
 * Only rendered when a provider is connected — the server decides that, so the
 * button never appears offering something the deployment cannot do.
 *
 * Returns as soon as the provider accepts. The conversation, transcript and
 * outcome arrive minutes later over the webhook, so this reports "calling"
 * rather than pretending to know how it went.
 */
export function AiCallButton({
  leadId,
  leadName,
}: {
  leadId: string;
  leadName: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function call(): void {
    startTransition(async () => {
      const result = await placeAiCallAction({ leadId });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(`Calling ${leadName}. The transcript will appear here.`);
      router.refresh();
    });
  }

  return (
    <Button onClick={call} disabled={isPending}>
      {isPending ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Sparkles className="size-4" aria-hidden />
      )}
      {isPending ? "Dialling…" : "AI call"}
    </Button>
  );
}
