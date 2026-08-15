import { describe, expect, it } from "vitest";

import { LANGUAGE_OPTIONS } from "@/features/call/language-catalogue";
import {
  AUTO_LANGUAGE,
  greetingFor,
  languageRuleFor,
  transcriberLanguages,
  voiceForLanguage,
  voiceMatchesLanguage,
} from "@/features/call/language-policy";

/**
 * Every language the dropdown offers, put through the four things that have to
 * be true for a call in it to be intelligible.
 *
 * Written after a live call in which Bengali was selected while the Hindi voice
 * was left in place. The assistant produced sounds that were not words in any
 * language, and every unit test passed throughout — because nothing checked
 * that the voice could pronounce the language.
 */

/** Scripts each language must actually be written in, so a wrong greeting shows. */
const SCRIPTS: Record<string, RegExp> = {
  hi: /[ऀ-ॿ]/,
  mr: /[ऀ-ॿ]/,
  bn: /[ঀ-৿]/,
  gu: /[઀-૿]/,
  ta: /[஀-௿]/,
  te: /[ఀ-౿]/,
  kn: /[ಀ-೿]/,
  ml: /[ഀ-ൿ]/,
  pa: /[਀-੿]/,
  ar: /[؀-ۿ]/,
  ja: /[぀-ヿ一-鿿]/,
  en: /^[\x00-\x7F{}\s]*$/,
};

describe.each(LANGUAGE_OPTIONS.map((option) => [option.label, option] as const))(
  "%s",
  (_label, option) => {
    it("greets in its own script", () => {
      const greeting = greetingFor(option.code);
      const script = SCRIPTS[option.code];

      expect(greeting).toBe(option.greeting);
      expect(greeting).toMatch(script!);
    });

    it("has a voice that can pronounce it", () => {
      // The Bengali-with-a-Hindi-voice failure. An absent voice must resolve to
      // this language's own, never to the deployment default.
      const fallback = voiceForLanguage(option.code, null);

      expect(fallback).not.toBeNull();
      expect(fallback!.voiceId).toBe(option.suggestedVoice);
      expect(voiceMatchesLanguage(option.code, fallback!.voiceId)).toBe(true);
    });

    it("is transcribed, alongside the languages a buyer might switch to", () => {
      const heard = transcriberLanguages(option.code);

      expect(heard).toContain(option.code);
      expect(heard).toContain("en");
      expect(new Set(heard).size).toBe(heard.length);
    });

    it("instructs the assistant to stay in it", () => {
      const rule = languageRuleFor(option.code);

      expect(rule).toContain(`entire call in ${option.label}`);
      expect(rule).toContain("Never switch");
      // Property vocabulary survives translation into any language.
      expect(rule).toContain("BHK");
    });
  },
);

describe("the failure that reached a real buyer", () => {
  it("rejects a Hindi voice on a Bengali call", () => {
    expect(voiceMatchesLanguage("bn", "hi-IN-AartiNeural")).toBe(false);
  });

  it("accepts a voice that matches", () => {
    expect(voiceMatchesLanguage("bn", "bn-IN-TanishaaNeural")).toBe(true);
  });

  it("says nothing about a voice id it cannot read", () => {
    // ElevenLabs ids carry no language, so this can only warn on locale-shaped
    // ones. Blocking an unknown id would stop a perfectly good voice.
    expect(voiceMatchesLanguage("bn", "XdxOBLRN2UCpaYs8XVA7")).toBe(true);
  });

  it("leaves an explicit choice alone", () => {
    // An admin who picked a voice knows something the table does not.
    expect(voiceForLanguage("bn", "some-cloned-voice")).toBeNull();
  });

  it("does not impose a voice when no language was chosen", () => {
    expect(voiceForLanguage(AUTO_LANGUAGE, null)).toBeNull();
  });
});
