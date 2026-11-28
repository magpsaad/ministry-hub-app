"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import type { AttendanceBundle } from "@/lib/attendance";
import type { University } from "@/lib/universities";
import type { ServantOption } from "@/lib/servants";
import type { GroupSummary } from "@/lib/groups";
import { AVG_MODES, averageFor, eventIsFor, formatSheetDate } from "@/lib/attendance-average";
import { useMyAssigned } from "@/components/MyAssignedContext";
import { setCohortFilterEnabledGroups, useCohortFilter } from "@/components/CohortFilter";
import { MemberDetailLink } from "@/components/members/MemberDetailLink";
import { setAttendanceAction } from "@/app/g/[groupId]/attendance/actions";
import { AttendanceHistoryModal } from "./AttendanceHistoryModal";
import { AverageControls, useAvgChoice } from "./AverageControls";
import { UndoBar, type UndoInfo } from "@/components/attendance/UndoBar";

/** What the Member Detail modal needs, so the attendance-history popup's
 * name can link back to the youth's record (owner-requested) -- the same
 * inputs the Member List hands its cards, with edit rights resolved per
 * cohort (`canEditAll` for Admin/General Coordinator, else only cohorts
 * listed in `editableGroupIds`; someone can be Read-Only at one cohort and
 * have a real role at another). */
export type AttendanceMemberRecordContext = {
  groups: GroupSummary[];
  groupLabel: string;
  universities: University[];
  universityLabel: string;
  programLabel: string;
  servants: ServantOption[];
  canDelete: boolean;
  canEditAll: boolean;
  editableGroupIds: string[];
  currentUserName: string;
};

const PROXIMITY_BADGE: Record<string, string> = {
  Local: "bg-[#d1ecf1] text-[#0c5460]",
  Regional: "bg-[#fff3cd] text-[#856404]",
  Abroad: "bg-[#f8d7da] text-[#721c24]",
  Unknown: "bg-[#e2e3e5] text-[#383d41]",
};

const STATUS_RANK: Record<"Present" | "Absent" | "Never Attended", number> = {
  Present: 0,
  Absent: 1,
  "Never Attended": 2,
};

type SortKey = "name" | "proximity" | "avg" | "status";

/** REQUIREMENTS.md §6.5 -- date picker + Present/Absent/"Never Attended"
 * table. The whole bundle (roster + every attendance row) is fetched once
 * server-side; switching the selected date is a pure client-side
 * recomputation, no round trip. Only Present is a real per-date write (a
 * row exists or doesn't); "Never Attended" is an automatic badge that
 * fully replaces "Absent" for anyone with zero attendance history.
 * Respects "My Assigned List" (§6.2) like every other tab. */
export function AttendanceInteractive({
  groupId,
  bundle,
  memberLabel,
  showProximity,
  currentUserId,
  memberRecord,
  readOnlyAttendanceGroupIds = [],
}: {
  groupId: string;
  bundle: AttendanceBundle;
  memberLabel: string;
  showProximity: boolean;
  currentUserId: string;
  memberRecord: AttendanceMemberRecordContext;
  /** Migration 0118: groups this person only has Read-only access to, where
   * the ministry lets Read-only take attendance (empty when it doesn't). */
  readOnlyAttendanceGroupIds?: string[];
}) {
  const { myAssignedOnly, hydrated } = useMyAssigned();
  // Combined view: the header's cohort checkboxes (CohortFilter). With a
  // single group there's nothing to filter (memberRecord.groups is empty).
  const cohortGroupIds = useMemo(() => memberRecord.groups.map((g) => g.id), [memberRecord.groups]);
  const cohort = useCohortFilter(cohortGroupIds);
  const [attendanceByMember, setAttendanceByMember] = useState(bundle.attendanceByMember);
  const [eventsByMember, setEventsByMember] = useState(bundle.eventsByMember);
  // Owner-approved (10 Oct 2026, migration 0111): Service / Events / Both
  // over a period, remembered on this device.
  const [avgChoice, setAvgChoice] = useAvgChoice("youth", bundle.todayDate);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  // Owner-approved (11 Oct 2026): Present without asking, Absent still
  // asks; either way a 4-second Undo bar.
  const [undo, setUndo] = useState<UndoInfo | null>(null);
  const closeUndo = useCallback(() => setUndo(null), []);
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDesc, setSortDesc] = useState(false);
  const [excludeVisitors, setExcludeVisitors] = useState(false);
  const [historyMember, setHistoryMember] = useState<{ id: string; full_name: string } | null>(null);
  const [, startTransition] = useTransition();

  // Owner-reported (QA R-1): Read-Only access could click Present/Absent.
  // Only people who can edit a member's group get the toggle.
  const editableGroups = useMemo(() => new Set(memberRecord.editableGroupIds), [memberRecord.editableGroupIds]);
  function canToggle(groupIdOfMember: string) {
    return memberRecord.canEditAll || editableGroups.has(groupIdOfMember) || readOnlyAttendanceGroupIds.includes(groupIdOfMember);
  }

  // An event counts toward Events % once it's over or someone was there --
  // including anyone marked here since the page loaded.
  const events = useMemo(() => {
    const attended = new Set(Object.values(eventsByMember).flat());
    return bundle.events.map((e) => (e.held || attended.has(e.id) ? { ...e, held: true } : e));
  }, [bundle.events, eventsByMember]);

  // The % for the chosen switch and period (lib/attendance-average.ts),
  // worked out here so a change shows straight away (owner-reported, QA S-5).
  function averageOf(m: { id: string; group_id: string; join_date: string | null }) {
    return averageFor({
      choice: avgChoice,
      today: bundle.todayDate,
      joinDate: m.join_date,
      usingAppSince: bundle.usingAppSince,
      groupIds: [m.group_id],
      serviceDates: bundle.serviceWeekdayDates,
      presentDates: new Set(attendanceByMember[m.id] ?? []),
      events,
      presentEvents: new Set(eventsByMember[m.id] ?? []),
    });
  }

  // "Date" (owner-approved): service days show the date, events the date
  // and the event's name. Values: "d:<date>" or "e:<event id>".
  const dateOptions = useMemo(() => {
    const options = bundle.trackedDates.map((d) => ({
      value: `d:${d}`,
      date: d,
      label: d === bundle.todayDate ? `${formatSheetDate(d)} (Today)` : formatSheetDate(d),
    }));
    if (bundle.todayAvailable && !bundle.trackedDates.includes(bundle.todayDate)) {
      options.push({ value: `d:${bundle.todayDate}`, date: bundle.todayDate, label: `${formatSheetDate(bundle.todayDate)} (Today)` });
    }
    for (const e of bundle.events) options.push({ value: `e:${e.id}`, date: e.date, label: `${formatSheetDate(e.date)} – ${e.title}` });
    return options.sort((a, b) => (a.date === b.date ? a.value.localeCompare(b.value) : a.date < b.date ? 1 : -1));
  }, [bundle.trackedDates, bundle.todayDate, bundle.todayAvailable, bundle.events]);

  const [selected, setSelected] = useState(dateOptions[0]?.value ?? `d:${bundle.todayDate}`);
  const selectedEvent = selected.startsWith("e:") ? (bundle.events.find((e) => e.id === selected.slice(2)) ?? null) : null;
  const date = selectedEvent ? selectedEvent.date : selected.slice(2);
  const selectedLabel = dateOptions.find((o) => o.value === selected)?.label ?? date;

  function isPresent(memberId: string): boolean {
    return selectedEvent
      ? (eventsByMember[memberId] ?? []).includes(selectedEvent.id)
      : (attendanceByMember[memberId] ?? []).includes(date);
  }

  // Owner-requested (10 Oct 2026): while an event is picked, the header's
  // group checkboxes grey out the groups it isn't for.
  useEffect(() => {
    setCohortFilterEnabledGroups(selectedEvent?.groupIds ?? null);
  }, [selectedEvent]);
  useEffect(() => () => setCohortFilterEnabledGroups(null), []);

  function statusLabel(memberId: string): "Present" | "Absent" | "Never Attended" {
    if (isPresent(memberId)) return "Present";
    const ever = (attendanceByMember[memberId] ?? []).length > 0 || (eventsByMember[memberId] ?? []).length > 0;
    return ever ? "Absent" : "Never Attended";
  }

  function handleSort(key: SortKey) {
    if (key === sortKey) setSortDesc((v) => !v);
    else {
      setSortKey(key);
      setSortDesc(false);
    }
  }

  /** Saves one mark and shows it on the sheet; true when it worked. */
  async function saveMark(
    memberId: string,
    present: boolean,
    target: { event: typeof selectedEvent; date: string },
  ): Promise<boolean> {
    const result = await setAttendanceAction(memberId, groupId, target.date, present, target.event?.id ?? null);
    if (result.error) {
      alert(result.error);
      return false;
    }
    const key = target.event ? target.event.id : target.date;
    const update = (prev: Record<string, string[]>) => {
      const list = prev[memberId] ?? [];
      const without = list.filter((x) => x !== key);
      return { ...prev, [memberId]: present ? [...without, key] : without };
    };
    if (target.event) setEventsByMember(update);
    else setAttendanceByMember(update);
    return true;
  }

  function handleToggle(memberId: string, fullName: string) {
    const nextPresent = !isPresent(memberId);
    if (!nextPresent && !confirm(`Mark ${fullName} as absent for ${selectedLabel}?`)) return;
    const target = { event: selectedEvent, date };
    setTogglingId(memberId);
    startTransition(async () => {
      const ok = await saveMark(memberId, nextPresent, target);
      setTogglingId(null);
      if (!ok) return;
      setUndo({
        id: Date.now(),
        message: `${fullName} marked ${nextPresent ? "Present" : "Absent"}`,
        undo: () => saveMark(memberId, !nextPresent, target),
      });
    });
  }


  const visible = useMemo(() => {
    let filtered =
      hydrated && myAssignedOnly ? bundle.members.filter((m) => m.assigned_servant_id === currentUserId) : bundle.members;
    // Ticks on greyed-out groups don't count while an event is picked.
    const event = selectedEvent;
    const ticked = event ? cohort.selected.filter((id) => eventIsFor(event, [id])) : cohort.selected;
    if (cohort.isFiltered && ticked.length > 0) filtered = filtered.filter((m) => (event ? ticked.includes(m.group_id) : cohort.matches(m.group_id)));
    if (excludeVisitors) filtered = filtered.filter((m) => !m.is_visitor);
    // An event lists only the groups it's for (and anyone already marked).
    if (event) filtered = filtered.filter((m) => eventIsFor(event, [m.group_id]) || isPresent(m.id));
    // Owner-requested (28 Nov 2026): sort by the % column. Each % is worked
    // out once; N/A always goes last, either way round.
    const pct = sortKey === "avg" ? new Map(filtered.map((m) => [m.id, averageOf(m).percent])) : null;
    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (pct) {
        const pa = pct.get(a.id) ?? null;
        const pb = pct.get(b.id) ?? null;
        if (pa === null || pb === null) {
          if (pa !== pb) return pa === null ? 1 : -1;
          return a.full_name.localeCompare(b.full_name);
        }
        if (pa !== pb) return sortDesc ? pb - pa : pa - pb;
        return a.full_name.localeCompare(b.full_name);
      } else if (sortKey === "name") cmp = a.full_name.localeCompare(b.full_name);
      else if (sortKey === "proximity") cmp = a.proximity.localeCompare(b.proximity);
      else cmp = STATUS_RANK[statusLabel(a.id)] - STATUS_RANK[statusLabel(b.id)];
      return sortDesc ? -cmp : cmp;
    });
    return sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bundle.members, hydrated, myAssignedOnly, cohort, excludeVisitors, currentUserId, sortKey, sortDesc, selected, attendanceByMember, eventsByMember, avgChoice, events]);

  function sortIndicator(key: SortKey) {
    return sortKey === key ? (sortDesc ? " ▼" : " ▲") : "";
  }

  if (dateOptions.length === 0) {
    return (
      <div className="mt-4 rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-6 text-center text-sm text-[#666]">
        No dates are tracked yet for this group, and today isn&rsquo;t open for attendance until the
        configured cutoff time (or until someone checks in via the QR code).
      </div>
    );
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center gap-2">
        <label htmlFor="attendance-date" className="text-sm font-semibold text-[#333]">
          Date
        </label>
        <select
          id="attendance-date"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
          className="min-w-0 max-w-full rounded-md border border-[#ddd] px-3 py-2 text-sm focus:border-brand focus:outline-none"
        >
          {dateOptions.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <label className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-[#333]">
          <input type="checkbox" checked={excludeVisitors} onChange={(e) => setExcludeVisitors(e.target.checked)} />
          Exclude visitors
        </label>
      </div>
      <AverageControls choice={avgChoice} onChange={setAvgChoice} today={bundle.todayDate} />

      <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-[#f5f5f5] text-left text-[#666]">
              <th className="px-4 py-2">
                <button type="button" onClick={() => handleSort("name")} className="font-semibold hover:underline">
                  {memberLabel}
                  {sortIndicator("name")}
                </button>
              </th>
              {showProximity && (
                <th className="px-4 py-2">
                  <button type="button" onClick={() => handleSort("proximity")} className="font-semibold hover:underline">
                    Proximity
                    {sortIndicator("proximity")}
                  </button>
                </th>
              )}
              <th className="px-4 py-2 whitespace-nowrap">
                <button type="button" onClick={() => handleSort("avg")} className="font-semibold hover:underline">
                  {AVG_MODES.find((x) => x.value === avgChoice.mode)?.column}
                  {sortIndicator("avg")}
                </button>
              </th>
              <th className="px-4 py-2 text-right">
                <button type="button" onClick={() => handleSort("status")} className="font-semibold hover:underline">
                  Status
                  {sortIndicator("status")}
                </button>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f0f0f0]">
            {visible.map((m) => {
              const status = statusLabel(m.id);
              const avgPercent = averageOf(m).percent;
              const statusClass =
                status === "Present"
                  ? "bg-[#d4edda] text-[#155724]"
                  : status === "Absent"
                    ? "bg-[#f8d7da] text-[#721c24]"
                    : "bg-[#fff3cd] text-[#856404]";
              return (
                <tr key={m.id}>
                  <td className="px-4 py-2.5">
                    {/* Owner-requested: the name opens the youth's details, as on the Dashboard. */}
                    <MemberDetailLink
                      memberId={m.id}
                      groupId={groupId}
                      groups={memberRecord.groups}
                      groupLabel={memberRecord.groupLabel}
                      universities={memberRecord.universities}
                      universityLabel={memberRecord.universityLabel}
                      programLabel={memberRecord.programLabel}
                      servants={memberRecord.servants}
                      memberLabel={memberLabel}
                      canDelete={memberRecord.canDelete}
                      canEdit={memberRecord.canEditAll || memberRecord.editableGroupIds.includes(m.group_id)}
                      currentUserName={memberRecord.currentUserName}
                      className="font-medium text-brand hover:underline text-left"
                    >
                      {m.full_name}
                    </MemberDetailLink>
                    {m.is_visitor && (
                      <span className="ml-2 rounded-full bg-[#ffe5cc] text-[#b35900] text-[10px] font-semibold px-2 py-0.5 align-middle">
                        Visitor
                      </span>
                    )}
                  </td>
                  {showProximity && (
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${PROXIMITY_BADGE[m.proximity]}`}>
                        {m.proximity}
                      </span>
                    </td>
                  )}
                  <td className="px-4 py-2.5">
                    {avgPercent === null ? (
                      <span className="text-[#666]">N/A</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setHistoryMember({ id: m.id, full_name: m.full_name })}
                        className="text-brand font-semibold hover:underline"
                      >
                        {avgPercent}%
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {canToggle(m.group_id) ? (
                      <button
                        type="button"
                        disabled={togglingId === m.id}
                        onClick={() => handleToggle(m.id, m.full_name)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold disabled:opacity-50 hover:brightness-95 ${statusClass}`}
                      >
                        {status}
                      </button>
                    ) : (
                      <span
                        title="View only"
                        className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${statusClass}`}
                      >
                        {status}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {visible.length === 0 && (
              <tr>
                <td colSpan={showProximity ? 4 : 3} className="px-4 py-6 text-center text-[#666]">
                  No {memberLabel.toLowerCase()}s to show.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <UndoBar info={undo} onClose={closeUndo} />
      {historyMember && (
        <AttendanceHistoryModal
          fullName={historyMember.full_name}
          title={
            <MemberDetailLink
              memberId={historyMember.id}
              groupId={groupId}
              groups={memberRecord.groups}
              groupLabel={memberRecord.groupLabel}
              universities={memberRecord.universities}
              universityLabel={memberRecord.universityLabel}
              programLabel={memberRecord.programLabel}
              servants={memberRecord.servants}
              memberLabel={memberLabel}
              canDelete={memberRecord.canDelete}
              canEdit={
                memberRecord.canEditAll ||
                memberRecord.editableGroupIds.includes(
                  bundle.members.find((m) => m.id === historyMember.id)?.group_id ?? "",
                )
              }
              currentUserName={memberRecord.currentUserName}
              className="hover:underline text-left"
            >
              {historyMember.full_name}
            </MemberDetailLink>
          }
          dates={(() => {
            const m = bundle.members.find((x) => x.id === historyMember.id);
            return m ? averageOf(m).rows : [];
          })()}
          onClose={() => setHistoryMember(null)}
        />
      )}
    </div>
  );
}
