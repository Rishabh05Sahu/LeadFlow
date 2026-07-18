import "dotenv/config";

import { defineConfig, env } from "prisma/config";

/**
 * Prisma CLI configuration.
 *
 * From Prisma 7 the connection URL lives here rather than in `schema.prisma`.
 * Migrations use `DIRECT_URL` — the unpooled Neon endpoint — because running
 * DDL through a connection pooler is unreliable; the application itself
 * connects through the pooled `DATABASE_URL` (see `src/server/db/prisma.ts`).
 *
 * This file is loaded by the CLI in a plain Node process, so it reads
 * `process.env` directly instead of importing the app's validated `env`, which
 * pulls in Next.js-specific modules.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",

  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },

  datasource: {
    url: env("DIRECT_URL"),
  },
});
