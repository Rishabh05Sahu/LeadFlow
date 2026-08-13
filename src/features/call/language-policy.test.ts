import { describe, expect, it } from "vitest";

import {
  AUTO_LANGUAGE,
  greetingFor,
  languageRuleFor,
  toConversationLanguage,
  transcriberLanguages,
} from "@/features/call/language-policy";
import { LANGUAGE_OPTIONS } from "@/features/call/language-catalogue";

describe("toConversationLanguage", () => {
  it("reads the two strict modes", () => {
    expect(toConversationLanguage("en")).toBe("en");
    expect(toConversationLanguage("hi")).toBe("hi");
  });

  it("falls back to mirroring the buyer", () => {
    // An unset or unrecognised value must never accidentally enforce a
    // language nobody chose.
    expect(toConversationLanguage(null)).toBe("auto");
    expect(toConversationLanguage(undefined)).toBe("auto");
    expect(toConversationLanguage("")).toBe("auto");
    expect(toConversationLanguage("klingon")).toBe("auto");
  });
});

describe("greetingFor", () => {
  it("greets in English when the call is English-only", () => {
    // A Hindi greeting on an English-only call contradicts the rule in its
    // very first breath.
    const greeting = greetingFor("en");

    expect(greeting).toContain("Do you have two minutes?");
    expect(greeting).not.toMatch(/[ऀ-ॿ]/);
  });

  it("greets in Hindi for Hindi and for auto", () => {
    for (const mode of ["hi", "auto"] as const) {
      expect(greetingFor(mode)).toMatch(/[ऀ-ॿ]/);
    }
  });

  it("always asks for their time and uses the first name", () => {
    for (const mode of [AUTO_LANGUAGE, ...LANGUAGE_OPTIONS.map((o) => o.code)]) {
      const greeting = greetingFor(mode);
      expect(greeting).toContain("{{leadFirstName}}");
      expect(greeting).toContain("{{agentName}}");
      expect(greeting).not.toContain("जी,");
    }
  });
});

describe("languageRuleFor", () => {
  it("tells an English call to stay in English and ask them to switch", () => {
    const rule = languageRuleFor("en");

    expect(rule).toContain("entire call in English");
    expect(rule).toContain("continue in English");
    expect(rule).toContain("Never switch");
  });

  it("names the language in a rule the model reads, not the buyer", () => {
    // The rule is written in English on purpose. Nobody hears it — it is an
    // instruction, not speech — and a dozen hand-written rules in a dozen
    // scripts would be a dozen things nobody on the team can proofread. What
    // the buyer actually hears is the greeting, and that is native.
    const rule = languageRuleFor("hi");

    expect(rule).toContain("entire call in Hindi");
    expect(rule).toContain("continue in Hindi");
    expect(greetingFor("hi")).toMatch(/[ऀ-ॿ]/);
  });

  it("keeps property vocabulary untranslated", () => {
    // "BHK" and "crore" are what buyers say; translating them is worse, not
    // more correct.
    expect(languageRuleFor("hi")).toContain("BHK");
  });

  it("does not insist on anything in auto mode", () => {
    const rule = languageRuleFor("auto");

    expect(rule).toContain("Reply in the language they used");
    expect(rule).not.toContain("Never switch");
  });

  it("never leaves the rule empty", () => {
    for (const mode of [AUTO_LANGUAGE, ...LANGUAGE_OPTIONS.map((o) => o.code)]) {
      expect(languageRuleFor(mode).length).toBeGreaterThan(40);
    }
  });
});

describe("transcriberLanguages", () => {
  it("keeps listening for both, even on a strict call", () => {
    // A buyer who answers the English-only line in Hindi still has to be
    // understood — otherwise the assistant replies to nonsense instead of
    // asking them to switch. The mode governs what she says, not what she
    // can hear.
    expect(transcriberLanguages(AUTO_LANGUAGE)).toEqual(["hi", "en"]);
    expect(transcriberLanguages("ta")).toEqual(["ta", "hi", "en"]);
  });
});
