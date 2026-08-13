import { describe, expect, it } from "vitest";

import {
  isSupportedLanguage,
  LANGUAGE_OPTIONS,
  languageOption,
} from "@/features/call/language-catalogue";
import { greetingFor, languageRuleFor } from "@/features/call/language-policy";

describe("the language catalogue", () => {
  it("offers every entry a greeting and a voice", () => {
    // A language in the dropdown without a voice produces a call that fails at
    // the provider; without a greeting, a Hindi hello on a Tamil call.
    for (const option of LANGUAGE_OPTIONS) {
      expect(option.greeting.length).toBeGreaterThan(10);
      expect(option.suggestedVoice).toMatch(/^[a-z]{2}-[A-Z]{2}-/);
      expect(option.nativeLabel.length).toBeGreaterThan(0);
    }
  });

  it("keeps the provider's variables in every greeting", () => {
    // A greeting that lost them would say the words "leadFirstName" out loud.
    for (const option of LANGUAGE_OPTIONS) {
      expect(option.greeting).toContain("{{leadFirstName}}");
      expect(option.greeting).toContain("{{agentName}}");
    }
  });

  it("suggests a voice whose language matches the entry", () => {
    for (const option of LANGUAGE_OPTIONS) {
      expect(option.suggestedVoice.startsWith(`${option.code}-`)).toBe(true);
    }
  });

  it("has no duplicate codes", () => {
    const codes = LANGUAGE_OPTIONS.map((option) => option.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("covers the Indian languages this product sells into", () => {
    const codes = LANGUAGE_OPTIONS.map((option) => option.code);
    for (const expected of ["hi", "en", "mr", "gu", "bn", "ta", "te", "kn"]) {
      expect(codes).toContain(expected);
    }
  });

  it("looks up and rejects correctly", () => {
    expect(languageOption("ta")?.label).toBe("Tamil");
    expect(languageOption("klingon")).toBeNull();
    expect(isSupportedLanguage("mr")).toBe(true);
    expect(isSupportedLanguage("xx")).toBe(false);
  });
});

describe("every catalogue language produces a usable call", () => {
  it("greets in that language and names it in the rule", () => {
    for (const option of LANGUAGE_OPTIONS) {
      expect(greetingFor(option.code)).toBe(option.greeting);

      const rule = languageRuleFor(option.code);
      expect(rule).toContain(`entire call in ${option.label}`);
      expect(rule).toContain("Never switch");
    }
  });

  it("keeps property vocabulary untranslated in every language", () => {
    // "BHK" and "crore" are what buyers say. Translating them is worse, not
    // more correct.
    for (const option of LANGUAGE_OPTIONS) {
      expect(languageRuleFor(option.code)).toContain("BHK");
    }
  });
});
