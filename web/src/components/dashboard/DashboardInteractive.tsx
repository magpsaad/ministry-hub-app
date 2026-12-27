"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { University } from "@/lib/universities";
import type { ServantOption } from "@/lib/servants";
import type { BirthdayMember, DashboardStatsData, NewlyAssignedMember, UnassignedMember } from "@/lib/dashboard";
import type { ActionsNeededMember, MissedLastServiceMember } from "@/lib/actions-needed";
import type { FollowUpDueEntry } from "@/lib/outreach";
import { useMyAssigned } from "@/components/MyAssignedContext";
import { useCohortFilter } from "@/components/CohortFilter";
import { memberPhotoUrl } from "@/lib/storage";
import { CollapsibleSection } from "@/components/CollapsibleSection";
import { setSessionString, useSessionString } from "@/components/useSessionFlag";
import { AssignServantSelect } from "@/components/members/AssignServantSelect";
import { MemberDetailLink } from "@/components/members/MemberDetailLink";
import { OutreachQuickLink } from "@/components/outreach/OutreachQuickLink";
import { ViewOutreachEntryModal } from "@/components/outreach/ViewOutreachEntryModal";
import { AddOutreachModal } from "@/components/outreach/AddOutreachModal";
import { PhoneLink } from "@/components/PhoneLink";
import {
  CakeIcon,
  UserPlusIcon,
  UsersIcon,
  UserXIcon,
  CalendarCheckIcon,
  CalendarXIcon,
  AlertTriangleIcon,
  InfoIcon,
} from "@/components/icons";
import { dismissNewAssignmentAction } from "@/app/g/[groupId]/members/actions";
import { dismissFollowUpAction } from "@/app/g/[groupId]/outreach/actions";
import { useTimezone } from "@/components/TimezoneProvider";
import { useRoleLabels } from "@/components/RoleLabelsProvider";
import { formatDateKey, formatDateTimeInZone } from "@/lib/timezone";
import { PROXIMITY_BADGE } from "@/lib/proximity-badge";
import type { GroupSummary } from "@/lib/groups";
import type { ServantTeamRow } from "@/lib/servant-team";
import { DEFAULT_START_OPEN, dashboardPanelNames, type DashboardStartOpen } from "@/lib/dashboard-prefs";
import { MyServantsTeam } from "@/components/dashboard/MyServantsTeam";
import { BirthdayPromptCard } from "@/components/dashboard/BirthdayPromptCard";

type ActionsNeededConfigRow = {
  proximity: string;
  min_presence_count: number;
  min_absence_weeks: number;
  min_outreach_weeks: number;
};

type BirthdayWindowDays = { before: number; after: number };

/** Date-of-birth and follow_up_due are ISO date-only strings ("YYYY-MM-DD").
 * `new Date(iso)` parses that as UTC midnight, then local getters shift it
 * back a day in any timezone behind UTC -- parse the components by hand
 * instead (same fix as lib/dashboard.ts's getUpcomingBirthdays). */
function formatBirthdayDate(iso: string) {
  const [, month, day] = iso.split("-").map(Number);
  return new Date(2000, month - 1, day).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatIsoDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
}

/** "Sep 19", or "Sep 19, 2025" when it isn't this year. Components parsed by
 * hand for the same UTC-shift reason as formatBirthdayDate above. */
function formatJoinDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(year !== new Date().getFullYear() ? { year: "numeric" } : {}),
  });
}

function windowPhrase(days: number) {
  if (days === 0) return "today";
  if (days % 7 === 0) {
    const weeks = days / 7;
    return weeks === 1 ? "1 week" : `${weeks} weeks`;
  }
  return days === 1 ? "1 day" : `${days} days`;
}

/** "the next 2 weeks" / "the last week" -- no "1 week" after next/last. */
function spanPhrase(days: number) {
  return days === 7 ? "week" : days === 1 ? "day" : windowPhrase(days);
}

function Avatar({ photoUrl, fullName }: { photoUrl: string | null; fullName: string }) {
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" src={photoUrl} alt={fullName} className="h-10 w-10 rounded-full object-cover shrink-0" />
  ) : (
    <div className="h-10 w-10 shrink-0 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center">
      {fullName.split(" ").map((w) => w[0]).slice(0, 2).join("")}
    </div>
  );
}

type ActionsNeededCard =
  | { kind: "outreach"; sortKey: string; data: ActionsNeededMember }
  | { kind: "missed_last"; sortKey: string; data: MissedLastServiceMember }
  | { kind: "birthday"; sortKey: string; data: BirthdayMember }
  | { kind: "newly_assigned"; sortKey: string; data: NewlyAssignedMember }
  | { kind: "follow_up"; sortKey: string; data: FollowUpDueEntry };

/** The Actions Needed list of youths with no servant. */
const UNASSIGNED = "unassigned";

export function DashboardInteractive({
  groupId,
  statsData,
  birthdays,
  birthdayWindowDays,
  unassigned,
  actionsNeeded,
  missedLastService,
  missedLastServiceOn,
  actionsNeededConfig,
  actionsNeededLookbackMonths,
  proximityEnabled,
  universityLabel,
  programLabel,
  newlyAssigned,
  followUpsDue,
  servants,
  universities,
  memberLabel,
  canDelete,
  canEdit,
  currentUserId,
  currentUserName,
  combinedGroupIds,
  combinedGroups = [],
  groupLabel = "Group",
  canEditAll = false,
  editableGroupIds = [],
  startOpen = DEFAULT_START_OPEN,
  servantTeam = [],
  isGeneralCoordinator = false,
  isCoordinator = false,
  servantAbsenceWeeks = 3,
  servantQuietDays = 15,
  askBirthday = false,
  signInKey = "",
}: {
  groupId: string;
  statsData: DashboardStatsData;
  birthdays: BirthdayMember[];
  birthdayWindowDays: BirthdayWindowDays;
  unassigned: UnassignedMember[];
  actionsNeeded: ActionsNeededMember[];
  /** Came to the class's previous service, missed the last one (0137). */
  missedLastService: MissedLastServiceMember[];
  missedLastServiceOn: boolean;
  actionsNeededConfig: ActionsNeededConfigRow[];
  actionsNeededLookbackMonths: number;
  proximityEnabled: boolean;
  universityLabel: string;
  programLabel: string;
  newlyAssigned: NewlyAssignedMember[];
  followUpsDue: FollowUpDueEntry[];
  servants: ServantOption[];
  universities: University[];
  memberLabel: string;
  canDelete: boolean;
  /** Owner-reported (Read-Only role bug follow-up): whether the Member
   * Detail modal's Edit button shows for this cohort -- Dashboard is
   * single-cohort, so unlike the Members list this is just one flag. */
  canEdit: boolean;
  currentUserId: string;
  currentUserName: string;
  /** Combined view (owner-requested 30 Sep 2026): its groups. Every item
   * then carries its own group, the header's cohort checkboxes narrow
   * every section (CohortFilter), and edit rights and the servants offered
   * are decided per youth's own group. */
  combinedGroupIds?: string[];
  /** Owner-reported (11 Oct 2026, HSY): a youth opened from the combined
   * Dashboard showed an empty group -- the record needs the view's groups
   * (and this ministry's word for them), as the Youth List already passes. */
  combinedGroups?: GroupSummary[];
  groupLabel?: string;
  canEditAll?: boolean;
  editableGroupIds?: string[];
  /** Owner-requested (15 Oct 2026, migration 0116): which panels start
   * open, from My Settings -> Dashboard (all collapsed unless chosen). */
  startOpen?: DashboardStartOpen;
  /** My Servants Team (0116) -- empty for anyone who isn't a Coordinator
   * or General Coordinator. */
  servantTeam?: ServantTeamRow[];
  isGeneralCoordinator?: boolean;
  servantAbsenceWeeks?: number;
  servantQuietDays?: number;
  /** Any Coordinator, General Coordinator or System Admin: their Actions
   * Needed lists all start collapsed. */
  isCoordinator?: boolean;
  /** The one-time "When is your birthday?" card (0116). */
  askBirthday?: boolean;
  /** This sign-in: panels opened or closed are remembered until it ends. */
  signInKey?: string;
}) {
  const timeZone = useTimezone();
  const L = useRoleLabels();
  const router = useRouter();
  const { myAssignedOnly, hydrated } = useMyAssigned();
  const applyFilter = hydrated && myAssignedOnly;
  const combined = combinedGroupIds !== undefined;
  const cohort = useCohortFilter(combinedGroupIds ?? []);
  const inCohort = (gid: string | null | undefined) => !cohort.isFiltered || (!!gid && cohort.matches(gid));
  const canEditFor = (gid: string | null | undefined) =>
    !combined ? canEdit : canEditAll || (!!gid && editableGroupIds.includes(gid));
  // Only that youth's own group's servants can be assigned to them.
  const servantsFor = (gid: string) => (!combined ? servants : servants.filter((s) => s.groups.some((g) => g.id === gid)));
  const [showHelp, setShowHelp] = useState(false);
  const [showBirthdayHelp, setShowBirthdayHelp] = useState(false);
  // Owner-requested (15 Oct 2026): clearer panel names, in this ministry's words.
  const panelNames = dashboardPanelNames(memberLabel, L.servants);
  const [viewingEntry, setViewingEntry] = useState<FollowUpDueEntry | null>(null);
  const [outreachForFollowUp, setOutreachForFollowUp] = useState<FollowUpDueEntry | null>(null);
  const [dismissPending, startDismiss] = useTransition();

  function handleDismissNewAssignment(memberId: string) {
    startDismiss(async () => {
      await dismissNewAssignmentAction(memberId, groupId);
      router.refresh();
    });
  }

  function handleDismissFollowUp(entryId: string) {
    startDismiss(async () => {
      await dismissFollowUpAction(groupId, entryId);
      router.refresh();
    });
  }

  const stats = useMemo(() => {
    const inView = statsData.rows.filter((r) => inCohort(r.group_id));
    const rows = applyFilter ? inView.filter((r) => r.assigned_servant_id === currentUserId) : inView;
    const totalMembers = rows.length;
    const neverAttended = rows.filter((r) => !r.everAttended).length;
    const presentLastServiceDate = statsData.lastServiceDate ? rows.filter((r) => r.presentLastService).length : null;
    // Owner-reported: Total = Present + Absent + Never Attended -- Absent
    // used to be "everyone not present" (totalMembers - present), which
    // silently folded in everyone who's never attended at all, inflating
    // it and double-counting them against the separate Never Attended
    // card.
    const absentLastServiceDate = statsData.lastServiceDate ? totalMembers - (presentLastServiceDate ?? 0) - neverAttended : null;
    return { totalMembers, neverAttended, presentLastServiceDate, absentLastServiceDate };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
  }, [statsData, applyFilter, currentUserId, cohort]);

  // Owner-requested (16 Oct 2026): under the Overview cards, which groups
  // took no attendance at all on the last service day (one youth marked
  // counts as taken), or that they all did. Ignores "My Assigned List".
  const attendanceNote = useMemo(() => {
    const day = statsData.lastServiceDate;
    if (!day) return null;
    const [y, m, d] = day.split("-").map(Number);
    const dayText = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    const taken = new Set(statsData.rows.filter((r) => r.presentLastService).map((r) => r.group_id));
    if (!combined) {
      return taken.size > 0
        ? { ok: true, text: `Attendance was taken on ${dayText}.` }
        : { ok: false, text: `No attendance was taken on ${dayText}.` };
    }
    const withMembers = new Set(statsData.rows.map((r) => r.group_id));
    // The hidden pre-entry and hand-over groups don't take attendance.
    const missing = combinedGroups.filter((g) => !g.is_terminal && inCohort(g.id) && withMembers.has(g.id) && !taken.has(g.id));
    return missing.length === 0
      ? { ok: true, text: `Every ${groupLabel.toLowerCase()} took attendance on ${dayText}.` }
      : { ok: false, text: `No attendance was taken on ${dayText} for: ${missing.map((g) => g.name).join(", ")}.` };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
  }, [statsData, combined, combinedGroups, groupLabel, cohort]);

  const filteredBirthdays = birthdays.filter(
    (m) => inCohort(m.group_id) && (!applyFilter || m.assigned_servant_id === currentUserId),
  );
  const filteredUnassigned = applyFilter
    ? [] // unassigned members can never be "mine"
    : // Owner-requested (11 Oct 2026): alphabetical.
      unassigned.filter((m) => inCohort(m.group_id)).sort((a, b) => a.full_name.localeCompare(b.full_name));

  const visibleOutreachNeeded = useMemo(
    () => actionsNeeded.filter((m) => inCohort(m.group_id) && (!applyFilter || m.assigned_servant_id === currentUserId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
    [actionsNeeded, applyFilter, currentUserId, cohort],
  );
  const visibleMissedLast = useMemo(
    () => missedLastService.filter((m) => inCohort(m.group_id) && (!applyFilter || m.assigned_servant_id === currentUserId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
    [missedLastService, applyFilter, currentUserId, cohort],
  );
  // Owner-requested (24 Oct 2026): a "newly assigned to you" card is for that
  // servant only -- never shown to the group's other servants or coordinators.
  const visibleNewlyAssigned = useMemo(
    () => newlyAssigned.filter((m) => inCohort(m.group_id) && m.assigned_servant_id === currentUserId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
    [newlyAssigned, applyFilter, currentUserId, cohort],
  );
  // Owner-requested (24 Oct 2026): a follow-up card is for the person who set
  // the follow-up only -- never shown to anyone else looking at the group.
  const visibleFollowUps = useMemo(
    () => followUpsDue.filter((f) => inCohort(f.member_group_id) && f.servant_id === currentUserId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
    [followUpsDue, applyFilter, currentUserId, cohort],
  );
  // Owner-requested (27 Dec 2026): the signed-in person's own youths'
  // birthdays show again in their Actions Needed list, for whoever doesn't
  // look at the Birthdays panel. Never anyone else's.
  const myBirthdays = useMemo(
    () => birthdays.filter((m) => inCohort(m.group_id) && m.assigned_servant_id === currentUserId),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inCohort follows `cohort`
    [birthdays, currentUserId, cohort],
  );
  const totalActionsNeeded =
    visibleOutreachNeeded.length +
    visibleMissedLast.length +
    visibleNewlyAssigned.length +
    visibleFollowUps.length +
    myBirthdays.length;

  // Owner-requested (15 Oct 2026): a summary line under each panel's title,
  // shown expanded or collapsed, like My Servants Team's -- never a part
  // that's zero ("0 assigned to you").
  const memberWord = memberLabel.toLowerCase();
  const members = (n: number) => `${n} ${memberWord}${n === 1 ? "" : "s"}`;
  const upcomingBirthdays = filteredBirthdays.filter((m) => m.daysFromToday >= 0).length;
  const recentBirthdays = filteredBirthdays.length - upcomingBirthdays;
  const birthdayParts: string[] = [];
  if (upcomingBirthdays > 0)
    birthdayParts.push(`${upcomingBirthdays} birthday${upcomingBirthdays === 1 ? "" : "s"} coming up in the next ${spanPhrase(birthdayWindowDays.after)}`);
  if (recentBirthdays > 0)
    birthdayParts.push(
      upcomingBirthdays > 0
        ? `and ${recentBirthdays} in the last ${spanPhrase(birthdayWindowDays.before)}`
        : `${recentBirthdays} birthday${recentBirthdays === 1 ? "" : "s"} in the last ${spanPhrase(birthdayWindowDays.before)}`,
    );
  const birthdaysSummary =
    birthdayParts.join(", ") ||
    `No birthdays in the next ${spanPhrase(birthdayWindowDays.after)} or the last ${spanPhrase(birthdayWindowDays.before)}`;
  const registrationsSummary =
    filteredUnassigned.length > 0
      ? `${members(filteredUnassigned.length)} ${filteredUnassigned.length === 1 ? "has" : "have"} not been assigned to a ${L.servantLower}`
      : `All ${memberWord}s have been assigned to a ${L.servantLower}`;
  const outreachCount = visibleOutreachNeeded.length;
  const actionsTop: string[] = [];
  if (outreachCount > 0) actionsTop.push(`${members(outreachCount)} need${outreachCount === 1 ? "s" : ""} outreach`);
  if (visibleMissedLast.length > 0) actionsTop.push(`${outreachCount > 0 ? visibleMissedLast.length : members(visibleMissedLast.length)} missed last service`);
  // The second line is just this person's own.
  const myOutreach = actionsNeeded.filter((m) => inCohort(m.group_id) && m.assigned_servant_id === currentUserId).length;
  const myMissed = missedLastService.filter((m) => inCohort(m.group_id) && m.assigned_servant_id === currentUserId).length;
  const myNew = newlyAssigned.filter((m) => inCohort(m.group_id) && m.assigned_servant_id === currentUserId).length;
  const myFollowUps = followUpsDue.filter((x) => inCohort(x.member_group_id) && x.servant_id === currentUserId).length;
  const firstName = currentUserName.split(" ")[0];
  const myParts: string[] = [];
  if (myOutreach > 0) myParts.push(`${myOutreach} need${myOutreach === 1 ? "s" : ""} your outreach`);
  if (myMissed > 0) myParts.push(`${myMissed} missed last service`);
  if (myNew > 0) myParts.push(`${myNew} assigned to you`);
  if (myFollowUps > 0) myParts.push(`${myFollowUps} need${myFollowUps === 1 ? "s" : ""} follow-up${myFollowUps === 1 ? "" : "s"}`);
  if (myBirthdays.length > 0) myParts.push(`${myBirthdays.length} birthday${myBirthdays.length === 1 ? "" : "s"}`);
  const actionsSummary = (
    <>
      <div>{actionsTop.join(", ") || "Nothing needs action right now"}</div>
      <div>{`${firstName}: ${myParts.join(", ") || "nothing for you right now"}`}</div>
    </>
  );

  const actionsNeededByServant = useMemo(() => {
    const lists = new Map<string, { id: string; name: string; cards: ActionsNeededCard[] }>();
    const push = (id: string | null, name: string | null, card: ActionsNeededCard) => {
      const key = id ?? UNASSIGNED;
      if (!lists.has(key)) lists.set(key, { id: key, name: id ? (name ?? "Unknown") : "Unassigned", cards: [] });
      lists.get(key)!.cards.push(card);
    };
    for (const m of visibleOutreachNeeded) {
      push(m.assigned_servant_id, m.assignedServantName, { kind: "outreach", sortKey: m.full_name, data: m });
    }
    for (const m of visibleMissedLast) {
      push(m.assigned_servant_id, m.assignedServantName, { kind: "missed_last", sortKey: m.full_name, data: m });
    }
    for (const m of myBirthdays) {
      push(m.assigned_servant_id, m.assigned_servant?.full_name ?? null, { kind: "birthday", sortKey: m.full_name, data: m });
    }
    for (const m of visibleNewlyAssigned) {
      push(m.assigned_servant_id, m.assignedServantName, { kind: "newly_assigned", sortKey: m.full_name, data: m });
    }
    for (const f of visibleFollowUps) {
      push(f.servant_id, f.servant_name, { kind: "follow_up", sortKey: f.member_name, data: f });
    }
    for (const l of lists.values()) l.cards.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    return Array.from(lists.values()).sort((a, b) =>
      a.id === UNASSIGNED ? 1 : b.id === UNASSIGNED ? -1 : a.name.localeCompare(b.name),
    );
  }, [visibleOutreachNeeded, visibleMissedLast, myBirthdays, visibleNewlyAssigned, visibleFollowUps]);

  // Owner-requested (27 Dec 2026): each servant's list expands and collapses.
  // All start collapsed except the signed-in servant's own; a coordinator's
  // all start collapsed. Remembered until the sign-in ends, like the panels.
  const listsKey = `actions-lists:${signInKey}:${groupId}`;
  const storedLists = useSessionString(listsKey);
  const listChoices = useMemo<Record<string, boolean>>(() => {
    try {
      return storedLists ? (JSON.parse(storedLists) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  }, [storedLists]);
  const isListExpanded = (id: string) => listChoices[id] ?? (!isCoordinator && id === currentUserId);
  const setLists = (ids: string[], expanded: boolean) =>
    setSessionString(listsKey, JSON.stringify({ ...listChoices, ...Object.fromEntries(ids.map((id) => [id, expanded])) }));
  const allListsExpanded = actionsNeededByServant.every((l) => isListExpanded(l.id));

  // The same card in Birthdays and, for the signed-in person's own youths,
  // in Actions Needed (owner-requested 27 Dec 2026).
  const birthdayCard = (m: BirthdayMember) => {
    const photoUrl = memberPhotoUrl(m.photo_path);
    return (
      <div key={`birthday-${m.id}`} className="rounded-lg bg-[#e2f0d9] border-l-4 border-[#28a745] p-3 flex items-center gap-3">
        <Avatar photoUrl={photoUrl} fullName={m.full_name} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <MemberDetailLink
              groups={combinedGroups}
              groupLabel={groupLabel}
              memberId={m.id}
              groupId={groupId}
              universities={universities} universityLabel={universityLabel} programLabel={programLabel}
              servants={servants}
              memberLabel={memberLabel}
              canDelete={canDelete}
              canEdit={canEditFor(m.group_id)}
              currentUserName={currentUserName}
              className="font-semibold text-brand hover:underline text-left truncate"
            >
              {m.full_name}
            </MemberDetailLink>
            <span className="text-[#28a745] font-medium text-sm shrink-0">
              {formatBirthdayDate(m.date_of_birth)}
            </span>
          </div>
          {/* Owner-requested (28 Nov 2026): the university on its own
              line (just the name, no label), and "Servant" instead
              of "Assigned Servant".
              Long names clip at the edge (no "…"). */}
          {m.university && (
            <p className="text-xs text-[#666] overflow-hidden whitespace-nowrap">
              {m.university.name}
            </p>
          )}
          <p className="text-xs text-[#666]">
            {L.servant}: {m.assigned_servant?.full_name ?? `No assigned ${L.servantLower}`}
          </p>
        </div>
        {canEditFor(m.group_id) && (
          <OutreachQuickLink
            memberId={m.id}
            memberName={m.full_name}
            memberPhone={m.phone}
            memberLabel={memberLabel}
            groupId={groupId}
            currentUserName={currentUserName}
            className="shrink-0 rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
          />
        )}
      </div>
    );
  };

  return (
    <div className="mt-4 space-y-6">
      {askBirthday && <BirthdayPromptCard />}

      <MyServantsTeam
        rows={servantTeam}
        isGeneralCoordinator={isGeneralCoordinator}
        absenceWeeks={servantAbsenceWeeks}
        quietDays={servantQuietDays}
        defaultOpen={startOpen.servant_team}
        signInKey={signInKey}
      />

      {/* Always open (owner-requested 15 Oct 2026). */}
      <section className="bg-white rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-brand mb-4">
          <UsersIcon className="h-5 w-5" /> {memberLabel} Overview
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
          <StatCard icon={<UsersIcon className="h-3.5 w-3.5" />} label={`Total ${memberLabel}s`} value={stats.totalMembers} />
          <StatCard icon={<CalendarCheckIcon className="h-3.5 w-3.5" />} label="Present Last Service" value={stats.presentLastServiceDate ?? "—"} />
          <StatCard icon={<CalendarXIcon className="h-3.5 w-3.5" />} label="Absent Last Service" value={stats.absentLastServiceDate ?? "—"} />
          <StatCard icon={<UserXIcon className="h-3.5 w-3.5" />} label="Never Attended" value={stats.neverAttended} />
        </div>
        {attendanceNote && (
          <p className={`mt-3 text-xs ${attendanceNote.ok ? "text-[#155724]" : "font-semibold text-[#856404]"}`}>
            {attendanceNote.ok ? "✓ " : "⚠ "}
            {attendanceNote.text}
          </p>
        )}
        {statsData.visitorCount > 0 && !cohort.isFiltered && (
          <p className="mt-3 text-xs text-[#666]">
            The above counts exclude {statsData.visitorCount} visitor{statsData.visitorCount === 1 ? "" : "s"}.
          </p>
        )}
      </section>

      <CollapsibleSection
        id={`birthdays-${groupId}`}
        signInKey={signInKey}
        defaultOpen={startOpen.birthdays}
        summary={birthdaysSummary}
        title={
          <span className="flex items-center gap-2">
            <CakeIcon className="h-5 w-5 shrink-0" /> {panelNames.birthdays}
            <button
              type="button"
              onClick={(e) => {
                // The title line expands and collapses the panel; this only explains it.
                e.stopPropagation();
                setShowBirthdayHelp(true);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label="Which birthdays show here?"
              className="shrink-0 text-[#888] hover:text-brand"
            >
              <InfoIcon className="h-5 w-5" />
            </button>
          </span>
        }
      >
        {filteredBirthdays.length === 0 ? (
          <p className="text-sm text-[#666]">
            No birthdays in the last {windowPhrase(birthdayWindowDays.before)} or the next{" "}
            {windowPhrase(birthdayWindowDays.after)}.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredBirthdays.map((m) => birthdayCard(m))}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id={`unassigned-${groupId}`}
        signInKey={signInKey}
        defaultOpen={startOpen.registrations}
        summary={registrationsSummary}
        title={
          <span className="flex items-center gap-2">
            <UserPlusIcon className="h-5 w-5" /> {panelNames.registrations}
          </span>
        }
      >
        {filteredUnassigned.length === 0 ? (
          <p className="text-sm text-[#666]">
            {applyFilter
              ? "No unassigned members can be “mine” — turn off My Assigned List to see them."
              : `All ${memberLabel.toLowerCase()}s have been assigned to ${L.servantsLower}.`}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {filteredUnassigned.map((m) => {
              const photoUrl = memberPhotoUrl(m.photo_path);
              return (
                <div key={m.id} className="rounded-lg bg-[#e3f2fd] border-l-4 border-[#1976d2] p-3 flex items-center gap-3">
                  <Avatar photoUrl={photoUrl} fullName={m.full_name} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 flex-wrap">
                      <MemberDetailLink
                        groups={combinedGroups}
                        groupLabel={groupLabel}
                        memberId={m.id}
                        groupId={groupId}
                        universities={universities} universityLabel={universityLabel} programLabel={programLabel}
                        servants={servants}
                        memberLabel={memberLabel}
                        canDelete={canDelete}
                        canEdit={canEditFor(m.group_id)}
                        currentUserName={currentUserName}
                        className="font-semibold text-brand hover:underline text-left truncate"
                      >
                        {m.full_name}
                      </MemberDetailLink>
                      {m.joinedOn && (
                        <span className="text-[10px] text-[#666]">joined {formatJoinDate(m.joinedOn)}</span>
                      )}
                    </div>
                    <p className="text-xs text-[#666] truncate">
                      {m.university?.name ?? "—"}
                      {m.program_of_study ? ` · ${m.program_of_study}` : ""}
                    </p>
                    {/* Owner-reported: the phone number was wrapping onto
                        extra lines on a narrow screen, squeezed by the
                        Assign button next to it -- truncate (with the
                        button's own shrink-0 + shorter label) keeps it on
                        one line, ellipsizing only in the unlikely case
                        there's still not enough room. */}
                    {m.phone && <PhoneLink phone={m.phone} className="text-xs truncate" />}
                  </div>
                  {canEditFor(m.group_id) && (
                    <AssignServantSelect memberId={m.id} groupId={groupId} memberGender={m.gender} servants={servantsFor(m.group_id)} />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id={`actions-needed-${groupId}`}
        signInKey={signInKey}
        defaultOpen={startOpen.actions_needed}
        summary={actionsSummary}
        title={
          <span className="flex items-center gap-2">
            <AlertTriangleIcon className="h-5 w-5 shrink-0" /> {panelNames.actions_needed}
            <button
              type="button"
              onClick={(e) => {
                // The title line opens and closes the panel; this only explains it.
                e.stopPropagation();
                setShowHelp(true);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              aria-label="What is Actions Needed?"
              className="shrink-0 text-[#888] hover:text-brand"
            >
              <InfoIcon className="h-5 w-5" />
            </button>
          </span>
        }
      >
        {totalActionsNeeded === 0 ? (
          <p className="text-sm text-[#666]">No outstanding Actions.</p>
        ) : (
          <div className="space-y-2">
            {actionsNeededByServant.length > 1 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setLists(actionsNeededByServant.map((l) => l.id), !allListsExpanded)}
                  className="text-xs font-semibold text-brand hover:underline"
                >
                  {allListsExpanded ? "Collapse all" : "Expand all"}
                </button>
              </div>
            )}
            {actionsNeededByServant.map(({ id, name, cards }) => (
              <div key={id}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isListExpanded(id)}
                    onClick={() => setLists([id], !isListExpanded(id))}
                    className="flex w-full items-center justify-between gap-3 rounded-md bg-[#f5f7fa] px-3 py-2 text-left text-sm font-bold text-brand hover:bg-[#e9edf3]"
                  >
                    <span className="min-w-0">
                      {name} <span className="font-normal text-[#666]">({cards.length})</span>
                    </span>
                    <span aria-hidden className="shrink-0 text-base leading-none text-[#333]">
                      {isListExpanded(id) ? "−" : "+"}
                    </span>
                  </button>
                </h3>
                {isListExpanded(id) && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {cards.map((card) => {
                    if (card.kind === "birthday") return birthdayCard(card.data);

                    if (card.kind === "outreach" || card.kind === "missed_last") {
                      const m = card.data;
                      const photoUrl = memberPhotoUrl(m.photo_path);
                      const nameLink = (
                        <MemberDetailLink
                          groups={combinedGroups}
                          groupLabel={groupLabel}
                          memberId={m.id}
                          groupId={groupId}
                          universities={universities} universityLabel={universityLabel} programLabel={programLabel}
                          servants={servants}
                          memberLabel={memberLabel}
                          canDelete={canDelete}
                          canEdit={canEditFor(m.group_id)}
                          currentUserName={currentUserName}
                          className="font-semibold text-brand hover:underline text-left truncate block"
                        >
                          {m.full_name}
                        </MemberDetailLink>
                      );
                      const lastOutreach = `Last outreach: ${m.lastOutreachDate ? formatDateTimeInZone(m.lastOutreachDate, timeZone, { year: "numeric", month: "short", day: "numeric" }) : "Never"}`;
                      // Owner-reported: Outreach was tucked below the text on
                      // the left, unlike Birthdays' Outreach button, which
                      // always sits on the right -- matched to it here.
                      const outreachButton = canEditFor(m.group_id) && (
                        <OutreachQuickLink
                          memberId={m.id}
                          memberName={m.full_name}
                          memberPhone={m.phone}
                          memberLabel={memberLabel}
                          groupId={groupId}
                          currentUserName={currentUserName}
                          className="shrink-0 rounded-md bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-dark"
                        />
                      );
                      if (card.kind === "missed_last") {
                        const { cameOn, missedOn, proximity } = card.data;
                        // Light orange, not the long absence's amber, and the
                        // proximity right of the name (owner-requested 27 Dec
                        // 2026). Name and chip have the card's full width, so
                        // names aren't cut short on phones.
                        return (
                          <div
                            key={`missed-${m.id}`}
                            className="rounded-lg bg-[#ffd3a3] border-l-4 border-[#dc3545] p-3 flex items-center gap-3"
                          >
                            <Avatar photoUrl={photoUrl} fullName={m.full_name} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                {nameLink}
                                {proximityEnabled && (
                                  <span
                                    className={`shrink-0 rounded-full border border-current px-2 py-px text-[11px] font-semibold ${PROXIMITY_BADGE[proximity]}`}
                                  >
                                    {proximity}
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs text-[#721c24]">
                                    Came {formatDateKey(cameOn, { month: "short", day: "numeric" })}, missed{" "}
                                    {formatDateKey(missedOn, { month: "short", day: "numeric" })}
                                  </p>
                                  <p className="text-xs text-[#444]">{lastOutreach}</p>
                                </div>
                                {outreachButton}
                              </div>
                            </div>
                          </div>
                        );
                      }
                      return (
                        <div
                          key={`outreach-${m.id}`}
                          className="rounded-lg bg-[#fff3cd] border-l-4 border-[#dc3545] p-3 flex items-center gap-3"
                        >
                          <Avatar photoUrl={photoUrl} fullName={m.full_name} />
                          <div className="min-w-0 flex-1">
                            {nameLink}
                            <p className="text-xs text-[#721c24]">
                              Absent for {card.data.currentConsecutiveAbsences} week{card.data.currentConsecutiveAbsences === 1 ? "" : "s"}
                            </p>
                            <p className="text-xs text-[#666]">{lastOutreach}</p>
                          </div>
                          {outreachButton}
                        </div>
                      );
                    }

                    if (card.kind === "newly_assigned") {
                      const m = card.data;
                      const photoUrl = memberPhotoUrl(m.photo_path);
                      return (
                        <div
                          key={`newly-${m.id}`}
                          className="rounded-lg bg-[#e3f2fd] border-l-4 border-[#1976d2] p-3 flex items-center gap-3"
                        >
                          <Avatar photoUrl={photoUrl} fullName={m.full_name} />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <MemberDetailLink
                                groups={combinedGroups}
                                groupLabel={groupLabel}
                                memberId={m.id}
                                groupId={groupId}
                                universities={universities} universityLabel={universityLabel} programLabel={programLabel}
                                servants={servants}
                                memberLabel={memberLabel}
                                canDelete={canDelete}
                                canEdit={canEditFor(m.group_id)}
                                currentUserName={currentUserName}
                                className="font-semibold text-brand hover:underline text-left truncate"
                              >
                                {m.full_name}
                              </MemberDetailLink>
                              <span className="text-[10px] text-[#666]">has been assigned to you</span>
                            </div>
                            <p className="text-xs text-[#666] truncate">
                              {m.university?.name ?? "—"}
                              {m.program_of_study ? ` · ${m.program_of_study}` : ""}
                            </p>
                            {m.phone && <PhoneLink phone={m.phone} className="text-xs" />}
                            {m.assigned_servant_id === currentUserId && (
                              <div className="mt-1">
                                <button
                                  type="button"
                                  onClick={() => handleDismissNewAssignment(m.id)}
                                  disabled={dismissPending}
                                  className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#666] border border-[#ddd] hover:bg-[#f5f5f5] disabled:opacity-60"
                                >
                                  Dismiss
                                </button>
                              </div>
                            )}
                          </div>
                          {/* Owner-reported: Outreach was tucked below the
                              text on the left, unlike Birthdays' Outreach
                              button, which always sits on the right --
                              matched to that same placement here. Dismiss
                              stays below the text (a secondary action, not
                              the card's primary one). */}
                          {canEditFor(m.group_id) && (
                            <OutreachQuickLink
                              memberId={m.id}
                              memberName={m.full_name}
                              memberPhone={m.phone}
                              memberLabel={memberLabel}
                              groupId={groupId}
                              currentUserName={currentUserName}
                              className="shrink-0 rounded-md bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-dark"
                            />
                          )}
                        </div>
                      );
                    }

                    const f = card.data;
                    const photoUrl = memberPhotoUrl(f.member_photo_path);
                    return (
                      <div
                        key={`followup-${f.id}`}
                        className="rounded-lg bg-[#f3e5f5] border-l-4 border-[#8e44ad] p-3 flex items-center gap-3"
                      >
                        <Avatar photoUrl={photoUrl} fullName={f.member_name} />
                        <div className="min-w-0 flex-1">
                          {/* Owner-reported: this card's name wasn't
                              clickable, unlike the other two card kinds in
                              this section -- matched to the same
                              MemberDetailLink pattern they already use. */}
                          <MemberDetailLink
                            groups={combinedGroups}
                            groupLabel={groupLabel}
                            memberId={f.member_id}
                            groupId={groupId}
                            universities={universities} universityLabel={universityLabel} programLabel={programLabel}
                            servants={servants}
                            memberLabel={memberLabel}
                            canDelete={canDelete}
                            canEdit={canEditFor(f.member_group_id)}
                            currentUserName={currentUserName}
                            className="font-semibold text-brand hover:underline text-left truncate block"
                          >
                            {f.member_name}
                          </MemberDetailLink>
                          <p className="text-xs text-[#6a1b7a]">
                            Your follow-up is due {f.follow_up_due ? formatIsoDate(f.follow_up_due) : "—"}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setViewingEntry(f)}
                              className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#6a1b7a] border border-[#8e44ad] hover:bg-[#f3e5f5]"
                            >
                              View original entry
                            </button>
                            {f.servant_id === currentUserId && (
                              <button
                                type="button"
                                onClick={() => handleDismissFollowUp(f.id)}
                                disabled={dismissPending}
                                className="rounded-md bg-white px-2.5 py-1 text-[11px] font-semibold text-[#666] border border-[#ddd] hover:bg-[#f5f5f5] disabled:opacity-60"
                              >
                                Dismiss
                              </button>
                            )}
                          </div>
                        </div>
                        {/* Owner-reported follow-up: Outreach right-
                            justified and vertically centered to match the
                            other Actions Needed cards exactly, while View
                            original entry/Dismiss stay together in their
                            own row on the left. */}
                        {/* Hidden for Read-Only access, like every other
                            outreach button (QA R-1, retest). */}
                        {canEditFor(f.member_group_id) && (
                          <button
                            type="button"
                            onClick={() => setOutreachForFollowUp(f)}
                            className="shrink-0 rounded-md bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-dark"
                          >
                            Outreach
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      <div className="text-center">
        <Link prefetch={false} href={`/g/${groupId}/members`} className="text-sm font-semibold text-brand hover:underline">
          View all {memberLabel.toLowerCase()}s →
        </Link>
      </div>

      {viewingEntry &&
        createPortal(<ViewOutreachEntryModal entry={viewingEntry} onClose={() => setViewingEntry(null)} />, document.body)}

      {outreachForFollowUp &&
        createPortal(
          <AddOutreachModal
            memberId={outreachForFollowUp.member_id}
            memberName={outreachForFollowUp.member_name}
            memberPhone={outreachForFollowUp.member_phone}
            memberLabel={memberLabel}
            groupId={groupId}
            currentUserName={currentUserName}
            onClose={() => setOutreachForFollowUp(null)}
            onSaved={() => {
              // A new outreach entry was just logged for this member -- the
              // follow-up reminder that prompted it is now handled, so
              // dismiss it automatically instead of leaving it for a
              // separate manual Dismiss click.
              handleDismissFollowUp(outreachForFollowUp.id);
            }}
          />,
          document.body,
        )}

      {showBirthdayHelp &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowBirthdayHelp(false)}>
            <div
              className="w-full max-w-md rounded-xl bg-white p-6 shadow-[0_10px_40px_rgba(0,0,0,0.2)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b-2 border-[#f0f0f0] pb-3 mb-4">
                <h2 className="text-lg font-bold text-brand">{panelNames.birthdays}</h2>
                <button onClick={() => setShowBirthdayHelp(false)} className="text-[#999] hover:text-[#333] text-xl leading-none">
                  ×
                </button>
              </div>
              <p className="text-sm text-[#333]">
                A {memberWord}&rsquo;s birthday shows here from {windowPhrase(birthdayWindowDays.after)} before it until{" "}
                {windowPhrase(birthdayWindowDays.before)} after it. So you see the birthdays coming up in the next{" "}
                {spanPhrase(birthdayWindowDays.after)}, and the ones from the last {spanPhrase(birthdayWindowDays.before)}.
              </p>
              <p className="mt-3 text-xs text-[#666]">A System Admin can change these on the Ministry Settings screen.</p>
            </div>
          </div>,
          document.body,
        )}

      {showHelp &&
        createPortal(
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setShowHelp(false)}>
            <div
              className="w-full max-w-md rounded-xl bg-white p-6 shadow-[0_10px_40px_rgba(0,0,0,0.2)] max-h-[85vh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b-2 border-[#f0f0f0] pb-3 mb-4">
                <h2 className="text-lg font-bold text-brand">What is Actions Needed?</h2>
                <button onClick={() => setShowHelp(false)} className="text-[#999] hover:text-[#333] text-xl leading-none">
                  ×
                </button>
              </div>
              <p className="text-sm text-[#666] mb-2">This section surfaces these kinds of cards, grouped by {L.servantLower}. Tap a name to expand or collapse their list:</p>
              <ul className="list-disc pl-5 text-sm text-[#333] space-y-2 mb-4">
                <li>
                  <strong>Outreach Needed</strong> (amber) — a {memberLabel.toLowerCase()} currently on a
                  consecutive-absence streak at or beyond {proximityEnabled ? "their proximity’s" : "the"} minimum, whose most recent outreach
                  (or lack of any) is older than the outreach-staleness window below. Clears itself automatically the
                  moment they attend again or any {L.servantLower} logs a new outreach entry for them — there&rsquo;s no
                  manual dismiss.
                </li>
                {missedLastServiceOn && (
                  <li>
                    <strong>Missed Last Service</strong> (light orange) — a {memberLabel.toLowerCase()} who came to the
                    previous service but missed the last one. It shows from the day after the service, and clears when
                    any {L.servantLower} logs an outreach entry for them, or on the next service day.
                  </li>
                )}
                <li>
                  <strong>Newly Assigned</strong> (blue) — a {memberLabel.toLowerCase()} recently assigned to you
                  that hasn&rsquo;t been outreached yet. Clears automatically once you log an outreach entry for
                  them, or you can dismiss it directly.
                </li>
                <li>
                  <strong>Follow-up Due</strong> (mauve) — a reminder you set on a past outreach entry, now due.
                  Dismiss it once you&rsquo;ve followed up.
                </li>
                <li>
                  <strong>Birthday</strong> (green) — a birthday of a {memberLabel.toLowerCase()} assigned to you, the
                  same card as in {panelNames.birthdays}. You only see your own.
                </li>
              </ul>
              <p className="text-xs text-[#666] mb-1 font-semibold">
                {proximityEnabled ? "Outreach Needed thresholds, by proximity:" : "Outreach Needed thresholds:"}
              </p>
              <div className="rounded-md bg-[#f5f5f5] p-3 text-xs text-[#333] space-y-1">
                {actionsNeededConfig.map((c) => (
                  <p key={c.proximity}>
                    {proximityEnabled ? (
                      <>
                        <strong>{c.proximity}:</strong> min.
                      </>
                    ) : (
                      <>Min.</>
                    )}{" "}
                    {c.min_presence_count} presence
                    {c.min_presence_count === 1 ? "" : "s"} in the last {actionsNeededLookbackMonths} month
                    {actionsNeededLookbackMonths === 1 ? "" : "s"}, {c.min_absence_weeks} consecutive absence
                    {c.min_absence_weeks === 1 ? "" : "s"}, outreach stale after {c.min_outreach_weeks} week
                    {c.min_outreach_weeks === 1 ? "" : "s"}.
                  </p>
                ))}
              </div>
              <p className="mt-3 text-xs text-[#666]">
                These thresholds are editable by a System Admin on the Ministry Settings screen — this text always reflects the
                current values.
              </p>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** One Overview number card. */
export function StatCard({
  label,
  value,
  small,
  icon,
}: {
  label: string;
  value: number | string;
  small?: boolean;
  icon?: React.ReactNode;
}) {
  // Owner-requested (29 Nov 2026): about half the height, same font sizes.
  // The label sits on one line (written as typed, not in capitals, so
  // "Present Last Service" fits a phone-width card; a longer one clips at
  // the edge). The icon stays beside the label (owner, same day).
  return (
    <div className="bg-white rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.06)] border-t-4 border-brand px-2 py-1">
      <h3 className="flex items-center gap-1 overflow-hidden whitespace-nowrap text-[11px] text-[#666] font-semibold">
        {icon && <span className="shrink-0">{icon}</span>}
        {label}
      </h3>
      <p className={`mt-0.5 font-bold text-brand leading-none ${small ? "text-xl" : "text-3xl"}`}>{value}</p>
    </div>
  );
}
