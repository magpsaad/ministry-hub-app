/** Youth Feedback (migration 0139, FEEDBACK_PLAN.md) -- types and the
 * sums the results page shows. No server code here: the browser uses the
 * same functions for totals across nights. */

export type FeedbackRole = "admin" | "general_coordinator" | "sub_coordinator" | "servant";
export type QuestionKind = "faces" | "choice" | "text";
export type Choice = { id: string; label: string; removed?: boolean };
export type FeedbackType = { id: string; name: string };
export type FeedbackQuestion = {
  id: string;
  typeId: string;
  wording: string;
  kind: QuestionKind;
  required: boolean;
  choices: Choice[];
};
export type FeedbackSettings = {
  enabled: boolean;
  roles: FeedbackRole[];
  types: FeedbackType[];
  questions: FeedbackQuestion[];
};

export type PollForm =
  | { state: "invalid" | "off" | "closed" }
  | {
      state: "open";
      date: string;
      session: { speaker: string | null; topic: string | null; format: string | null } | null;
      questions: Omit<FeedbackQuestion, "typeId">[];
    };

/** Results only show for a night with at least this many answers (the
 * database never sends less). */
export const MIN_ANSWERS = 5;
export const COMMENT_MAX = 300;

export type FeedbackNight = {
  date: string;
  speaker: string | null;
  topic: string | null;
  format: string | null;
  /** null for someone who may enter details but not see results. */
  count: number | null;
  faces: { q: string; n: number; sum: number }[];
  choices: { q: string; c: string; n: number }[];
  comments: { id: string; q: string; text: string }[];
};
export type FeedbackResults = {
  canView: boolean;
  canManage: boolean;
  today: string;
  types: FeedbackType[];
  questions: Omit<FeedbackQuestion, "required">[];
  nights: FeedbackNight[];
};

type Nights = Pick<FeedbackNight, "faces" | "choices">[];

/** Every answer counts equally: all the faces answers of this type's
 * questions, across these nights. null when there are none. */
export function typeScore(nights: Nights, questions: FeedbackResults["questions"], typeId: string): number | null {
  const ids = new Set(questions.filter((q) => q.typeId === typeId && q.kind === "faces").map((q) => q.id));
  return average(nights, (q) => ids.has(q));
}

export function questionScore(nights: Nights, questionId: string): number | null {
  return average(nights, (q) => q === questionId);
}

function average(nights: Nights, wanted: (q: string) => boolean): number | null {
  let n = 0;
  let sum = 0;
  for (const night of nights) {
    for (const f of night.faces) {
      if (!wanted(f.q)) continue;
      n += f.n;
      sum += f.sum;
    }
  }
  return n ? sum / n : null;
}

export type Share = { id: string; label: string; n: number; percent: number };

/** How a multiple-choice question's answers split across these nights,
 * with how many answered it. */
export function choiceShares(nights: Nights, question: FeedbackResults["questions"][number]) {
  const counts = new Map<string, number>();
  let total = 0;
  for (const night of nights) {
    for (const c of night.choices) {
      if (c.q !== question.id) continue;
      counts.set(c.c, (counts.get(c.c) ?? 0) + c.n);
      total += c.n;
    }
  }
  const shares: Share[] = question.choices
    .filter((c) => !c.removed || counts.has(c.id))
    .map((c) => ({
      id: c.id,
      label: c.label,
      n: counts.get(c.id) ?? 0,
      percent: total ? Math.round(((counts.get(c.id) ?? 0) / total) * 100) : 0,
    }));
  return { total, shares };
}

export type TotalsBy = "speaker" | "topic" | "format";
export const NOT_ENTERED = "Not entered";

/** Nights grouped by speaker, topic or format. Only nights with enough
 * answers count. Spelling differences in capitals or spaces don't split a
 * line. */
export function groupNights(nights: FeedbackNight[], by: TotalsBy) {
  const groups = new Map<string, { name: string; nights: FeedbackNight[]; answers: number }>();
  for (const night of nights) {
    if ((night.count ?? 0) < MIN_ANSWERS) continue;
    const name = night[by]?.trim() || NOT_ENTERED;
    const key = name.toLowerCase().replace(/\s+/g, " ");
    const g = groups.get(key) ?? { name, nights: [], answers: 0 };
    g.nights.push(night);
    g.answers += night.count ?? 0;
    groups.set(key, g);
  }
  return [...groups.values()];
}

export type Period = "year" | "quarter" | "all";

/** The first date a period includes ('' for all time). A service year
 * starts on 1 September. */
export function periodStart(period: Period, today: string): string {
  const [y, m, d] = today.split("-").map(Number);
  if (period === "year") return `${m >= 9 ? y : y - 1}-09-01`;
  if (period === "quarter") return new Date(Date.UTC(y, m - 4, d)).toISOString().slice(0, 10);
  return "";
}

export function formatNight(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-CA", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** May this person open the results page (to see results, or to enter
 * session details)? For showing menu links only -- the database decides. */
export function feedbackLinkVisible(
  enabled: boolean,
  roles: string[],
  access: { isAdmin: boolean; isGeneralCoordinator: boolean; roles: { role: string }[] },
): boolean {
  if (!enabled) return false;
  if (access.isAdmin || access.isGeneralCoordinator) return true;
  return access.roles.some((r) => roles.includes(r.role));
}
