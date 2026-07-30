import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * Validated environment configuration.
 *
 * Importing this module throws at startup if any required variable is missing
 * or malformed, so a misconfigured deployment fails fast rather than at the
 * first request that happens to need the value.
 */
export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),

    /** Pooled connection string. Used by the application at runtime. */
    DATABASE_URL: z.string().url(),
    /** Unpooled connection string. Required by Prisma Migrate. */
    DIRECT_URL: z.string().url(),

    /** Signing secret for session cookies and tokens. */
    AUTH_SECRET: z.string().min(32),

    AUTH_GOOGLE_ID: z.string().min(1).optional(),
    AUTH_GOOGLE_SECRET: z.string().min(1).optional(),

    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),

    /**
     * Vapi voice AI. All four are needed to place a call; omitting them leaves
     * the app in handset-and-log mode, which is a supported state.
     *
     * These are deployment-level rather than per-organization. That is correct
     * for a single-consultancy deployment or a pilot; a multi-tenant rollout
     * needs per-organization credentials held encrypted against the
     * organization, which is a separate piece of work.
     */
    VAPI_API_KEY: z.string().min(1).optional(),
    VAPI_ASSISTANT_ID: z.string().min(1).optional(),
    VAPI_PHONE_NUMBER_ID: z.string().min(1).optional(),
    /** Shared secret Vapi returns on every webhook, so deliveries can be verified. */
    VAPI_WEBHOOK_SECRET: z.string().min(16).optional(),

    /**
     * Authenticates the scheduled jobs route. Without it the route refuses
     * every request, which is the right default: an unauthenticated endpoint
     * that dials buyers is worse than one that never runs.
     */
    CRON_SECRET: z.string().min(16).optional(),
  },

  client: {
    NEXT_PUBLIC_APP_URL: z.string().url(),
  },

  // Next.js only inlines statically-referenced process.env keys, so client and
  // shared variables must be listed explicitly.
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    AUTH_SECRET: process.env.AUTH_SECRET,
    AUTH_GOOGLE_ID: process.env.AUTH_GOOGLE_ID,
    AUTH_GOOGLE_SECRET: process.env.AUTH_GOOGLE_SECRET,
    LOG_LEVEL: process.env.LOG_LEVEL,
    VAPI_API_KEY: process.env.VAPI_API_KEY,
    VAPI_ASSISTANT_ID: process.env.VAPI_ASSISTANT_ID,
    VAPI_PHONE_NUMBER_ID: process.env.VAPI_PHONE_NUMBER_ID,
    VAPI_WEBHOOK_SECRET: process.env.VAPI_WEBHOOK_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  },

  /** Lets `next build` and lint run in CI without production secrets present. */
  skipValidation: process.env.SKIP_ENV_VALIDATION === "true",
  emptyStringAsUndefined: true,
});

/** True when Vapi has everything it needs to place a call. */
export const isVapiEnabled =
  env.VAPI_API_KEY !== undefined &&
  env.VAPI_ASSISTANT_ID !== undefined &&
  env.VAPI_PHONE_NUMBER_ID !== undefined;

/** True when Google OAuth is fully configured; drives conditional provider setup. */
export const isGoogleAuthEnabled =
  env.AUTH_GOOGLE_ID !== undefined && env.AUTH_GOOGLE_SECRET !== undefined;
