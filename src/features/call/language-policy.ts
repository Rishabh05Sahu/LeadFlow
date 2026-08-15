import {
  isSupportedLanguage,
  languageOption,
} from "@/features/call/language-catalogue";

/**
 * The language a call is conducted in.
 *
 * Two modes, and the difference matters more than it looks. "Auto" mirrors the
 * buyer, which suits a bilingual market where people switch mid-sentence. A
 * chosen language is *strict*: the greeting, the questions and every answer are
 * in it, and a buyer who replies in something else is asked to switch.
 *
 * Half-enforcing would be the worst of both — an assistant that insists on
 * English and then answers in Hindi has told the buyer it is not listening.
 * So the greeting, the transcriber and the prompt rule are all derived from the
 * same setting here, rather than configured separately and left to drift.
 */

/** Mirrors the buyer rather than holding them to one language. */
export const AUTO_LANGUAGE = "auto";

/** `auto`, or any code from the catalogue. */
export type ConversationLanguage = string;

/** Reads a stored value, treating anything unknown as the mirroring default. */
export function toConversationLanguage(
  value: string | null | undefined,
): ConversationLanguage {
  return typeof value === "string" && isSupportedLanguage(value)
    ? value
    : AUTO_LANGUAGE;
}

/** Whether this call holds the buyer to one language. */
export function isStrict(language: ConversationLanguage): boolean {
  return language !== AUTO_LANGUAGE;
}

/**
 * What the transcriber should listen for.
 *
 * The chosen language, plus Hindi and English, in every mode — including a
 * strict one. A buyer who answers the Tamil line in English has to be
 * *understood* in order to be asked to switch; transcribing them as garbled
 * Tamil would leave the assistant replying to nonsense. What the assistant
 * *says* is what the mode governs, not what it is able to hear.
 */
export function transcriberLanguages(
  language: ConversationLanguage,
): string[] {
  return [...new Set([...(isStrict(language) ? [language] : []), "hi", "en"])];
}

/**
 * The opening line, in the language the call is conducted in.
 *
 * Variables are filled by the provider, so this is a template rather than a
 * finished sentence. A Hindi greeting on a Tamil call would contradict the rule
 * in its very first breath.
 */
export function greetingFor(language: ConversationLanguage): string {
  return (
    languageOption(language)?.greeting ??
    languageOption("hi")?.greeting ??
    "Hi {{leadFirstName}}, this is {{agentName}}. Do you have two minutes?"
  );
}

/**
 * The rule handed to the assistant as `{{languageRule}}`.
 *
 * Written in English and naming the language, rather than composed separately
 * in each one. An instruction the model reads is never heard by a buyer, so its
 * own wording does not need to be native — whereas a dozen hand-written rules
 * in a dozen scripts would be a dozen things nobody on the team can proofread.
 *
 * Passed as a variable rather than written into the prompt so that one shared
 * assistant serves every organization — the same reason the company name is.
 */
export function languageRuleFor(language: ConversationLanguage): string {
  const option = languageOption(language);

  if (option === null) {
    return [
      "Reply in the language they used. Hindi if they speak Hindi. English if English. Mix if they mix. Never announce the switch.",
      "Keep property words as buyers say them: BHK, lakh, crore, sq ft, EMI, possession.",
    ].join("\n");
  }

  const name = option.label;

  return [
    `Conduct this entire call in ${name}. Every sentence you say is in ${name} — the greeting, the questions, the property details, the closing.`,
    `If they speak any other language, stay in ${name} and ask them once, politely, whether you can continue in ${name}. Ask that question in ${name}.`,
    `If they keep using another language, carry on in ${name} anyway. Never switch, never answer in their language, and never raise it more than once.`,
    "Keep property and money words as buyers actually say them — BHK, lakh, crore, EMI, sq ft. Do not translate them into formal equivalents nobody uses.",
  ].join("\n");
}

/**
 * The voice that should speak this call.
 *
 * A chosen language with no voice of its own is the failure this exists to
 * prevent: the call falls back to the deployment's Hindi voice, which then
 * tries to pronounce Bengali and produces sounds that are not words in any
 * language. The buyer hears gibberish and hangs up.
 *
 * An explicit choice always wins — an admin who has picked a specific voice
 * knows something this table does not. But an *absent* choice resolves to the
 * language's own voice rather than to whatever the deployment happens to use.
 */
export function voiceForLanguage(
  language: ConversationLanguage,
  explicitVoiceId: string | null | undefined,
): { voiceId: string; provider: string } | null {
  if (explicitVoiceId !== null && explicitVoiceId !== undefined && explicitVoiceId !== "") {
    return null;
  }

  const option = languageOption(language);

  return option === null
    ? null
    : { voiceId: option.suggestedVoice, provider: "azure" };
}

/**
 * Whether a chosen voice can actually pronounce the chosen language.
 *
 * Only a warning, never a block: voice ids are provider-specific and this can
 * only check the ones shaped like a locale. But a Hindi voice set on a Bengali
 * call is worth saying out loud in the settings screen, because the result is
 * unintelligible rather than merely accented.
 */
export function voiceMatchesLanguage(
  language: ConversationLanguage,
  voiceId: string | null | undefined,
): boolean {
  if (
    !isStrict(language) ||
    voiceId === null ||
    voiceId === undefined ||
    voiceId === ""
  ) {
    return true;
  }

  // Only locale-shaped ids carry a language; anything else is unknowable here.
  if (!/^[a-z]{2}-[A-Z]{2}-/.test(voiceId)) {
    return true;
  }

  return voiceId.toLowerCase().startsWith(`${language.toLowerCase()}-`);
}
