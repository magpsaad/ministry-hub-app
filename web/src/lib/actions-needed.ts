import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { fetchAllRows } from "@/lib/pagination";
import { getAppSettings } from "@/lib/app-settings";
import { getActiveMinistry } from "@/lib/ministry-context";
import { cachedActionsNeededConfig } from "@/lib/ministry-cache";
import { isOnServiceWeekday } from "@/lib/attendance-window";
import { dateKeyInZone, shiftDateKey, todayInZone } from "@/lib/timezone";

export type ActionsNeededMember = {
  id: string;
  full_name: string;
  photo_path: string | null;
  phone: string | null;
  assigned_servant_id: string | null;
  assignedServantName: string | null;
  proximity: "Local" | "Regional" | "Abroad" | "Unknown";
  presenceCount: number;
  currentConsecutiveAbsences: number;
  lastOutreachDate: string | null;
  group_id: string;
};

/** A youth who came to their class's previous service but missed the last
 * one (owner-requested 27 Dec 2026, migration 0137). */
export type MissedLastServiceMember = Pick<
  ActionsNeededMember,
  | "id"
  | "full_name"
  | "photo_path"
  | "phone"
  | "assigned_servant_id"
  | "assignedServantName"
  | "proximity"
  | "lastOutreachDate"
  | "group_id"
> & {
  /** "YYYY-MM-DD": the class's previous service, which they came to. */
  cameOn: string;
  /** "YYYY-MM-DD": the last service, which they missed. */
  missedOn: string;
};

type ConfigRow = { proximity: string; min_presence_count: number; min_absence_weeks: number; min_outreach_weeks: number };

/** For the Dashboard's "?" help text -- generated from these same live
 * values (REQUIREMENTS.md §6.9), never hardcoded, so an Admin editing a
 * threshold on the config screen immediately updates what's explained here.
 * React.cache()-memoized per request: the Dashboard page and
 * getActionsNeeded() below share one query. */
/** From the shared settings copy (owner-approved 17 Oct 2026,
 * lib/ministry-cache.ts); saving the thresholds refreshes it. */
export const getActionsNeededConfig = cache(async (): Promise<ConfigRow[]> =>
  // A failed read isn't kept; the page carries on with no thresholds, as before.
  cachedActionsNeededConfig<ConfigRow>(await getActiveMinistry()).catch(() => []),
);

/**
 * REQUIREMENTS.md §7.1 -- for each active, non-visitor member: presence_count
 * (trailing ctions_needed_lookback_months, 12 by default), current_consecutive_absences (owner-defined formula:
 * floor((today - last_present_date) / 7), all-time, not windowed), and
 * whether their outreach is stale (never, or older than that proximity's
 * min_outreach_weeks). Flagged iff all three thresholds hold at once, per
 * the member's proximity-based config.
 *
 * `missedLastService` (0137) comes from the same rows, no extra read.
 */
export async function getActionsNeeded(
  groupId: string,
): Promise<{ longAbsent: ActionsNeededMember[]; missedLastService: MissedLastServiceMember[] }> {
  const supabase = await createClient();

  // Paged: a single read stops at PostgREST's 1,000-row cap (21 Nov 2026,
  // the 1,135-youth Upper Room); `id` keeps the pages stable.
  const [members, config, appSettings] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("members")
        .select(
          "id, full_name, photo_path, phone, is_visitor, assigned_servant_id, created_at, assigned_servant:profiles(full_name), university:universities(proximity)",
        )
        .eq("group_id", groupId)
        .eq("status", "active")
        .order("id")
        .range(from, to),
    ),
    getActionsNeededConfig(),
    getAppSettings(),
  ]);

  const activeNonVisitors = (members as unknown as ActionsNeededInputMember[]).filter((m) => !m.is_visitor);
  if (activeNonVisitors.length === 0) return { longAbsent: [], missedLastService: [] };
  const memberIds = activeNonVisitors.map((m) => m.id);

  // One all-time attendance read (paged -- a cohort easily exceeds
  // PostgREST's 1000-row cap, lib/pagination.ts) and one outreach read, run
  // in parallel. The look-back presence count is derived from the same
  // all-time rows (it used to be a second, separately paged query), and the
  // outreach read is now paged too (it was silently capped at 1000 rows).
  //
  // "Weeks absent" is plain calendar math from the member's TRUE all-time
  // last-present date (owner-reported: counting tracked service occurrences
  // diverged badly from real elapsed time), which is why the all-time rows
  // are needed at all.
  //
  // Both reads filter by the youth's group through a join, NOT
  // `.in("member_id", memberIds)`: a 1,000-youth group (Upper Room, 20 Nov
  // 2026) made that a ~39 KB address the Supabase API rejects with "Bad
  // Request", so the Dashboard failed to load (owner-reported). The rows are
  // then narrowed to the active non-visitor youths above.
  const idSet = new Set(memberIds);
  const [allPresentRowsRaw, outreachRowsRaw] = await Promise.all([
    fetchAllRows((from, to) =>
      supabase
        .from("attendance_records")
        .select("member_id, service_date, member:members!inner(group_id, status)")
        .eq("attendee_type", "member")
        .is("event_id", null) // service days only (event attendance, 0111)
        .eq("member.group_id", groupId)
        .eq("member.status", "active")
        .order("service_date", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    fetchAllRows((from, to) =>
      supabase
        .from("outreach_entries")
        .select("member_id, occurred_at, member:members!inner(group_id, status)")
        .eq("member.group_id", groupId)
        .eq("member.status", "active")
        .order("occurred_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);
  const allPresentRows = allPresentRowsRaw.filter((r) => r.member_id && idSet.has(r.member_id));
  const outreachRows = outreachRowsRaw.filter((r) => idSet.has(r.member_id));

  const longAbsent = computeActionsNeeded(
    activeNonVisitors.map((m) => ({ ...m, group_id: groupId })),
    allPresentRows,
    outreachRows,
    config,
    appSettings.proximity_enabled,
    appSettings.actions_needed_lookback_months,
    appSettings.timezone,
  );
  const missedLastService = appSettings.missed_last_service_cards
    ? computeMissedLastService(
        // Visitors too: one marked present shows the class took attendance.
        (members as unknown as ActionsNeededInputMember[]).map((m) => ({ ...m, group_id: groupId })),
        allPresentRowsRaw,
        outreachRows,
        longAbsent,
        appSettings.service_weekday,
        appSettings.proximity_enabled,
        appSettings.timezone,
      )
    : [];
  return { longAbsent, missedLastService };
}

/** A youth as computeActionsNeeded() needs them (the select above). */
export type ActionsNeededInputMember = {
  id: string;
  full_name: string;
  photo_path: string | null;
  phone: string | null;
  is_visitor: boolean | null;
  assigned_servant_id: string | null;
  created_at: string | null;
  assigned_servant: { full_name: string } | null;
  university: { proximity?: string } | null;
  group_id: string;
};

/** The Actions Needed rule itself, from rows already read: active non-visitor
 * youths, their attendance (newest first) and outreach (newest first).
 * Shared by the single-group Dashboard and the combined one, which reads
 * every group's rows at once. */
export function computeActionsNeeded(
  activeNonVisitors: ActionsNeededInputMember[],
  allPresentRows: { member_id: string | null; service_date: string }[],
  outreachRows: { member_id: string; occurred_at: string }[],
  config: ConfigRow[],
  proximityEnabled: boolean,
  lookbackMonths: number,
  timeZone: string,
): ActionsNeededMember[] {
  const configByProximity = new Map(config.map((c: ConfigRow) => [c.proximity, c]));

  // Look-back for presenceCount: App Settings' actions_needed_lookback_months
  // (was a fixed 12 months -- MULTI_TENANT_PLAN.md §10, A12).
  // From the ministry's calendar day, not the server's UTC one.
  const cutoffISO = shiftDateKey(todayInZone(timeZone), { months: -lookbackMonths });

  const presentByMember = new Map<string, Set<string>>();
  const lastPresentByMember = new Map<string, string>();
  for (const row of allPresentRows) {
    if (!row.member_id) continue;
    if (!lastPresentByMember.has(row.member_id)) lastPresentByMember.set(row.member_id, row.service_date);
    if (row.service_date >= cutoffISO) {
      if (!presentByMember.has(row.member_id)) presentByMember.set(row.member_id, new Set());
      presentByMember.get(row.member_id)!.add(row.service_date);
    }
  }
  const latestOutreachByMember = new Map<string, string>();
  for (const row of outreachRows) {
    if (!latestOutreachByMember.has(row.member_id)) latestOutreachByMember.set(row.member_id, row.occurred_at);
  }

  const now = Date.now();
  const results: ActionsNeededMember[] = [];

  for (const m of activeNonVisitors) {
    // Proximity turned off in App Settings: everyone is Local, judged by the
    // Local thresholds alone, whatever their school happens to be tagged.
    const proximity = (proximityEnabled ? (m.university?.proximity ?? "Unknown") : "Local") as ActionsNeededMember["proximity"];
    const cfg = configByProximity.get(proximity);
    if (!cfg) continue;

    const memberDates = presentByMember.get(m.id) ?? new Set<string>();
    const presenceCount = memberDates.size;

    // Reference point for "weeks absent": their true last-present date, or
    // (for someone with NO presence on record at all -- a real, reachable
    // case since Abroad's min_presence_count config is 0) the date they
    // joined, so a never-attended member still gets a meaningful "weeks
    // absent" instead of an arbitrary/undefined one.
    const referenceDate = lastPresentByMember.get(m.id) ?? m.created_at?.slice(0, 10) ?? null;
    const currentConsecutiveAbsences = referenceDate
      ? Math.floor((now - new Date(`${referenceDate}T00:00:00Z`).getTime()) / (7 * 86400000))
      : 0;

    const lastOutreach = latestOutreachByMember.get(m.id) ?? null;
    const outreachIsStale =
      !lastOutreach || now - new Date(lastOutreach).getTime() > cfg.min_outreach_weeks * 7 * 86400000;

    if (
      presenceCount >= cfg.min_presence_count &&
      currentConsecutiveAbsences >= cfg.min_absence_weeks &&
      outreachIsStale
    ) {
      results.push({
        id: m.id,
        full_name: m.full_name,
        photo_path: m.photo_path,
        phone: m.phone,
        assigned_servant_id: m.assigned_servant_id,
        assignedServantName: m.assigned_servant?.full_name ?? null,
        proximity,
        presenceCount,
        currentConsecutiveAbsences,
        lastOutreachDate: lastOutreach,
        group_id: m.group_id,
      });
    }
  }

  return results;
}

/**
 * Owner-requested (27 Dec 2026, migration 0137): youths who came to their
 * class's previous service but missed the last one. Same rule as the weekly
 * recap's missed_last_service() in the database -- change both together.
 *
 * - The last service is the latest service weekday BEFORE today: nobody is
 *   flagged while attendance is still being taken, and the next service day
 *   clears the cards.
 * - A class that took no attendance that day is skipped. Its previous
 *   service is the last one it did take attendance on, so a cancelled week
 *   hides nobody.
 * - Outreach logged on the missed day or later clears the card.
 * - A youth already flagged by the long-absence rule keeps just that card.
 *
 * `members` includes visitors (never flagged themselves); `outreachRows` is
 * newest first.
 */
export function computeMissedLastService(
  members: ActionsNeededInputMember[],
  attendanceRows: { member_id: string | null; service_date: string }[],
  outreachRows: { member_id: string; occurred_at: string }[],
  longAbsent: { id: string }[],
  serviceWeekday: number,
  proximityEnabled: boolean,
  timeZone: string,
): MissedLastServiceMember[] {
  const today = todayInZone(timeZone);
  if (isOnServiceWeekday(today, serviceWeekday)) return [];
  let missedOn = shiftDateKey(today, { days: -1 });
  while (!isOnServiceWeekday(missedOn, serviceWeekday)) missedOn = shiftDateKey(missedOn, { days: -1 });

  const groupOf = new Map(members.map((m) => [m.id, m.group_id]));
  const tookAttendance = new Set<string>();
  const previousService = new Map<string, string>();
  const presentOn = new Set<string>();
  for (const { member_id, service_date } of attendanceRows) {
    const gid = member_id ? groupOf.get(member_id) : undefined;
    if (!gid || service_date > missedOn) continue;
    presentOn.add(`${member_id}|${service_date}`);
    if (service_date === missedOn) tookAttendance.add(gid);
    else if (service_date > (previousService.get(gid) ?? "") && isOnServiceWeekday(service_date, serviceWeekday))
      previousService.set(gid, service_date);
  }

  const latestOutreach = new Map<string, string>();
  for (const r of outreachRows) if (!latestOutreach.has(r.member_id)) latestOutreach.set(r.member_id, r.occurred_at);
  const alreadyFlagged = new Set(longAbsent.map((m) => m.id));

  const results: MissedLastServiceMember[] = [];
  for (const m of members) {
    const cameOn = previousService.get(m.group_id);
    if (m.is_visitor || !cameOn || !tookAttendance.has(m.group_id) || alreadyFlagged.has(m.id)) continue;
    if (!presentOn.has(`${m.id}|${cameOn}`) || presentOn.has(`${m.id}|${missedOn}`)) continue;
    const lastOutreach = latestOutreach.get(m.id) ?? null;
    if (lastOutreach && dateKeyInZone(lastOutreach, timeZone) >= missedOn) continue;
    results.push({
      id: m.id,
      full_name: m.full_name,
      photo_path: m.photo_path,
      phone: m.phone,
      assigned_servant_id: m.assigned_servant_id,
      assignedServantName: m.assigned_servant?.full_name ?? null,
      proximity: (proximityEnabled ? (m.university?.proximity ?? "Unknown") : "Local") as ActionsNeededMember["proximity"],
      lastOutreachDate: lastOutreach,
      group_id: m.group_id,
      cameOn,
      missedOn,
    });
  }
  return results;
}
