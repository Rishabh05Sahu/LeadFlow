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
/**
 * Where the action came from, when that is knowable.
 *
 * Reading headers throws outside a request — from the cron sweeper, or a
 * background job. That used to take the whole audit entry down with it, so the
 * actions running unattended, which are precisely the ones worth auditing,
 * wrote nothing at all. An unknown origin is recorded as unknown; it is not a
 * reason to lose the entry.
 */
async function requestOrigin(): Promise<{
  ipAddress: string | null;
  userAgent: string | null;
}> {
  try {
    const requestHeaders = await headers();

    return {
      // `x-forwarded-for` may hold a proxy chain; the client is the first hop.
      ipAddress:
        requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
      userAgent: requestHeaders.get("user-agent"),
    };
  } catch {
    return { ipAddress: null, userAgent: null };
  }
}

export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    const origin = await requestOrigin();

    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorId: entry.actorId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        metadata: entry.metadata,
        ipAddress: origin.ipAddress,
        userAgent: origin.userAgent,
      },
    });
  } catch (error) {
    log.error(
      { err: error, action: entry.action },
      "failed to write audit log",
    );
  }
}
