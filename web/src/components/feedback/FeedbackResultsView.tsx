"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteFeedbackCommentAction,
  removeFeedbackSessionAction,
  saveFeedbackSessionAction,
} from "@/app/feedback/actions";
import { BusyLabel, LinkSpinner } from "@/components/PendingButton";
import {
  MIN_ANSWERS,
  NOT_ENTERED,
  choiceShares,
  formatNight,
  groupNights,
  periodStart,
  questionScore,
  typeScore,
  type FeedbackNight,
  type FeedbackResults,
  type Period,
  type TotalsBy,
} from "@/lib/youth-feedback";

const CARD = "rounded-xl bg-white p-4 shadow-[0_4px_20px_rgba(0,0,0,0.06)]";
const INPUT = "w-full rounded-md border border-[#ddd] px-2 py-1.5 text-base text-[#333]";
const BUTTON = "rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60";
const LINK = "text-xs font-semibold text-brand underline disabled:opacity-60";
// The two buttons on the page's top row: one size for both.
const TOP_BUTTON =
  "inline-flex h-9 items-center whitespace-nowrap rounded-md bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-dark shadow-[0_2px_4px_rgba(0,0,0,0.15)]";
const FORMATS = ["Talk", "Discussion", "Workshop", "Q&A"];
const BY: [TotalsBy, string][] = [
  ["speaker", "Speaker"],
  ["topic", "Topic"],
  ["format", "Format"],
];

type Details = { date: string; speaker: string; topic: string; format: string };

/** The next service date from today (today included). */
function nextService(today: string, serviceWeekday: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  const iso = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + ((serviceWeekday - iso + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/** Runs one save at a time, then reloads the page's figures. */
function useSave() {
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(key: string, action: () => Promise<{ error: string | null }>): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(key);
    setError(null);
    const res = await action().catch(() => ({ error: "That didn’t save. Please try again." }));
    running.current = false;
    setBusy(null);
    if (res.error) setError(res.error);
    else router.refresh();
    return !res.error;
  }
  return { busy, error, run };
}

export function FeedbackResultsView({
  results,
  serviceWeekday,
  managersLabel,
}: {
  results: FeedbackResults;
  serviceWeekday: number;
  managersLabel: string;
}) {
  const { canView, canManage, nights, types, questions, today } = results;
  const [view, setView] = useState<"night" | "totals">("night");
  const [editing, setEditing] = useState<Details | null>(null);
  const { busy, error, run } = useSave();

  // Types that have something to show in any night.
  const scoredTypes = types.filter((t) => questions.some((q) => q.typeId === t.id && q.kind === "faces"));

  const used = (field: TotalsBy) => [...new Set(nights.map((n) => n[field]).filter(Boolean) as string[])];

  const startEdit = (n?: FeedbackNight) =>
    setEditing(
      n
        ? { date: n.date, speaker: n.speaker ?? "", topic: n.topic ?? "", format: n.format ?? "" }
        : { date: nextService(today, serviceWeekday), speaker: "", topic: "", format: "" },
    );

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const ok = await run("session", () =>
      saveFeedbackSessionAction(editing.date, editing.speaker, editing.topic, editing.format),
    );
    if (ok) setEditing(null);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        {canManage && !editing ? (
          <button type="button" onClick={() => startEdit()} className={TOP_BUTTON}>
            Add session details
          </button>
        ) : (
          <span />
        )}
        <Link href="/feedback/qr" className={TOP_BUTTON}>
          Feedback QR Code
          <LinkSpinner />
        </Link>
      </div>

      {editing && (
        <form onSubmit={save} className={`${CARD} space-y-2`}>
          <label className="block text-xs font-semibold text-[#666]">
            Date
            <input type="date" required value={editing.date} onChange={(e) => setEditing({ ...editing, date: e.target.value })} className={INPUT} />
          </label>
          {BY.map(([field, label]) => (
            <label key={field} className="block text-xs font-semibold text-[#666]">
              {label}
              <input
                value={editing[field]}
                list={`feedback-${field}`}
                maxLength={field === "topic" ? 150 : field === "speaker" ? 80 : 60}
                onChange={(e) => setEditing({ ...editing, [field]: e.target.value })}
                className={INPUT}
              />
              <datalist id={`feedback-${field}`}>
                {(field === "format" ? [...new Set([...used(field), ...FORMATS])] : used(field)).map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </label>
          ))}
          <div className="flex items-center gap-3 pt-1">
            <button type="submit" disabled={busy !== null} className={BUTTON}>
              <BusyLabel busy={busy === "session"}>Save</BusyLabel>
            </button>
            <button type="button" onClick={() => setEditing(null)} className={LINK}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && <p className="text-sm text-[#dc3545]">{error}</p>}

      {!canView && <p className="text-sm text-[#666]">You can enter session details. Results are not shared with your role.</p>}

      {canView && (
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#eaeaea] p-1">
          {(["night", "totals"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`rounded-md py-1.5 text-sm font-semibold ${view === v ? "bg-white text-brand shadow" : "text-[#666]"}`}
            >
              {v === "night" ? "By night" : "Totals"}
            </button>
          ))}
        </div>
      )}

      {view === "totals" && canView ? (
        <Totals results={results} scoredTypes={scoredTypes} />
      ) : nights.length === 0 ? (
        <div className={`${CARD} text-center text-sm text-[#666]`}>
          Nothing yet. Show the feedback QR code at the end of a session
          {canManage ? "" : `, or ask ${managersLabel} to add its details`}.
        </div>
      ) : (
        nights.map((n) => (
          <details key={n.date} className={CARD}>
            <summary className="cursor-pointer list-none">
              <p className="text-sm font-bold text-[#333]">{formatNight(n.date)}</p>
              <p className="text-xs text-[#666]">
                {[n.speaker, n.topic, n.format].filter(Boolean).join(", ") || "Session details not entered"}
              </p>
              {canView && (
                <p className="mt-1 text-xs text-[#666]">
                  {n.count} {n.count === 1 ? "answer" : "answers"}
                  {(n.count ?? 0) < MIN_ANSWERS && `, results show from ${MIN_ANSWERS}`}
                </p>
              )}
              {canView && (n.count ?? 0) >= MIN_ANSWERS && (
                <Scores items={scoredTypes.map((t) => [t.name, typeScore([n], questions, t.id)])} />
              )}
            </summary>

            <div className="mt-3 space-y-3 border-t border-[#eee] pt-3">
              {canView &&
                (n.count ?? 0) >= MIN_ANSWERS &&
                types.map((t) => {
                  const mine = questions.filter((q) => q.typeId === t.id);
                  const rows = mine.map((q) => {
                    if (q.kind === "faces") {
                      const score = questionScore([n], q.id);
                      return score === null ? null : (
                        <p key={q.id} className="text-sm text-[#333]">
                          {q.wording} <strong>{score.toFixed(1)}</strong>
                        </p>
                      );
                    }
                    if (q.kind === "choice") {
                      const { total, shares } = choiceShares([n], q);
                      return total === 0 ? null : <Shares key={q.id} title={q.wording} total={total} shares={shares} />;
                    }
                    const comments = n.comments.filter((c) => c.q === q.id);
                    return comments.length === 0 ? null : (
                      <div key={q.id}>
                        <p className="text-sm text-[#333]">{q.wording}</p>
                        <ul className="mt-1 space-y-1">
                          {comments.map((c) => (
                            <li key={c.id} className="flex items-start justify-between gap-2 rounded-md bg-[#f7f7f7] px-2 py-1.5 text-sm text-[#444]">
                              <span className="min-w-0 break-words">{c.text}</span>
                              {canManage && (
                                <button
                                  type="button"
                                  disabled={busy !== null}
                                  onClick={() => {
                                    if (window.confirm("Delete this written answer? This can’t be undone.")) {
                                      void run(c.id, () => deleteFeedbackCommentAction(c.id));
                                    }
                                  }}
                                  className="shrink-0 text-xs font-semibold text-[#dc3545] underline disabled:opacity-60"
                                >
                                  <BusyLabel busy={busy === c.id}>Delete</BusyLabel>
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  });
                  return rows.every((r) => r === null) ? null : (
                    <section key={t.id} className="space-y-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-brand">{t.name}</h3>
                      {rows}
                    </section>
                  );
                })}
              {canManage && (
                <div className="flex gap-4">
                  <button
                    type="button"
                    className={LINK}
                    onClick={() => {
                      startEdit(n);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  >
                    Edit details
                  </button>
                  {n.count === 0 && (
                    <button
                      type="button"
                      disabled={busy !== null}
                      className={LINK}
                      onClick={() => void run(n.date, () => removeFeedbackSessionAction(n.date))}
                    >
                      <BusyLabel busy={busy === n.date}>Remove</BusyLabel>
                    </button>
                  )}
                </div>
              )}
            </div>
          </details>
        ))
      )}
    </div>
  );
}

function Scores({ items }: { items: [string, number | null][] }) {
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {items
        .filter((i): i is [string, number] => i[1] !== null)
        .map(([name, score]) => (
          <span key={name} className="rounded-full bg-brand/10 px-2 py-0.5 text-xs text-[#333]">
            {name} <strong>{score.toFixed(1)}</strong>
          </span>
        ))}
    </span>
  );
}

function Shares({ title, total, shares }: { title: string; total: number; shares: { id: string; label: string; n: number; percent: number }[] }) {
  return (
    <div>
      <p className="text-sm text-[#333]">{title}</p>
      {shares.map((s) => (
        <div key={s.id} className="mt-1">
          <p className="text-xs text-[#666]">
            {s.label}: <strong>{s.percent}%</strong>, {s.n} of {total}
          </p>
          <div className="h-1.5 rounded-full bg-[#eee]">
            <div className="h-1.5 rounded-full bg-brand" style={{ width: `${s.percent}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function Totals({ results, scoredTypes }: { results: FeedbackResults; scoredTypes: FeedbackResults["types"] }) {
  const { nights, types, questions, today } = results;
  const [by, setBy] = useState<TotalsBy>("speaker");
  const [period, setPeriod] = useState<Period>("year");
  const [sort, setSort] = useState<"score" | "name" | "nights">("score");

  const from = periodStart(period, today);
  const inPeriod = nights.filter((n) => n.date >= from && (n.count ?? 0) >= MIN_ANSWERS);
  // The type this view is about, found by its name ("Speaker", "Topic",
  // "Format"); a ministry that renamed it just gets all scores side by side.
  const mainType = types.find((t) => t.name.trim().toLowerCase() === by);
  const choiceQuestions = questions.filter((q) => q.kind === "choice");

  const lines = groupNights(inPeriod, by)
    .map((g) => ({ ...g, score: mainType ? typeScore(g.nights, questions, mainType.id) : null }))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "nights"
          ? b.nights.length - a.nights.length
          : (b.score ?? -1) - (a.score ?? -1),
    );

  const select = "rounded-md border border-[#ddd] bg-white px-2 py-1.5 text-sm text-[#333]";

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Totals by" value={by} onChange={(e) => setBy(e.target.value as TotalsBy)} className={select}>
          {BY.map(([v, label]) => (
            <option key={v} value={v}>
              By {label.toLowerCase()}
            </option>
          ))}
        </select>
        <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className={select}>
          <option value="year">This service year</option>
          <option value="quarter">Last 3 months</option>
          <option value="all">All time</option>
        </select>
        <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} className={select}>
          <option value="score">Highest score</option>
          <option value="name">Name</option>
          <option value="nights">Most nights</option>
        </select>
      </div>
      <p className="text-xs text-[#666]">Only nights with {MIN_ANSWERS} or more answers are counted.</p>

      {lines.length === 0 ? (
        <div className={`${CARD} text-center text-sm text-[#666]`}>No nights to total in this period.</div>
      ) : (
        lines.map((g) => {
          // The type's own choice question stands in when it has no score.
          const mainChoice = mainType && g.score === null ? choiceQuestions.find((q) => q.typeId === mainType.id) : undefined;
          const top = mainChoice ? [...choiceShares(g.nights, mainChoice).shares].sort((a, b) => b.n - a.n)[0] : undefined;
          const answers = g.answers;
          return (
            <details key={`${by}:${g.name}`} className={CARD}>
              <summary className="cursor-pointer list-none">
                <p className="flex items-baseline justify-between gap-2">
                  <span className={`min-w-0 text-sm font-bold ${g.name === NOT_ENTERED ? "text-[#999]" : "text-[#333]"}`}>{g.name}</span>
                  {g.score !== null && <span className="text-lg font-bold text-brand">{g.score.toFixed(1)}</span>}
                </p>
                {top && top.n > 0 && (
                  <p className="text-xs text-[#333]">
                    Most chose {top.label} ({top.percent}%)
                  </p>
                )}
                <p className="text-xs text-[#666]">
                  {g.nights.length} {g.nights.length === 1 ? "night" : "nights"}, {answers} answers
                </p>
                <Scores items={scoredTypes.filter((t) => t.id !== mainType?.id).map((t) => [t.name, typeScore(g.nights, questions, t.id)])} />
              </summary>
              <div className="mt-3 space-y-3 border-t border-[#eee] pt-3">
                {choiceQuestions.map((q) => {
                  const { total, shares } = choiceShares(g.nights, q);
                  return total === 0 ? null : <Shares key={q.id} title={q.wording} total={total} shares={shares} />;
                })}
                <ul className="space-y-1 text-xs text-[#666]">
                  {g.nights.map((n) => {
                    const score = mainType ? typeScore([n], questions, mainType.id) : null;
                    return (
                      <li key={n.date}>
                        {[formatNight(n.date), n.topic, n.speaker].filter(Boolean).join(", ")}
                        {score !== null && <strong> {score.toFixed(1)}</strong>}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </details>
          );
        })
      )}

      {choiceQuestions.map((q) => {
        const { total, shares } = choiceShares(inPeriod, q);
        return total === 0 ? null : (
          <div key={q.id} className={CARD}>
            <h3 className="mb-1 text-xs font-bold uppercase tracking-wide text-brand">All nights in this period</h3>
            <Shares title={q.wording} total={total} shares={shares} />
          </div>
        );
      })}
    </>
  );
}
