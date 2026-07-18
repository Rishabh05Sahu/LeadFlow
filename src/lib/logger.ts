import pino from "pino";

import { env } from "@/config/env";

const isDevelopment = env.NODE_ENV === "development";

/**
 * Application logger.
 *
 * Pretty-printed in development, newline-delimited JSON everywhere else so log
 * aggregators can parse it. Known-sensitive paths are redacted at the logger
 * level rather than trusted to call sites.
 */
export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: [
      "password",
      "passwordHash",
      "token",
      "tokenHash",
      "accessToken",
      "refreshToken",
      "*.password",
      "*.passwordHash",
      "req.headers.authorization",
      "req.headers.cookie",
    ],
    censor: "[redacted]",
  },
  ...(isDevelopment
    ? {
        transport: {
          target: "pino-pretty",
          options: { colorize: true, translateTime: "HH:MM:ss" },
        },
      }
    : {}),
});

/**
 * Returns a logger tagged with a subsystem name, so every line it emits is
 * attributable without repeating the field at each call site.
 *
 * @param name - Subsystem identifier, e.g. `"auth"` or `"lead-service"`.
 */
export function createLogger(name: string): pino.Logger {
  return logger.child({ subsystem: name });
}
