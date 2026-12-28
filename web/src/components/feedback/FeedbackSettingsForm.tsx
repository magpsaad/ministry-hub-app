"use client";

import { useRef, useState } from "react";
import { saveFeedbackSettingsAction } from "@/app/feedback/settings/actions";
import { BusyLabel } from "@/components/PendingButton";
import type { FeedbackQuestion, FeedbackRole, FeedbackSettings, QuestionKind } from "@/lib/youth-feedback";

const CARD = "rounded-xl bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.06)]";
const INPUT = "w-full rounded-md border border-[#ddd] px-2 py-1.5 text-base text-[#333]";
const LINK = "text-xs font-semibold text-brand underline disabled:opacity-40";
const REMOVE = "text-xs font-semibold text-[#dc3545] underline";
const KINDS: [QuestionKind, string][] = [
  ["faces", "Five faces (1 to 5)"],
  ["choice", "Multiple choice"],
  ["text", "Written answer"],
];
const ROLES: FeedbackRole[] = ["admin", "general_coordinator", "sub_coordinator", "servant"];

export function FeedbackSettingsForm({
  initial,
  memberLabel,
  roleNames,
}: {
  initial: FeedbackSettings;
  memberLabel: string;
  roleNames: Record<FeedbackRole, string>;
}) {
  const [form, setForm] = useState(initial);
  // Questions already saved keep their answer style.
  const [savedIds, setSavedIds] = useState(() => new Set(initial.questions.map((q) => q.id)));
  const [newType, setNewType] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);

  const change = (next: Partial<FeedbackSettings>) => {
    setSaved(false);
    setForm((f) => ({ ...f, ...next }));
  };
  const setQuestion = (id: string, next: Partial<FeedbackQuestion>) =>
    change({ questions: form.questions.map((q) => (q.id === id ? { ...q, ...next } : q)) });

  function move(index: number, by: number) {
    const list = [...form.questions];
    const [q] = list.splice(index, 1);
    list.splice(index + by, 0, q);
    change({ questions: list });
  }

  function addType() {
    const name = newType.trim();
    if (!name) return;
    if (form.types.some((t) => t.name.toLowerCase() === name.toLowerCase())) return setError("That type already exists.");
    setError(null);
    change({ types: [...form.types, { id: crypto.randomUUID(), name }] });
    setNewType("");
  }

  function addQuestion() {
    change({
      questions: [
        ...form.questions,
        { id: crypto.randomUUID(), typeId: form.types[0]?.id ?? "", wording: "", kind: "faces", required: true, choices: [] },
      ],
    });
  }

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const res = await saveFeedbackSettingsAction(form).catch(() => ({ error: "That didn’t save. Please try again." }));
    saving.current = false;
    setBusy(false);
    if (res.error) return setError(res.error);
    setSavedIds(new Set(form.questions.map((q) => q.id)));
    setSaved(true);
  }

  const commentsShared = form.roles.includes("sub_coordinator") || form.roles.includes("servant");

  return (
    <div className="space-y-4">
      <div className={CARD}>
        <label className="flex items-center gap-2 text-sm font-semibold text-[#333]">
          <input type="checkbox" checked={form.enabled} onChange={(e) => change({ enabled: e.target.checked })} />
          {memberLabel} Feedback is on
        </label>
        <p className="mt-1 text-xs text-[#666]">
          When on, its QR code appears under Checkin - QR Codes. Use the same code every week.
        </p>
      </div>

      <div className={CARD}>
        <h2 className="mb-2 text-sm font-bold text-brand">Who sees results</h2>
        {ROLES.map((r) => (
          <label key={r} className="flex items-center gap-2 py-1 text-sm text-[#333]">
            <input
              type="checkbox"
              checked={form.roles.includes(r)}
              onChange={(e) => change({ roles: e.target.checked ? [...form.roles, r] : form.roles.filter((x) => x !== r) })}
            />
            {roleNames[r]}
          </label>
        ))}
        {commentsShared && (
          <p className="mt-2 text-xs text-[#856404]">
            Everyone ticked also reads the written answers, some of which may be about a named person.
          </p>
        )}
        <p className="mt-2 text-xs text-[#666]">
          Admins and {roleNames.general_coordinator} can always enter session details.
        </p>
      </div>

      <div className={CARD}>
        <h2 className="mb-2 text-sm font-bold text-brand">Questions</h2>
        {form.questions.length > 6 && (
          <p className="mb-2 text-xs text-[#856404]">More than six questions will take longer than a minute to answer.</p>
        )}
        <div className="space-y-3">
          {form.questions.map((q, i) => (
            <div key={q.id} className="space-y-2 rounded-lg border border-[#eee] p-3">
              <input
                value={q.wording}
                maxLength={200}
                aria-label={`Question ${i + 1}`}
                placeholder="Question"
                onChange={(e) => setQuestion(q.id, { wording: e.target.value })}
                className={INPUT}
              />
              <div className="grid grid-cols-2 gap-2">
                <select aria-label="Type" value={q.typeId} onChange={(e) => setQuestion(q.id, { typeId: e.target.value })} className={INPUT}>
                  {form.types.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Answer style"
                  value={q.kind}
                  disabled={savedIds.has(q.id)}
                  onChange={(e) => {
                    const kind = e.target.value as QuestionKind;
                    setQuestion(q.id, {
                      kind,
                      required: kind !== "text",
                      choices:
                        kind === "choice"
                          ? [
                              { id: crypto.randomUUID(), label: "" },
                              { id: crypto.randomUUID(), label: "" },
                            ]
                          : [],
                    });
                  }}
                  className={`${INPUT} disabled:bg-[#f5f5f5]`}
                >
                  {KINDS.map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {q.kind === "choice" && (
                <div className="space-y-1.5">
                  {q.choices.map((c, ci) => (
                    <div key={c.id} className="flex items-center gap-2">
                      <input
                        value={c.label}
                        maxLength={80}
                        aria-label={`Choice ${ci + 1}`}
                        placeholder={`Choice ${ci + 1}`}
                        onChange={(e) =>
                          setQuestion(q.id, { choices: q.choices.map((x) => (x.id === c.id ? { ...x, label: e.target.value } : x)) })
                        }
                        className={INPUT}
                      />
                      {q.choices.length > 2 && (
                        <button type="button" className={REMOVE} onClick={() => setQuestion(q.id, { choices: q.choices.filter((x) => x.id !== c.id) })}>
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                  {q.choices.length < 6 && (
                    <button type="button" className={LINK} onClick={() => setQuestion(q.id, { choices: [...q.choices, { id: crypto.randomUUID(), label: "" }] })}>
                      Add a choice
                    </button>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[#333]">
                  <input type="checkbox" checked={q.required} onChange={(e) => setQuestion(q.id, { required: e.target.checked })} />
                  Required
                </label>
                <span className="flex gap-3">
                  <button type="button" className={LINK} disabled={i === 0} onClick={() => move(i, -1)}>
                    Up
                  </button>
                  <button type="button" className={LINK} disabled={i === form.questions.length - 1} onClick={() => move(i, 1)}>
                    Down
                  </button>
                  <button type="button" className={REMOVE} onClick={() => change({ questions: form.questions.filter((x) => x.id !== q.id) })}>
                    Remove
                  </button>
                </span>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addQuestion} className={`mt-3 ${LINK}`}>
          Add a question
        </button>
        <p className="mt-2 text-xs text-[#666]">
          Removing a question keeps its past results. To ask something different, remove it and add a new one.
        </p>
      </div>

      <div className={CARD}>
        <h2 className="mb-2 text-sm font-bold text-brand">Question types</h2>
        <div className="space-y-1.5">
          {form.types.map((t) => (
            <div key={t.id} className="flex items-center gap-2">
              <input
                value={t.name}
                maxLength={40}
                aria-label="Type name"
                onChange={(e) => change({ types: form.types.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)) })}
                className={INPUT}
              />
              {form.types.length > 1 && !form.questions.some((q) => q.typeId === t.id) && (
                <button type="button" className={REMOVE} onClick={() => change({ types: form.types.filter((x) => x.id !== t.id) })}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-2">
          <input value={newType} maxLength={40} placeholder="New type" aria-label="New type" onChange={(e) => setNewType(e.target.value)} className={INPUT} />
          <button type="button" onClick={addType} className={LINK}>
            Add
          </button>
        </div>
        <p className="mt-2 text-xs text-[#666]">
          Results show one score for each type. Totals by speaker, topic and format use the types with those names.
        </p>
      </div>

      {error && <p className="text-sm text-[#dc3545]">{error}</p>}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-md bg-brand px-5 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          <BusyLabel busy={busy}>Save</BusyLabel>
        </button>
        {saved && <span className="text-sm text-[#155724]">Saved.</span>}
      </div>
    </div>
  );
}
