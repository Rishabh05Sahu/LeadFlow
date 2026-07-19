import type { Prisma } from "@prisma/client";
import { headers } from "next/headers";

import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";

const log = createLogger("audit");

export interface AuditEntry {
  organizationId: string;
  /** Null when the actor is the system rather than a user. */
  actorId: string | null;
  /** Dotted verb, e.g. `"organization.updated"`. */
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

/**
 * Records an audited action.
 *
 * Auditing is observational: a failure to write the log must never roll back
 * or fail the business operation that succeeded. Errors are therefore logged
 * and swallowed rather than propagated.
 *
 * Call this *after* the operation it describes has committed.
 */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    const requestHeaders = await headers();

    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        metadata: entry.metadata,
        // `x-forwarded-for` may hold a proxy chain; the client is the first hop.
        ipAddress:
          requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
        userAgent: requestHeaders.get("user-agent"),
      },
    });
  } catch (error) {
    log.error(
      { err: error, action: entry.action },
      "failed to write audit log",
    );
  }
}
