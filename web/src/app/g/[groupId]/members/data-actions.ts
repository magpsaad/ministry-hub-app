"use server";

import { getMember, type MemberDetail } from "@/lib/members";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings, getAttendanceWindowSettings, isOnServiceWeekday } from "@/lib/app-settings";
import type { AttendanceEvent } from "@/lib/attendance-average";
import { todayInZone } from "@/lib/timezone";

/** Fetches one member's full detail on demand, when a card is clicked --
 * avoids pulling every field for every member in the list view. */
export async function getMemberAction(memberId: string): Promise<MemberDetail | null> {
  return getMember(memberId);
}

/** Every date this member has an attendance record for -- fetched on demand
 * when their average-attendance-% is clicked on the Member List, rather than
 * shipping every member's dates with the whole list. RLS scopes it to
 * members the caller can see. */
export async function getMemberPresentDatesAction(memberId: string): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("attendance_records")
    .select("service_date")
    .eq("attendee_type", "member")
    .is("event_id", null) // service days only (event attendance, 0111)
    .eq("member_id", memberId);
  return (data ?? []).map((r) => r.service_date as string);
}

export type MemberAttendanceLog = {
  groupId: string;
  joinDate: string | null;
  usingAppSince: string | null;
  presentDates: string[];
  presentEvents: string[];
  /** The class's service days (service weekday only), ascending -- the
   * days the Attendance sheet's % counts. */
  serviceDates: string[];
  events: AttendanceEvent[];
};

/** Owner-requested (28 Nov 2026, migration 0134): what the youth record's
 * "Attendance Log" button needs to show the same list as the Attendance
 * sheet's % -- one call (member_attendance_log, read as the signed-in
 * person, so the usual access rules apply). Null if the youth can't be seen. */
export async function getMemberAttendanceLogAction(memberId: string): Promise<MemberAttendanceLog | null> {
  const [supabase, settings, windowSettings] = await Promise.all([
    createClient(),
    getAppSettings(),
    getAttendanceWindowSettings(),
  ]);
  const { data, error } = await supabase.rpc("member_attendance_log", {
    p_member: memberId,
    p_today: todayInZone(settings.timezone),
  });
  if (error || !data) return null;
  const d = data as {
    group_id: string;
    join_date: string | null;
    present_dates: string[];
    present_events: string[];
    class_dates: string[];
    events: AttendanceEvent[];
  };
  return {
    groupId: d.group_id,
    joinDate: d.join_date,
    usingAppSince: settings.using_app_since,
    presentDates: d.present_dates,
    presentEvents: d.present_events,
    serviceDates: d.class_dates.filter((x) => isOnServiceWeekday(x, windowSettings.service_weekday)),
    events: d.events,
  };
}
