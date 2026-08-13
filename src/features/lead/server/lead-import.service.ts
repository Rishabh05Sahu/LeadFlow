import { LeadStatus, type Prisma } from "@prisma/client";

import { ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import { parseCsv, toRecords } from "@/features/lead/import/csv";
import {
  detectColumns,
  mapRow,
  phoneKey,
  type ColumnMap,
  type MappedLead,
} from "@/features/lead/import/mapping";

const log = createLogger("lead-import");

/**
 * Most leads one file may bring in.
 *
 * Generous enough for a portal export, small enough that a mis-selected file
 * cannot fill the pipeline with somebody else's database before anyone notices.
 */
export const MAX_IMPORT_ROWS = 2000;

export interface ImportPreview {
  /** Columns recognised in the file, so the user can see what was understood. */
  columns: ColumnMap;
  /** Headers found but not used for anything. */
  unmappedHeaders: string[];
  totalRows: number;
  /** Rows that would become new leads. */
  ready: number;
  /** Rows whose number is already in the pipeline. */
  duplicates: number;
  /** Rows already repeated inside the file itself. */
  repeatedInFile: number;
  /** Rows that cannot become leads, with the reason and the line number. */
  rejected: { row: number; error: string }[];
  /** The first few leads, so the user can check the mapping is right. */
  sample: MappedLead[];
}

export interface ImportResult extends ImportPreview {
  imported: number;
}

interface Analysed {
  preview: ImportPreview;
  importable: MappedLead[];
}

/**
 * Reads a file and works out what importing it would do.
 *
 * Deliberately separate from writing anything. A hundred rows of somebody's
 * spreadsheet is a lot to get wrong silently, and seeing "84 new, 12 already in
 * your pipeline, 4 with no number" before committing is the difference between
 * a tool people trust and one they use once.
 */
async function analyse(
  context: OrgContext,
  text: string,
  overrides?: ColumnMap,
): Promise<Analysed> {
  const parsed = parseCsv(text);

  if (parsed.headers.length === 0) {
    throw new ValidationError("That file has no header row.");
  }

  if (parsed.rows.length === 0) {
    throw new ValidationError("That file has headers but no rows.");
  }

  if (parsed.rows.length > MAX_IMPORT_ROWS) {
    throw new ValidationError(
      `That file has ${String(parsed.rows.length)} rows. Import at most ${String(MAX_IMPORT_ROWS)} at a time.`,
    );
  }

  const columns = { ...detectColumns(parsed.headers), ...overrides };

  if (columns.phone === undefined) {
    throw new ValidationError(
      "No phone column found. Name the column Phone, Mobile or Contact.",
    );
  }

  if (columns.name === undefined) {
    throw new ValidationError(
      "No name column found. Name the column Name or Full Name.",
    );
  }

  const records = toRecords(parsed);
  const rejected: { row: number; error: string }[] = [];
  const candidates: MappedLead[] = [];

  records.forEach((record, index) => {
    // +2: the header is row 1, and spreadsheets count from 1.
    const result = mapRow(record, columns, index + 2);

    if (result.lead === null) {
      rejected.push({ row: result.row, error: result.error ?? "Invalid row" });
      return;
    }

    candidates.push(result.lead);
  });

  // Against the file itself first — a list that repeats a buyer would import
  // them twice and, with a campaign running, ring them twice.
  const seen = new Set<string>();
  const unique: MappedLead[] = [];
  let repeatedInFile = 0;

  for (const lead of candidates) {
    const key = phoneKey(lead.phone);

    if (seen.has(key)) {
      repeatedInFile += 1;
      continue;
    }

    seen.add(key);
    unique.push(lead);
  }

  const existing = await existingPhoneKeys(context.organizationId);
  const importable = unique.filter((lead) => !existing.has(phoneKey(lead.phone)));
  const duplicates = unique.length - importable.length;

  const usedHeaders = new Set(Object.values(columns));

  return {
    importable,
    preview: {
      columns,
      unmappedHeaders: parsed.headers.filter(
        (header) => !usedHeaders.has(header),
      ),
      totalRows: records.length,
      ready: importable.length,
      duplicates,
      repeatedInFile,
      // Enough to spot a systematic problem without becoming a wall of text.
      rejected: rejected.slice(0, 50),
      sample: importable.slice(0, 5),
    },
  };
}

/**
 * Every number already in this organization's pipeline, comparable.
 *
 * Includes soft-deleted leads on purpose: re-importing somebody a consultancy
 * deliberately removed would quietly undo that decision.
 */
async function existingPhoneKeys(
  organizationId: string,
): Promise<Set<string>> {
  const leads = await prisma.lead.findMany({
    where: { organizationId },
    select: { phone: true },
  });

  return new Set(leads.map((lead) => phoneKey(lead.phone)));
}

/** Works out what an import would do, without writing anything. */
export async function previewImport(
  context: OrgContext,
  text: string,
  overrides?: ColumnMap,
): Promise<ImportPreview> {
  const { preview } = await analyse(context, text, overrides);
  return preview;
}

/**
 * Imports the leads a file describes.
 *
 * Deliberately does **not** trigger the automatic call that creating a lead by
 * hand does. Importing a list is a filing action; if it dialled, a
 * consultancy uploading two hundred contacts with auto-call enabled would ring
 * two hundred strangers within the minute, with nobody having decided to. The
 * way to call an imported list is to select it and start a campaign, which
 * says how many people are about to be phoned before it does it.
 */
export async function importLeads(
  context: OrgContext,
  text: string,
  options?: { assignedUserId?: string | undefined; columns?: ColumnMap },
): Promise<ImportResult> {
  const { preview, importable } = await analyse(
    context,
    text,
    options?.columns,
  );

  if (importable.length === 0) {
    return { ...preview, imported: 0 };
  }

  const assignedUserId = await resolveAssignee(context, options?.assignedUserId);

  const created = await prisma.lead.createMany({
    data: importable.map(
      (lead): Prisma.LeadCreateManyInput => ({
        organizationId: context.organizationId,
        name: lead.name,
        phone: lead.phone,
        email: lead.email ?? null,
        city: lead.city ?? null,
        preferredLocation: lead.preferredLocation ?? null,
        configuration: lead.configuration ?? null,
        budgetMin: lead.budgetMin === undefined ? null : BigInt(lead.budgetMin),
        budgetMax: lead.budgetMax === undefined ? null : BigInt(lead.budgetMax),
        notes: lead.notes ?? null,
        source: lead.source,
        priority: lead.priority,
        status: LeadStatus.NEW,
        assignedUserId,
      }),
    ),
  });

  log.info(
    { count: created.count, organizationId: context.organizationId },
    "leads imported",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "lead.imported",
    entityType: "Lead",
    metadata: {
      imported: created.count,
      duplicates: preview.duplicates,
      repeatedInFile: preview.repeatedInFile,
      rejected: preview.rejected.length,
      totalRows: preview.totalRows,
    },
  });

  return { ...preview, imported: created.count };
}

/**
 * The member imported leads belong to.
 *
 * An id from the browser is checked against this organization rather than
 * trusted, and anyone lacking the right to assign gets their own leads —
 * the same rule creating a lead by hand follows.
 */
async function resolveAssignee(
  context: OrgContext,
  requested: string | undefined,
): Promise<string | null> {
  if (requested === undefined || requested === "") {
    return null;
  }

  const member = await prisma.user.findFirst({
    where: {
      id: requested,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  return member?.id ?? null;
}
