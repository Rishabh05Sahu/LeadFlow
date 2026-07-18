import { handlers } from "@/lib/auth";

/**
 * Auth.js request handlers: sign-in, sign-out, callbacks, CSRF and session
 * endpoints. Runs on the Node runtime because the Prisma adapter and bcrypt
 * are unavailable on the edge.
 */
export const runtime = "nodejs";

export const { GET, POST } = handlers;
