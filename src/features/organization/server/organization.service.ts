import { UserStatus } from "@prisma/client";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { prisma } from "@/server/db/prisma";
import type { OrgContext } from "@/server/auth/context";
import { recordAudit } from "@/server/services/audit.service";

import type {
  UpdateCallingSettingsInput,
  UpdateOrganizationInput,
  UpdateVoiceIdentityInput,
} from "@/features/organization/schemas/organization.schema";
import { parseLanguageList } from "@/features/organization/schemas/organization.schema";
import { AUTO_LANGUAGE } from "@/features/call/language-policy";

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  timezone: string;
  currency: string;
  /** Start of the window the AI may call in, inclusive, in `timezone`. */
  callingHoursStart: number;
  /** End of that window, exclusive. */
  callingHoursEnd: number;
  autoCallNewLeads: boolean;
  /** How this consultancy sounds and which number it calls from. */
  voiceAgentName: string | null;
  voicePitch: string | null;
  voiceProvider: string | null;
  voiceId: string | null;
  voiceLanguages: string[];
  voiceLanguage: string | null;
  voicePhoneNumberId: string | null;
  voiceAssistantId: string | null;
  subscriptionPlan: string;
  subscriptionStatus: string;
  memberCount: number;
  createdAt: Date;
}

/**
 * Loads the caller's organization.
 *
 * The id comes from {@link OrgContext} — resolved from the session server-side —
 * never from request input, so this cannot be pointed at another tenant.
 *
 * @throws {NotFoundError} when the organization has been deleted.
 */
export async function getOrganization(
  context: OrgContext,
): Promise<OrganizationSummary> {
  const organization = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      slug: true,
      email: true,
      phone: true,
      address: true,
      timezone: true,
      currency: true,
      callingHoursStart: true,
      callingHoursEnd: true,
      autoCallNewLeads: true,
      voiceAgentName: true,
      voicePitch: true,
      voiceProvider: true,
      voiceId: true,
      voiceLanguages: true,
      voiceLanguage: true,
      voicePhoneNumberId: true,
      voiceAssistantId: true,
      subscriptionPlan: true,
      subscriptionStatus: true,
      createdAt: true,
      _count: {
        select: {
          users: { where: { deletedAt: null, status: UserStatus.ACTIVE } },
        },
      },
    },
  });

  if (organization === null) {
    throw new NotFoundError("Organization");
  }

  const { _count, ...rest } = organization;

  return { ...rest, memberCount: _count.users };
}

/**
 * Updates the caller's organization profile.
 *
 * The slug is deliberately not updatable here: it appears in URLs and in
 * future tenant-scoped links, so changing it is a migration rather than an
 * edit.
 */
export async function updateOrganization(
  context: OrgContext,
  input: UpdateOrganizationInput,
): Promise<OrganizationSummary> {
  const existing = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: { id: true, name: true, email: true, phone: true, address: true },
  });

  if (existing === null) {
    throw new NotFoundError("Organization");
  }

  // Normalisation lives here rather than in the schema — see the note in
  // `organization.schema.ts`. An omitted or blank optional field clears the
  // stored value.
  const normalized = {
    name: input.name.trim(),
    email: blankToNull(input.email)?.toLowerCase() ?? null,
    phone: blankToNull(input.phone),
    address: blankToNull(input.address),
    timezone: input.timezone,
    currency: input.currency.trim().toUpperCase(),
  };

  await prisma.organization.update({
    where: { id: context.organizationId },
    data: normalized,
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "organization.updated",
    entityType: "Organization",
    entityId: context.organizationId,
    metadata: {
      before: {
        name: existing.name,
        email: existing.email,
        phone: existing.phone,
        address: existing.address,
      },
      after: {
        name: normalized.name,
        email: normalized.email,
        phone: normalized.phone,
        address: normalized.address,
      },
    },
  });

  return getOrganization(context);
}

/** Treats an omitted or whitespace-only value as "cleared". */
function blankToNull(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

/**
 * Updates when the AI may call, and whether it calls new leads unprompted.
 *
 * Audited like any other settings change, and with the previous window
 * recorded: "why did it stop calling at six" is a question somebody will ask,
 * and the answer is usually that a person moved the boundary.
 */
export async function updateCallingSettings(
  context: OrgContext,
  input: UpdateCallingSettingsInput,
): Promise<void> {
  const existing = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: {
      callingHoursStart: true,
      callingHoursEnd: true,
      autoCallNewLeads: true,
    },
  });

  if (existing === null) {
    throw new NotFoundError("Organization");
  }

  await prisma.organization.update({
    where: { id: context.organizationId },
    data: {
      callingHoursStart: input.callingHoursStart,
      callingHoursEnd: input.callingHoursEnd,
      autoCallNewLeads: input.autoCallNewLeads,
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "organization.calling_settings_updated",
    entityType: "Organization",
    entityId: context.organizationId,
    metadata: {
      before: existing,
      after: {
        callingHoursStart: input.callingHoursStart,
        callingHoursEnd: input.callingHoursEnd,
        autoCallNewLeads: input.autoCallNewLeads,
      },
    },
  });
}

/**
 * Updates how this consultancy introduces itself on a call.
 *
 * Blank clears rather than keeps: an admin removing a voice id means "go back
 * to the shared default", and silently retaining the old one would leave them
 * unable to undo a choice.
 *
 * @throws {ConflictError} when the phone number belongs to another tenant.
 */
export async function updateVoiceIdentity(
  context: OrgContext,
  input: UpdateVoiceIdentityInput,
): Promise<void> {
  const phoneNumberId = blankToNull(input.voicePhoneNumberId);

  if (phoneNumberId !== null) {
    // The column is unique, so a clash would surface as an opaque database
    // error. It is also the one field where a mistake routes another
    // consultancy's inbound calls to this one.
    const taken = await prisma.organization.findFirst({
      where: {
        voicePhoneNumberId: phoneNumberId,
        id: { not: context.organizationId },
      },
      select: { id: true },
    });

    if (taken !== null) {
      throw new ConflictError(
        "That phone number is already assigned to another organization.",
      );
    }
  }

  const languages = parseLanguageList(input.voiceLanguages);

  await prisma.organization.update({
    where: { id: context.organizationId },
    data: {
      voiceAgentName: blankToNull(input.voiceAgentName),
      voicePitch: blankToNull(input.voicePitch),
      voiceProvider: blankToNull(input.voiceProvider),
      voiceId: blankToNull(input.voiceId),
      voiceLanguages: languages,
      // "auto" is the absence of a rule, so it is stored as null.
      voiceLanguage:
        input.voiceLanguage === undefined || input.voiceLanguage === "" || input.voiceLanguage === AUTO_LANGUAGE
          ? null
          : input.voiceLanguage,
      voicePhoneNumberId: phoneNumberId,
      voiceAssistantId: blankToNull(input.voiceAssistantId),
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "organization.voice_identity_updated",
    entityType: "Organization",
    entityId: context.organizationId,
    metadata: {
      voiceAgentName: blankToNull(input.voiceAgentName),
      voiceProvider: blankToNull(input.voiceProvider),
      voiceId: blankToNull(input.voiceId),
      voiceLanguages: languages,
      hasOwnNumber: phoneNumberId !== null,
      hasOwnAssistant: blankToNull(input.voiceAssistantId) !== null,
    },
  });
}
