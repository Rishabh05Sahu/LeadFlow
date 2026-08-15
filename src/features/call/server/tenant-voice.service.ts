import { createLogger } from "@/lib/logger";
import { DEFAULT_CURRENCY } from "@/lib/format";
import { prisma } from "@/server/db/prisma";
import {
  greetingFor,
  voiceForLanguage,
  languageRuleFor,
  toConversationLanguage,
  transcriberLanguages,
} from "@/features/call/language-policy";

const log = createLogger("tenant-voice");

/**
 * Who a consultancy is when the assistant speaks for it.
 *
 * The shared assistant deliberately names no company — it says
 * "{{companyName}}" and "{{agentName}}" and is handed these at call time. That
 * is what lets one maintained script serve every tenant: the alternative,
 * an assistant per organization, means every prompt improvement becomes N
 * updates and the tenants drift apart until one is running last month's words.
 */
export interface TenantVoice {
  /** Spoken in the greeting: "मैं आरती — <companyName> से". */
  companyName: string;
  /** What the assistant calls itself for this tenant. */
  agentName: string;
  /** One line of credibility, spoken only when the consultancy set one. */
  pitch: string;
  /** The organization's currency, so prices are said in the right money. */
  currency: string;
  /** The rule the assistant follows about which language to speak. */
  languageRule: string;
  /** Routing and voice overrides for the provider. */
  tenant: {
    assistantId?: string | undefined;
    phoneNumberId?: string | undefined;
    voiceId?: string | undefined;
    voiceProvider?: string | undefined;
    languages?: readonly string[] | undefined;
    firstMessage?: string | undefined;
  };
}

/** Used when an organization has set no identity of its own. */
const DEFAULT_AGENT_NAME = "Aarti";

/**
 * Loads the voice identity a call should be placed with.
 *
 * Falls back to a neutral default rather than failing: a missing agent name is
 * a cosmetic gap, and refusing to ring a buyer over it would be worse. The one
 * thing that must never fall back to another tenant's value is the company
 * name, which is why it comes from the organization row itself.
 */
export async function tenantVoice(
  organizationId: string,
): Promise<TenantVoice> {
  try {
    const organization = await prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: {
        name: true,
        currency: true,
        voiceAgentName: true,
        voicePitch: true,
        voiceId: true,
        voiceProvider: true,
        voiceLanguages: true,
        voiceLanguage: true,
        voiceAssistantId: true,
        voicePhoneNumberId: true,
      },
    });

    if (organization === null) {
      log.error({ organizationId }, "no organization for a call being placed");
      return fallback();
    }

    const language = toConversationLanguage(organization.voiceLanguage);
    const fallbackVoice = voiceForLanguage(language, organization.voiceId);

    return {
      companyName: organization.name,
      agentName: organization.voiceAgentName ?? DEFAULT_AGENT_NAME,
      pitch: organization.voicePitch ?? "",
      currency: organization.currency || DEFAULT_CURRENCY,
      languageRule: languageRuleFor(language),
      tenant: {
        assistantId: organization.voiceAssistantId ?? undefined,
        phoneNumberId: organization.voicePhoneNumberId ?? undefined,
        // A chosen language with no voice of its own must not fall back to the
        // deployment's Hindi voice — it would try to pronounce the language and
        // produce sounds that are not words.
        voiceId:
          organization.voiceId ?? fallbackVoice?.voiceId ?? undefined,
        voiceProvider:
          organization.voiceProvider ?? fallbackVoice?.provider ?? undefined,
        // A strict call still listens for both languages, so a buyer who
        // answers in the wrong one can be understood and asked to switch.
        languages:
          language === "auto"
            ? organization.voiceLanguages.length === 0
              ? undefined
              : organization.voiceLanguages
            : transcriberLanguages(language),
        ...(language === "auto"
          ? {}
          : { firstMessage: greetingFor(language) }),
      },
    };
  } catch (error) {
    log.error({ err: error, organizationId }, "could not load tenant voice");
    return fallback();
  }
}

/**
 * The identity used when the organization cannot be read.
 *
 * Names no company on purpose. "our office" is vague; naming the wrong
 * consultancy to somebody's buyer is a breach.
 */
function fallback(): TenantVoice {
  return {
    companyName: "our office",
    agentName: DEFAULT_AGENT_NAME,
    pitch: "",
    currency: DEFAULT_CURRENCY,
    languageRule: languageRuleFor("auto"),
    tenant: {},
  };
}
