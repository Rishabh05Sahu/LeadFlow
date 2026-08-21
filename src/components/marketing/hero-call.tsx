"use client";

import { CalendarCheck, Phone, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "framer-motion";

/**
 * The product, demonstrated rather than described.
 *
 * This is a real conversation — the assistant recalling a previous call,
 * naming two properties with prices, taking a correction about the date, and
 * booking the site visit before hanging up. Showing it beats any adjective a
 * hero section could reach for.
 *
 * It types itself out because a wall of finished transcript reads as a
 * screenshot; watching it arrive reads as a call happening now.
 */

interface Line {
  who: "ai" | "buyer";
  text: string;
  /** Rendered as a note under the line, for the moments that matter. */
  note?: string;
}

const CONVERSATION: readonly Line[] = [
  {
    who: "ai",
    text: "हाय ऋषभ, मैं आरती बात कर रही हूँ। आपके पास दो मिनट हैं?",
  },
  { who: "buyer", text: "हाँ, हाँ, बोलिए।" },
  {
    who: "ai",
    text: "पिछली बार आपने बानेर बोला था, 2–3 करोड़ के बजट में। कुछ नया देखना चाहेंगे?",
    note: "Remembers the last call",
  },
  { who: "buyer", text: "हाँ, बानेर में कुछ है तो बताइए।" },
  {
    who: "ai",
    text: "गोदरेज इन्फिनिटी 98 लाख और कुमार प्रॉस्परा 1 करोड़ 15 लाख। कोई देखना चाहेंगे?",
    note: "Live inventory, mid-call",
  },
  { who: "buyer", text: "कुमार प्रॉस्परा देख सकते हैं।" },
  {
    who: "ai",
    text: "ठीक है — 15 अगस्त सुबह 11 बजे बुक कर दूँ?",
  },
  { who: "buyer", text: "हाँ, कर दीजिए।" },
  {
    who: "ai",
    text: "साइट विज़िट बुक हो गया है। धन्यवाद ऋषभ, गुडबाय।",
    note: "Site visit booked · call ended by the assistant",
  },
];

/** Milliseconds per character while a line is being typed. */
const TYPING_SPEED = 26;
/** Pause after a completed line, before the next speaker starts. */
const LINE_PAUSE = 700;

export function HeroCall() {
  const reduced = useReducedMotion();
  const [lineIndex, setLineIndex] = useState(0);
  const [charCount, setCharCount] = useState(0);

  // With motion switched off the whole exchange is simply present — the
  // information is the point, the typing is the flourish.
  const finished = reduced === true || lineIndex >= CONVERSATION.length;

  useEffect(() => {
    if (reduced === true || lineIndex >= CONVERSATION.length) {
      return;
    }

    const line = CONVERSATION[lineIndex]!;

    if (charCount < line.text.length) {
      const timer = setTimeout(() => {
        setCharCount((count) => count + 1);
      }, TYPING_SPEED);

      return () => {
        clearTimeout(timer);
      };
    }

    const timer = setTimeout(() => {
      setLineIndex((index) => index + 1);
      setCharCount(0);
    }, LINE_PAUSE);

    return () => {
      clearTimeout(timer);
    };
  }, [lineIndex, charCount, reduced]);

  const visible = useMemo(
    () => (reduced === true ? CONVERSATION : CONVERSATION.slice(0, lineIndex + 1)),
    [lineIndex, reduced],
  );

  return (
    <div className="bg-card/80 relative w-full overflow-hidden rounded-3xl border shadow-2xl backdrop-blur-xl">
      {/* Call header */}
      <div className="flex items-center gap-3 border-b px-5 py-4">
        <span className="relative flex size-9 items-center justify-center rounded-full bg-emerald-500/15">
          <Phone className="size-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/20" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Aarti · Skyline Realty</p>
          <p className="text-muted-foreground text-xs">
            Outbound call · Hindi
          </p>
        </div>

        <Waveform active={!finished} />
      </div>

      {/* Transcript */}
      <div className="flex min-h-[19rem] flex-col justify-end gap-3 p-5 sm:min-h-[21rem]">
        {visible.map((line, index) => {
          const isLast = index === visible.length - 1;
          const text =
            reduced === true || !isLast ? line.text : line.text.slice(0, charCount);

          if (text === "") {
            return null;
          }

          return (
            <div
              key={index}
              className={
                line.who === "ai"
                  ? "animate-in fade-in slide-in-from-bottom-1 duration-300"
                  : "animate-in fade-in slide-in-from-bottom-1 flex flex-col items-end duration-300"
              }
            >
              <div
                className={
                  line.who === "ai"
                    ? "bg-muted max-w-[85%] rounded-2xl rounded-tl-sm px-3.5 py-2 text-sm"
                    : "bg-primary text-primary-foreground max-w-[85%] rounded-2xl rounded-tr-sm px-3.5 py-2 text-sm"
                }
              >
                {text}
                {isLast && !finished && (
                  <span className="animate-caret ml-0.5 inline-block">▌</span>
                )}
              </div>

              {line.note !== undefined && (text === line.text) && (
                <p className="text-muted-foreground mt-1.5 flex items-center gap-1 text-[11px]">
                  <Sparkles className="size-3" aria-hidden />
                  {line.note}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Outcome */}
      <div className="flex items-center gap-2 border-t px-5 py-3">
        <CalendarCheck
          className="size-4 text-emerald-600 dark:text-emerald-400"
          aria-hidden
        />
        <p className="text-xs">
          <span className="font-medium">Site visit booked</span>
          <span className="text-muted-foreground">
            {" "}
            · saved to the lead, follow-up scheduled
          </span>
        </p>
      </div>
    </div>
  );
}

/** Five bars that move while the assistant is speaking. */
function Waveform({ active }: { active: boolean }) {
  return (
    <div className="flex h-6 items-center gap-[3px]" aria-hidden>
      {[0, 1, 2, 3, 4].map((bar) => (
        <span
          key={bar}
          className={
            active
              ? "animate-waveform bg-foreground/70 w-[3px] rounded-full"
              : "bg-foreground/20 w-[3px] rounded-full"
          }
          style={{
            height: `${String(10 + ((bar * 7) % 14))}px`,
            animationDelay: `${String(bar * 0.11)}s`,
          }}
        />
      ))}
    </div>
  );
}
