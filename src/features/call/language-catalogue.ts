/**
 * The languages a call can be conducted in.
 *
 * Each entry carries the three things that have to agree: what the buyer is
 * greeted with, what the assistant is told about speaking, and which voice can
 * actually pronounce it. Keeping them in one table is deliberate — a language
 * added to the dropdown without a voice produces a call that fails at the
 * provider, and one added without a greeting produces a Hindi hello on a Tamil
 * call.
 *
 * The greetings are defaults, not decrees. Every one is editable per
 * organization, because a consultancy's own people know how they open a call
 * better than this table does.
 */

export interface LanguageOption {
  /** Transcriber and voice language code. */
  code: string;
  /** How it reads in the settings dropdown. */
  label: string;
  /** How speakers write the name of their own language. */
  nativeLabel: string;
  /**
   * Opening line, with the provider's variables left in place.
   *
   * Short and formulaic on purpose: a greeting is the one line said before the
   * buyer has agreed to anything, so it asks for their time and nothing else.
   */
  greeting: string;
  /** A voice that speaks it, offered as the suggested default. */
  suggestedVoice: string;
}

/**
 * Indian languages first, because that is the market this product sells into,
 * then the ones a consultancy dealing with overseas buyers actually meets.
 */
export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  {
    code: "hi",
    label: "Hindi",
    nativeLabel: "हिंदी",
    greeting:
      "Hi {{leadFirstName}}, मैं {{agentName}} बात कर रही हूँ। आपके पास दो मिनट हैं?",
    suggestedVoice: "hi-IN-AartiNeural",
  },
  {
    code: "en",
    label: "English",
    nativeLabel: "English",
    greeting:
      "Hi {{leadFirstName}}, this is {{agentName}}. Do you have two minutes?",
    suggestedVoice: "en-IN-NeerjaNeural",
  },
  {
    code: "mr",
    label: "Marathi",
    nativeLabel: "मराठी",
    greeting:
      "नमस्कार {{leadFirstName}}, मी {{agentName}} बोलत आहे. तुमच्याकडे दोन मिनिटे आहेत का?",
    suggestedVoice: "mr-IN-AarohiNeural",
  },
  {
    code: "gu",
    label: "Gujarati",
    nativeLabel: "ગુજરાતી",
    greeting:
      "નમસ્તે {{leadFirstName}}, હું {{agentName}} વાત કરું છું. તમારી પાસે બે મિનિટ છે?",
    suggestedVoice: "gu-IN-DhwaniNeural",
  },
  {
    code: "bn",
    label: "Bengali",
    nativeLabel: "বাংলা",
    greeting:
      "নমস্কার {{leadFirstName}}, আমি {{agentName}} বলছি। আপনার কি দুই মিনিট সময় হবে?",
    suggestedVoice: "bn-IN-TanishaaNeural",
  },
  {
    code: "ta",
    label: "Tamil",
    nativeLabel: "தமிழ்",
    greeting:
      "வணக்கம் {{leadFirstName}}, நான் {{agentName}} பேசுகிறேன். உங்களுக்கு இரண்டு நிமிடம் இருக்கிறதா?",
    suggestedVoice: "ta-IN-PallaviNeural",
  },
  {
    code: "te",
    label: "Telugu",
    nativeLabel: "తెలుగు",
    greeting:
      "నమస్కారం {{leadFirstName}}, నేను {{agentName}} మాట్లాడుతున్నాను. మీకు రెండు నిమిషాలు ఉన్నాయా?",
    suggestedVoice: "te-IN-ShrutiNeural",
  },
  {
    code: "kn",
    label: "Kannada",
    nativeLabel: "ಕನ್ನಡ",
    greeting:
      "ನಮಸ್ಕಾರ {{leadFirstName}}, ನಾನು {{agentName}} ಮಾತನಾಡುತ್ತಿದ್ದೇನೆ. ನಿಮಗೆ ಎರಡು ನಿಮಿಷ ಇದೆಯೇ?",
    suggestedVoice: "kn-IN-SapnaNeural",
  },
  {
    code: "ml",
    label: "Malayalam",
    nativeLabel: "മലയാളം",
    greeting:
      "നമസ്കാരം {{leadFirstName}}, ഞാൻ {{agentName}} സംസാരിക്കുന്നു. രണ്ട് മിനിറ്റ് സമയമുണ്ടോ?",
    suggestedVoice: "ml-IN-SobhanaNeural",
  },
  {
    code: "pa",
    label: "Punjabi",
    nativeLabel: "ਪੰਜਾਬੀ",
    greeting:
      "ਸਤ ਸ੍ਰੀ ਅਕਾਲ {{leadFirstName}}, ਮੈਂ {{agentName}} ਬੋਲ ਰਹੀ ਹਾਂ। ਤੁਹਾਡੇ ਕੋਲ ਦੋ ਮਿੰਟ ਹਨ?",
    suggestedVoice: "pa-IN-OjasNeural",
  },
  {
    code: "ar",
    label: "Arabic",
    nativeLabel: "العربية",
    greeting:
      "مرحباً {{leadFirstName}}، معك {{agentName}}. هل لديك دقيقتان؟",
    suggestedVoice: "ar-AE-FatimaNeural",
  },
  {
    code: "ja",
    label: "Japanese",
    nativeLabel: "日本語",
    greeting:
      "{{leadFirstName}}さん、{{agentName}}と申します。2分ほどお時間よろしいでしょうか？",
    suggestedVoice: "ja-JP-NanamiNeural",
  },
];

const BY_CODE = new Map(LANGUAGE_OPTIONS.map((option) => [option.code, option]));

/** The catalogue entry for a code, or null when it is not one we speak. */
export function languageOption(code: string): LanguageOption | null {
  return BY_CODE.get(code) ?? null;
}

/** Whether a call may be conducted in this language. */
export function isSupportedLanguage(code: string): boolean {
  return BY_CODE.has(code);
}
