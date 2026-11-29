"use client";

import { useRef, useState } from "react";
import { saveMyGreetingAction } from "./actions";
import { BusyLabel } from "@/components/PendingButton";
import {
  DEFAULT_GREETING,
  GREETING_CODES,
  GREETING_MAX,
  fillGreeting,
  greetingCodeLabel,
  greetingFromDisplay,
  greetingToDisplay,
} from "@/lib/outreach-greeting";

export function MyGreetingCard({
  initialGreeting,
  myName,
  memberLabel,
  ministryShort,
  ministryLong,
}: {
  initialGreeting: string | null;
  myName: string;
  memberLabel: string;
  ministryShort: string;
  ministryLong: string;
}) {
  const defaultDisplay = greetingToDisplay(DEFAULT_GREETING, memberLabel);
  const [text, setText] = useState(() => greetingToDisplay(initialGreeting ?? DEFAULT_GREETING, memberLabel));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const stored = greetingFromDisplay(text, memberLabel).trim();
  const tooLong = stored.length > GREETING_MAX;
  const preview = fillGreeting(stored, {
    youthName: "Mina",
    servantName: myName,
    ministryShort,
    ministryLong,
  });

  function change(next: string) {
    setText(next);
    setSaved(false);
    setError(null);
  }

  /** Puts a name's [brackets] where the cursor is. */
  function insert(label: string) {
    const el = box.current;
    const token = `[${label}]`;
    if (!el) return change(text + token);
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const next = text.slice(0, start) + token + text.slice(end);
    change(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save() {
    if (busy) return;
    if (tooLong) {
      setError(`Please keep the greeting to ${GREETING_MAX} characters or fewer.`);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    const result = await saveMyGreetingAction(text);
    setBusy(false);
    if (result.error) {
      setError(result.error);
      return;
    }
    if (!stored) setText(defaultDisplay);
    setSaved(true);
  }

  return (
    <section className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5 space-y-3">
      <div>
        <h2 className="text-base font-bold text-brand">💬 Outreach Greeting</h2>
        <p className="text-sm text-[#666]">
          What the Text and WhatsApp buttons on the outreach form type in for you. You can still change it before
          sending.
        </p>
      </div>
      {error && <p className="text-sm text-[#dc3545]">{error}</p>}
      <div>
        <textarea
          ref={box}
          value={text}
          onChange={(e) => change(e.target.value)}
          disabled={busy}
          rows={4}
          className="w-full rounded-md border border-[#ddd] bg-white px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/10 disabled:opacity-60"
        />
        <p className={`text-right text-xs ${tooLong ? "text-[#dc3545]" : "text-[#999]"}`}>
          {stored.length} / {GREETING_MAX}
        </p>
      </div>
      <div>
        <p className="text-xs font-semibold text-[#666] mb-1.5">Tap to add, filled in for you when you send:</p>
        <div className="flex flex-wrap gap-2">
          {GREETING_CODES.map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => insert(greetingCodeLabel(code, memberLabel))}
              disabled={busy}
              className="rounded-full border border-brand/30 bg-brand/5 px-3 py-1 text-xs font-semibold text-brand hover:bg-brand/10 disabled:opacity-60"
            >
              + {greetingCodeLabel(code, memberLabel)}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-md bg-[#f5f5f5] p-3">
        <p className="text-xs font-semibold text-[#666]">Preview</p>
        <p className="text-sm text-[#333] whitespace-pre-wrap break-words">{preview}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          <BusyLabel busy={busy} busyText="Saving…">
            Save
          </BusyLabel>
        </button>
        {text !== defaultDisplay && (
          <button
            type="button"
            onClick={() => change(defaultDisplay)}
            disabled={busy}
            className="rounded-md border border-[#ddd] bg-white px-3 py-2 text-sm font-semibold text-[#666] hover:bg-[#f5f5f5] disabled:opacity-60"
          >
            Reset to standard
          </button>
        )}
        {saved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </section>
  );
}
