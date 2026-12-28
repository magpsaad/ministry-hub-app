"use client";

import { useRef, useState } from "react";
import { sendFeedbackAction } from "@/app/rate/[token]/actions";
import { BusyLabel } from "@/components/PendingButton";
import { COMMENT_MAX, type FeedbackQuestion } from "@/lib/youth-feedback";

const FACES = [
  ["😞", "Poor"],
  ["🙁", "Not great"],
  ["😐", "Okay"],
  ["🙂", "Good"],
  ["😄", "Great"],
] as const;

/** The poll itself. The anonymity notice is fixed wording on every
 * ministry's page (owner-requested 28 Dec 2026) -- it isn't a setting. */
export function FeedbackPoll({ token, questions }: { token: string; questions: Omit<FeedbackQuestion, "typeId">[] }) {
  const [answers, setAnswers] = useState<Record<string, number | string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  const set = (id: string, value: number | string) => {
    setError(null);
    setAnswers((a) => ({ ...a, [id]: value }));
  };
  const has = (id: string) => answers[id] !== undefined && String(answers[id]).trim() !== "";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    const missing = questions.find((q) => q.required && !has(q.id));
    if (missing) return setError(`Please answer: ${missing.wording}`);
    if (!questions.some((q) => has(q.id))) return setError("Please answer at least one question.");
    sending.current = true;
    setBusy(true);
    const res = await sendFeedbackAction(token, answers).catch(() => ({ error: "That didn’t send. Please try again." }));
    if (res.error) {
      setError(res.error);
      setBusy(false);
      sending.current = false;
    } else {
      setSent(true);
    }
  }

  if (sent) {
    return (
      <div className="rounded-xl bg-white p-6 text-center shadow-[0_4px_20px_rgba(0,0,0,0.06)]">
        <h2 className="text-lg font-bold text-[#155724]">Thank you</h2>
        <p className="mt-2 text-sm text-[#666]">Your anonymous feedback was sent.</p>
      </div>
    );
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <div className="rounded-xl border border-[#b8daff] bg-[#e7f1ff] p-3 text-center text-sm text-[#004085]">
        <strong>Your answers are anonymous.</strong> We don&rsquo;t ask for your name or link your answers to you.
      </div>

      {questions.map((q) => (
        <fieldset key={q.id} className="rounded-xl bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.06)]">
          <legend className="float-left mb-3 w-full text-sm font-semibold text-[#333]">
            {q.wording}
            {!q.required && <span className="ml-1 font-normal text-[#999]">(optional)</span>}
          </legend>
          {q.kind === "faces" && (
            <div className="clear-both grid grid-cols-5 gap-1.5">
              {FACES.map(([face, name], i) => (
                <button
                  key={name}
                  type="button"
                  aria-label={name}
                  aria-pressed={answers[q.id] === i + 1}
                  onClick={() => set(q.id, i + 1)}
                  className={`flex flex-col items-center gap-1 rounded-lg border py-2 ${
                    answers[q.id] === i + 1 ? "border-brand bg-brand/10 ring-2 ring-brand" : "border-[#e5e5e5]"
                  }`}
                >
                  <span className="text-2xl" aria-hidden>
                    {face}
                  </span>
                  <span className="text-[10px] text-[#666]">{name}</span>
                </button>
              ))}
            </div>
          )}
          {q.kind === "choice" && (
            <div className="clear-both space-y-2">
              {q.choices.map((c) => (
                <label
                  key={c.id}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm text-[#333] ${
                    answers[q.id] === c.id ? "border-brand bg-brand/10" : "border-[#e5e5e5]"
                  }`}
                >
                  <input type="radio" name={q.id} checked={answers[q.id] === c.id} onChange={() => set(q.id, c.id)} />
                  {c.label}
                </label>
              ))}
            </div>
          )}
          {q.kind === "text" && (
            <div className="clear-both">
              <textarea
                value={(answers[q.id] as string) ?? ""}
                onChange={(e) => set(q.id, e.target.value)}
                maxLength={COMMENT_MAX}
                rows={3}
                aria-label={q.wording}
                className="w-full rounded-lg border border-[#ddd] p-2 text-base text-[#333]"
              />
              <p className="text-xs text-[#999]">Don&rsquo;t include your name if you want to stay anonymous.</p>
            </div>
          )}
        </fieldset>
      ))}

      {error && <p className="text-center text-sm text-[#dc3545]">{error}</p>}
      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-lg bg-brand py-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
      >
        <BusyLabel busy={busy}>Send</BusyLabel>
      </button>
    </form>
  );
}
