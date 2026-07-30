import { NextResponse } from "next/server";

import { isAppError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { requirePermission } from "@/server/auth/context";
import { getRecordingUrl } from "@/features/call/server/call.service";

const log = createLogger("call-recording");

/** Prisma is unavailable on the edge. */
export const runtime = "nodejs";

/** A signed URL must never be cached — it expires. */
export const dynamic = "force-dynamic";

/**
 * Plays back a call recording.
 *
 * Exists because the provider's stored recording URL is a private bucket path
 * that answers "Authorization" instead of audio. The playable form is signed
 * and short-lived, so it is fetched per request and redirected to, rather than
 * saved once and left to expire.
 *
 * Going through the app rather than putting the provider's URL in the page has
 * a second benefit that matters more: a recording is a buyer's conversation.
 * This checks the session and the caller's scope every time, so a link cannot
 * be forwarded to someone who was never allowed to listen.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await params;

  try {
    const context = await requirePermission("call:read");
    const url = await getRecordingUrl(context, id);

    // Redirect rather than proxy the bytes: the audio element follows it, and
    // streaming megabytes of WAV through a serverless function to no benefit
    // is how a page gets slow and a bill gets large.
    return NextResponse.redirect(url, { status: 307 });
  } catch (error) {
    if (isAppError(error)) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    }

    log.error({ err: error, callId: id }, "failed to resolve a recording");
    return NextResponse.json({ error: "Unavailable" }, { status: 500 });
  }
}
