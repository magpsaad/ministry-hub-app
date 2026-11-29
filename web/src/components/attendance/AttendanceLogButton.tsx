"use client";

import { useState } from "react";
import { getMemberAttendanceLogAction } from "@/app/g/[groupId]/members/data-actions";
import { AVG_MODES, AVG_PERIODS, averageFor, formatSheetDate, type HistoryRow } from "@/lib/attendance-average";
import { todayInZone } from "@/lib/timezone";
import { useTimezone } from "@/components/TimezoneProvider";
import { BusyLabel } from "@/components/PendingButton";
import { AttendanceHistoryModal } from "./AttendanceHistoryModal";
import { useAvgChoice } from "./AverageControls";

/** Owner-requested (28 Nov 2026, migration 0134): the youth record's
 * "Attendance Log" button -- the same list the Attendance sheet's % opens,
 * counted the same way (Service / Events / Both and the period last chosen
 * on the sheet, on this device; the youth's own class's service days).
 * Fetched in one call when tapped. */
export function AttendanceLogButton({
  memberId,
  fullName,
  className,
}: {
  memberId: string;
  fullName: string;
  className?: string;
}) {
  const timeZone = useTimezone();
  const today = todayInZone(timeZone);
  const [choice] = useAvgChoice("youth", today);
  const [log, setLog] = useState<{ rows: HistoryRow[]; percent: number | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    if (loading) return;
    setLoading(true);
    setError(null);
    const d = await getMemberAttendanceLogAction(memberId);
    setLoading(false);
    if (!d) {
      setError("Couldn't load the attendance log. Please try again.");
      return;
    }
    const presentEvents = new Set(d.presentEvents);
    // An event counts once it's over or someone was there (as on the sheet).
    const events = d.events.map((e) => (presentEvents.has(e.id) ? { ...e, held: true } : e));
    setLog(
      averageFor({
        choice,
        today,
        joinDate: d.joinDate,
        usingAppSince: d.usingAppSince,
        groupIds: [d.groupId],
        serviceDates: d.serviceDates,
        presentDates: new Set(d.presentDates),
        events,
        presentEvents,
      }),
    );
  }

  const column = AVG_MODES.find((m) => m.value === choice.mode)?.column ?? "Service %";
  const period =
    choice.period === "custom"
      ? `${formatSheetDate(choice.from || today)} to ${formatSheetDate(choice.to || today)}`
      : (AVG_PERIODS.find((p) => p.value === choice.period)?.label ?? "");

  return (
    <>
      <button type="button" onClick={open} disabled={loading} className={className}>
        <BusyLabel busy={loading} busyText="Attendance Log">
          Attendance Log
        </BusyLabel>
      </button>
      {error && <p className="basis-full text-sm text-[#dc3545]">{error}</p>}
      {log && (
        <AttendanceHistoryModal
          fullName={fullName}
          subtitle={`${column}, ${period}: ${log.percent === null ? "N/A" : `${log.percent}%`}`}
          dates={log.rows}
          onClose={() => setLog(null)}
        />
      )}
    </>
  );
}
