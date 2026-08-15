"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  AUTO_LANGUAGE,
  greetingFor,
  toConversationLanguage,
  voiceMatchesLanguage,
} from "@/features/call/language-policy";
import { LANGUAGE_OPTIONS, languageOption } from "@/features/call/language-catalogue";
import { updateVoiceIdentityAction } from "@/features/organization/server/organization.actions";

interface VoiceIdentityFormProps {
  canEdit: boolean;
  /** The organization's own name, shown as what the assistant will say. */
  companyName: string;
  defaultValues: {
    voiceAgentName: string | null;
    voicePitch: string | null;
    voiceLanguage: string | null;
    voiceProvider: string | null;
    voiceId: string | null;
    voiceLanguages: string[];
    voicePhoneNumberId: string | null;
    voiceAssistantId: string | null;
  };
}

const NONE = "__none__";

const PROVIDERS = [
  { value: "azure", label: "Azure" },
  { value: "11labs", label: "ElevenLabs" },
  { value: "cartesia", label: "Cartesia" },
] as const;

/**
 * Who this consultancy is when the assistant speaks for it.
 *
 * The company name is not editable here — it comes from the profile above, and
 * having two places to set it is how they end up disagreeing. What this screen
 * owns is everything that used to be settable only by editing the database:
 * the agent's name, its voice, and the number the buyer sees.
 */
export function VoiceIdentityForm({
  canEdit,
  companyName,
  defaultValues,
}: VoiceIdentityFormProps) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);

  const [agentName, setAgentName] = useState(
    defaultValues.voiceAgentName ?? "",
  );
  const [pitch, setPitch] = useState(defaultValues.voicePitch ?? "");
  const [language, setLanguage] = useState(
    toConversationLanguage(defaultValues.voiceLanguage),
  );
  const [provider, setProvider] = useState(
    defaultValues.voiceProvider ?? NONE,
  );
  const [voiceId, setVoiceId] = useState(defaultValues.voiceId ?? "");
  const [languages, setLanguages] = useState(
    defaultValues.voiceLanguages.join(", "),
  );
  const [phoneNumberId, setPhoneNumberId] = useState(
    defaultValues.voicePhoneNumberId ?? "",
  );
  const [assistantId, setAssistantId] = useState(
    defaultValues.voiceAssistantId ?? "",
  );

  // A voice id the provider cannot place is worse than no voice id: the call
  // fails outright rather than falling back.
  const needsProvider = voiceId.trim() !== "" && provider === NONE;

  // The failure that produced gibberish on a live call: a Hindi voice set on a
  // Bengali conversation. It does not sound accented, it sounds like nothing.
  const voiceWrongLanguage = !voiceMatchesLanguage(language, voiceId.trim());

  function save(): void {
    setIsSaving(true);

    void (async () => {
      try {
        const result = await updateVoiceIdentityAction({
          voiceAgentName: agentName,
          voicePitch: pitch,
          voiceLanguage: language,
          voiceProvider: provider === NONE ? "" : provider,
          voiceId,
          voiceLanguages: languages,
          voicePhoneNumberId: phoneNumberId,
          voiceAssistantId: assistantId,
        });

        if (!result.success) {
          toast.error(result.error);
          return;
        }

        toast.success(
          `Calls will introduce ${agentName.trim() === "" ? "the assistant" : agentName.trim()} from ${companyName}.`,
        );
        router.refresh();
      } finally {
        setIsSaving(false);
      }
    })();
  }

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <Label htmlFor="agent-name">Assistant&apos;s name</Label>
        <Input
          id="agent-name"
          value={agentName}
          onChange={(event) => {
            setAgentName(event.target.value);
          }}
          placeholder="Aarti"
          disabled={!canEdit}
          maxLength={40}
        />
        <p className="text-muted-foreground text-xs">
          She introduces herself as{" "}
          <span className="text-foreground">
            &ldquo;मैं {agentName.trim() === "" ? "…" : agentName.trim()} —{" "}
            {companyName} से&rdquo;
          </span>
          . Leave blank to use the default.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="conversation-language">Conversation language</Label>
        <Select
          value={language}
          onValueChange={(value) => {
            setLanguage(toConversationLanguage(value));
          }}
          disabled={!canEdit}
        >
          <SelectTrigger id="conversation-language">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={AUTO_LANGUAGE}>
              Whatever the buyer speaks (Hindi or English)
            </SelectItem>
            {LANGUAGE_OPTIONS.map((option) => (
              <SelectItem key={option.code} value={option.code}>
                {option.label} — {option.nativeLabel}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-muted-foreground text-xs">
          {language === AUTO_LANGUAGE
            ? "She follows the buyer, switching between Hindi and English as they do."
            : `Every sentence is in ${languageOption(language)?.label ?? language}, starting with the greeting. A buyer who replies in another language is asked once to switch, and she carries on either way.`}
        </p>
      </div>

      {language !== AUTO_LANGUAGE && (
        <div className="bg-muted/40 grid gap-1 rounded-lg border p-3">
          <p className="text-xs font-medium">She will open with</p>
          <p className="text-sm">{greetingFor(language)}</p>
          <p className="text-muted-foreground mt-1 text-xs">
            Leave the voice blank and calls use{" "}
            <span className="text-foreground">
              {languageOption(language)?.suggestedVoice}
            </span>
            , which speaks {languageOption(language)?.label}.
          </p>
        </div>
      )}

      <div className="grid gap-2">
        <Label htmlFor="voice-pitch">One line about your company</Label>
        <Input
          id="voice-pitch"
          value={pitch}
          onChange={(event) => {
            setPitch(event.target.value);
          }}
          placeholder="इस साल हमने 50+ घर बेचे हैं"
          disabled={!canEdit}
          maxLength={200}
        />
        <p className="text-muted-foreground text-xs">
          Said once, after the buyer agrees to talk. Leave blank and she says
          nothing about the company — she will never invent a claim, because a
          number said to a buyer has to be one you stand behind.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 sm:gap-4">
        <div className="grid gap-2">
          <Label htmlFor="voice-provider">Voice vendor</Label>
          <Select
            value={provider}
            onValueChange={setProvider}
            disabled={!canEdit}
          >
            <SelectTrigger id="voice-provider">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Use the default voice</SelectItem>
              {PROVIDERS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="voice-id">Voice</Label>
          <Input
            id="voice-id"
            value={voiceId}
            onChange={(event) => {
              setVoiceId(event.target.value);
            }}
            placeholder="hi-IN-AartiNeural"
            disabled={!canEdit}
          />
        </div>
      </div>

      {voiceWrongLanguage && (
        <p className="text-destructive text-xs">
          That voice does not speak{" "}
          {languageOption(language)?.label ?? "this language"}. A voice reading a
          language it cannot pronounce produces sounds that are not words —
          clear the field to use{" "}
          {languageOption(language)?.suggestedVoice}, or pick a{" "}
          {languageOption(language)?.label} voice.
        </p>
      )}

      {needsProvider && (
        <p className="text-destructive text-xs">
          Choose the vendor this voice belongs to — a voice id sent to the wrong
          one fails the call rather than falling back.
        </p>
      )}

      <div className="grid gap-2">
        <Label htmlFor="voice-languages">Languages spoken</Label>
        <Input
          id="voice-languages"
          value={languages}
          onChange={(event) => {
            setLanguages(event.target.value);
          }}
          placeholder="hi, en"
          disabled={!canEdit}
        />
        <p className="text-muted-foreground text-xs">
          Two-letter codes, comma separated. This is what the transcriber
          listens for — a language left out is heard as gibberish.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="phone-number-id">Your phone number</Label>
        <Input
          id="phone-number-id"
          value={phoneNumberId}
          onChange={(event) => {
            setPhoneNumberId(event.target.value);
          }}
          placeholder="The provider's id for your number"
          disabled={!canEdit}
        />
        <p className="text-muted-foreground text-xs">
          The number buyers see, and the one incoming calls are matched to.
          Leave blank to share the deployment&apos;s number.
        </p>
      </div>

      <div className="grid gap-2">
        <Label htmlFor="assistant-id">Dedicated assistant (advanced)</Label>
        <Input
          id="assistant-id"
          value={assistantId}
          onChange={(event) => {
            setAssistantId(event.target.value);
          }}
          placeholder="Leave blank — almost everyone should"
          disabled={!canEdit}
        />
        <p className="text-muted-foreground text-xs">
          Only for a script that genuinely differs. Setting this opts out of the
          shared assistant, so improvements made to it stop reaching you.
        </p>
      </div>

      {canEdit && (
        <div className="flex justify-end">
          <Button
            onClick={save}
            disabled={isSaving || needsProvider || voiceWrongLanguage}
          >
            {isSaving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {isSaving ? "Saving…" : "Save voice settings"}
          </Button>
        </div>
      )}
    </div>
  );
}
