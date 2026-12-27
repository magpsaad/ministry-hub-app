"use client";

import { InfoTip } from "@/components/InfoTip";
import { useState, useTransition } from "react";
import type { ActionsNeededConfigRow, AppSettingsFormInput, AdminGroupRow } from "@/app/admin/actions-needed-config/actions";
import {
  updateActionsNeededConfigAction,
  updateActionsNeededLookbackAction,
  updateAttendanceWindowSettingsAction,
  updateAppSettingsAction,
} from "@/app/admin/actions-needed-config/actions";
import { UploadLogoModal } from "@/components/admin/UploadLogoModal";
import { ThemePalettePicker } from "@/components/admin/ThemePalettePicker";
import type { AttendanceWindowSettings } from "@/lib/app-settings";
import { GroupNamesInteractive } from "@/components/admin/GroupNamesInteractive";
import { levelText } from "@/lib/group-names";
import { LOCK_MINUTE_CHOICES, SCREEN_LOCK_AVAILABLE } from "@/lib/screen-lock";
import { NotificationDefaultsCard, type NotificationDefaultRow } from "@/components/admin/NotificationDefaultsCard";
import { useRoleLabels } from "@/components/RoleLabelsProvider";

// ISO weekday numbering (Monday=1..Sunday=7), matching app_settings.service_weekday.
const WEEKDAY_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function ActionsNeededConfigInteractive({
  ministryCode,
  initial,
  initialWindowSettings,
  initialAppSettings,
  initialGroups,
  initialLookbackMonths,
  initialServantsQrColor,
  initialDefaultPattern,
  initialTerminalPattern,
  notificationDefaults,
}: {
  ministryCode: string;
  initial: ActionsNeededConfigRow[];
  initialWindowSettings: AttendanceWindowSettings;
  initialAppSettings: AppSettingsFormInput;
  initialGroups: AdminGroupRow[];
  initialLookbackMonths: number;
  initialServantsQrColor: string;
  initialDefaultPattern: string | null;
  initialTerminalPattern: string;
  notificationDefaults: NotificationDefaultRow[];
}) {
  const L = useRoleLabels();
  const [rows, setRows] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [savedProximity, setSavedProximity] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [windowSettings, setWindowSettings] = useState(initialWindowSettings);
  const [windowSaved, setWindowSaved] = useState(false);
  const [windowError, setWindowError] = useState<string | null>(null);

  const [appSettings, setAppSettings] = useState<AppSettingsFormInput>(initialAppSettings);
  const [appSettingsSaved, setAppSettingsSaved] = useState(false);
  const [appSettingsError, setAppSettingsError] = useState<string | null>(null);

  const [showLogoUpload, setShowLogoUpload] = useState(false);
  const [logoMessage, setLogoMessage] = useState<string | null>(null);

  function handleLogoUploaded(logoUrl: string) {
    // Keep the form in step, so a later Save on this card keeps the new logo.
    updateAppField("logo_url", logoUrl);
    setShowLogoUpload(false);
    setLogoMessage("Uploaded. The new logo now shows across the app.");
  }

  const [lookbackMonths, setLookbackMonths] = useState(initialLookbackMonths);
  const [lookbackSaved, setLookbackSaved] = useState(false);
  const [lookbackError, setLookbackError] = useState<string | null>(null);

  function handleSaveLookback() {
    setLookbackError(null);
    setLookbackSaved(false);
    startTransition(async () => {
      const res = await updateActionsNeededLookbackAction(lookbackMonths);
      if (res.error) {
        setLookbackError(res.error);
        return;
      }
      setLookbackSaved(true);
    });
  }

  function updateAppField<K extends keyof AppSettingsFormInput>(field: K, value: AppSettingsFormInput[K]) {
    setAppSettings((prev) => ({ ...prev, [field]: value }));
  }

  // Proximity off: everyone is Local, so the Local row is the only set of
  // thresholds that can ever apply.
  const visibleRows = appSettings.proximity_enabled ? rows : rows.filter((r) => r.proximity === "Local");

  function handleSaveAppSettings() {
    setAppSettingsError(null);
    setAppSettingsSaved(false);
    const universityLabel = appSettings.university_label.trim();
    const programLabel = appSettings.program_label.trim();
    const positionLabel = appSettings.ladder_position_label.trim();
    if (!universityLabel || !programLabel || !positionLabel) {
      setAppSettingsError("The position, school and field-of-focus labels can't be blank.");
      return;
    }
    startTransition(async () => {
      const res = await updateAppSettingsAction({
        ...appSettings,
        university_label: universityLabel,
        program_label: programLabel,
        ladder_position_label: positionLabel,
      });
      if (res.error) {
        setAppSettingsError(res.error);
        return;
      }
      setAppSettingsSaved(true);
    });
  }

  function handleSaveWindows() {
    setWindowError(null);
    setWindowSaved(false);
    startTransition(async () => {
      const res = await updateAttendanceWindowSettingsAction(windowSettings);
      if (res.error) {
        setWindowError(res.error);
        return;
      }
      setWindowSaved(true);
    });
  }

  function updateField(proximity: string, field: keyof ActionsNeededConfigRow, value: number) {
    setRows((prev) => prev.map((r) => (r.proximity === proximity ? { ...r, [field]: value } : r)));
  }

  function handleSave(row: ActionsNeededConfigRow) {
    setError(null);
    setSavedProximity(null);
    startTransition(async () => {
      const res = await updateActionsNeededConfigAction(row);
      if (res.error) {
        setError(res.error);
        return;
      }
      setSavedProximity(row.proximity);
    });
  }

  return (
    <div className="space-y-4">
    {/* MULTI_TENANT_PLAN.md D0 -- the ministry's permanent 3-letter code,
        shown read-only; it's chosen once, when the ministry is created. */}
    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] px-5 py-4 flex items-center justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-brand">
          Ministry Code
          <InfoTip title="Ministry Code" className="[&_svg]:h-4 [&_svg]:w-4">
            <p>Permanent &mdash; it can&rsquo;t be changed.</p>
          </InfoTip>
        </h2>
      </div>
      <span className="rounded-md bg-[#f0f4f8] px-3 py-1.5 font-mono text-base font-bold tracking-widest text-brand">
        {ministryCode}
      </span>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        App Labels
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="App Labels">
          <p>
            The app&rsquo;s names and vocabulary, used everywhere they&rsquo;re displayed &mdash; e.g. Ministry Label
            &ldquo;High School Ministry&rdquo;, Group Label &ldquo;Grade&rdquo;, Member Label &ldquo;Student&rdquo;
            &mdash; plus the service day and time settings.
          </p>
          <p>
            Service Day drives self-check-in gating and which dates count toward average attendance %. The Cutoff Time
            and Timezone together control when &ldquo;Today&rdquo; becomes available in the Attendance tab — it opens as
            soon as either someone has checked in, or the cutoff time passes, whichever comes first. The QR check-in
            page only lets people find their name and check in on the Service Day, between Check-in opens and Check-in
            closes (00:00 to 23:59 = the whole day). Attendance averages never count from before Using the app since.
            All of these take effect immediately, everywhere.
          </p>
        </InfoTip>
      </h2>
      {appSettingsError && <p className="mb-3 text-sm text-[#dc3545]">{appSettingsError}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <label className="text-xs text-[#666]">
          Ministry Label (long title)
          <input
            value={appSettings.app_title_long}
            onChange={(e) => updateAppField("app_title_long", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Ministry Label (short title)
          <input
            value={appSettings.app_title_short}
            onChange={(e) => updateAppField("app_title_short", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Dashboard Subtitle
          <input
            value={appSettings.app_subtitle}
            onChange={(e) => updateAppField("app_subtitle", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Group Label (e.g. &ldquo;Cohort&rdquo;, &ldquo;Grade&rdquo;, &ldquo;Class&rdquo;)
          <input
            value={appSettings.group_label}
            onChange={(e) => updateAppField("group_label", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Member Label (e.g. &ldquo;Youth&rdquo;, &ldquo;Student&rdquo;, &ldquo;Child&rdquo;)
          <input
            value={appSettings.member_label}
            onChange={(e) => updateAppField("member_label", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        {/* Owner-requested (7 Oct 2026, migration 0097): the two role words,
            used everywhere instead of "Coordinator" and "Servant". */}
        <label className="text-xs text-[#666]">
          Sub-coordinator Label (e.g. &ldquo;Coordinator&rdquo;, &ldquo;Grade Coordinator&rdquo;, &ldquo;Steward&rdquo;)
          <input
            value={appSettings.sub_coordinator_label}
            onChange={(e) => updateAppField("sub_coordinator_label", e.target.value)}
            maxLength={30}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
          <span className="mt-0.5 block text-[11px] text-[#999]">
            General Coordinators are then called &ldquo;General {appSettings.sub_coordinator_label.trim() || "Coordinator"}&rdquo;.
          </span>
        </label>
        <label className="text-xs text-[#666]">
          Servant Label (e.g. &ldquo;Servant&rdquo;, &ldquo;Teacher&rdquo;, &ldquo;Class Leader&rdquo;)
          <input
            value={appSettings.servant_label}
            onChange={(e) => updateAppField("servant_label", e.target.value)}
            maxLength={30}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Position Label (e.g. &ldquo;Yr&rdquo;, &ldquo;Grade&rdquo;, &ldquo;Level&rdquo;)
          <input
            value={appSettings.ladder_position_label}
            onChange={(e) => updateAppField("ladder_position_label", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Number of the first level (e.g. 1, or 9 for Grade 9)
          <input
            type="number"
            min={1}
            max={51}
            value={appSettings.level_number_offset + 1}
            onChange={(e) => updateAppField("level_number_offset", Math.max(0, Number(e.target.value) - 1))}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
          <span className="mt-1 block text-[11px] text-[#999]">
            Levels display as {levelText(1, appSettings.ladder_position_label, appSettings.level_number_offset)},{" "}
            {levelText(2, appSettings.ladder_position_label, appSettings.level_number_offset)}…
          </span>
        </label>
        <label className="text-xs text-[#666]">
          School Label (e.g. &ldquo;University/College&rdquo;, &ldquo;School&rdquo;)
          <input
            value={appSettings.university_label}
            onChange={(e) => updateAppField("university_label", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Field of Focus Label (e.g. &ldquo;Program of Study&rdquo;)
          <input
            value={appSettings.program_label}
            onChange={(e) => updateAppField("program_label", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Service Day
          <select
            value={appSettings.service_weekday}
            onChange={(e) => updateAppField("service_weekday", Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          >
            {WEEKDAY_LABELS.map((label, i) => (
              <option key={label} value={i + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[#666]">
          Same-Day Cutoff Time
          <input
            type="time"
            value={appSettings.same_day_cutoff_time.slice(0, 5)}
            onChange={(e) => updateAppField("same_day_cutoff_time", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Timezone (IANA name)
          <input
            value={appSettings.timezone}
            onChange={(e) => updateAppField("timezone", e.target.value)}
            placeholder="e.g. America/Toronto"
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Check-in opens
          <input
            type="time"
            value={appSettings.checkin_opens_at.slice(0, 5)}
            onChange={(e) => updateAppField("checkin_opens_at", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Check-in closes
          <input
            type="time"
            value={appSettings.checkin_closes_at.slice(0, 5)}
            onChange={(e) => updateAppField("checkin_closes_at", e.target.value)}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        {/* Owner-approved (10 Oct 2026, migration 0111). */}
        <label className="text-xs text-[#666]">
          Using the app since
          <input
            type="date"
            value={appSettings.using_app_since ?? ""}
            onChange={(e) => updateAppField("using_app_since", e.target.value || null)}
            className="mt-1 block w-full min-w-0 appearance-none rounded-md border border-[#ddd] bg-white px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        App Branding
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="App Branding">
          <p>
            The app&rsquo;s colours and logo, used on every page. Pick a palette and preview it, then Save.
          </p>
        </InfoTip>
      </h2>
      {appSettingsError && <p className="mb-3 text-sm text-[#dc3545]">{appSettingsError}</p>}
      <div className="space-y-3 mb-3">
        <ThemePalettePicker
          colors={{
            theme_color: appSettings.theme_color,
            theme_color_light: appSettings.theme_color_light,
            theme_color_dark: appSettings.theme_color_dark,
            my_assigned_header_color: appSettings.my_assigned_header_color,
            my_assigned_header_color_light: appSettings.my_assigned_header_color_light,
          }}
          onChange={(colors) => setAppSettings((prev) => ({ ...prev, ...colors }))}
        />
        <div className="rounded-md border border-[#eee] p-3 space-y-2">
          <p className="text-xs font-semibold text-[#333]">Logo</p>
          <div className="flex flex-wrap items-center gap-3">
            {appSettings.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element -- small preview of a remote branding image
              <img
                src={appSettings.logo_url}
                alt="Current logo"
                className="h-14 w-14 rounded-full bg-white object-contain p-1 shadow-[0_2px_6px_rgba(0,0,0,0.15)]"
              />
            ) : (
              <span className="text-xs text-[#999]">No logo yet</span>
            )}
            <button
              type="button"
              onClick={() => {
                setLogoMessage(null);
                setShowLogoUpload(true);
              }}
              className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark"
            >
              {appSettings.logo_url ? "Upload new logo" : "Upload logo"}
            </button>
          </div>
          {logoMessage && <p className="text-xs text-[#155724]">{logoMessage}</p>}
          {showLogoUpload && (
            <UploadLogoModal onClose={() => setShowLogoUpload(false)} onUploaded={handleLogoUploaded} />
          )}
          <label className="block text-xs text-[#666]">
            Or paste an image address (blank = no logo, then Save)
            <input
              value={appSettings.logo_url ?? ""}
              onChange={(e) => updateAppField("logo_url", e.target.value === "" ? null : e.target.value)}
              className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
          </label>
        </div>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <GroupNamesInteractive
      key={JSON.stringify([initialGroups, initialServantsQrColor, initialDefaultPattern, initialTerminalPattern])}
      initial={initialGroups}
      positionLabel={appSettings.ladder_position_label}
      levelOffset={appSettings.level_number_offset}
      groupLabel={appSettings.group_label}
      initialServantsQrColor={initialServantsQrColor}
      initialDefaultPattern={initialDefaultPattern}
      initialTerminalPattern={initialTerminalPattern}
      handoverOpen={initialAppSettings.handover_group_active === true}
    />

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        {L.coordinators}
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title={`${L.coordinators}`}>
          <p>
            When on, making someone {L.coordinator} of a {appSettings.group_label.toLowerCase()} also makes them a {L.servant}
            of that {appSettings.group_label.toLowerCase()} automatically. Changing this only affects grants made from now
            on; existing roles are left as they are.
          </p>
          <p>
            With a grade, making someone {L.coordinator} of e.g. Grade 9 Girls covers every {appSettings.group_label.toLowerCase()}{" "}
            there, including ones added later, and they move up with their {appSettings.group_label.toLowerCase()}s each year.
            Existing {L.coordinatorLower} grants are left as they are.
          </p>
        </InfoTip>
      </h2>
      <label className="flex items-center gap-2 text-sm text-[#333] mb-3">
        <input
          type="checkbox"
          checked={appSettings.sub_coordinator_auto_servant}
          onChange={(e) => updateAppField("sub_coordinator_auto_servant", e.target.checked)}
        />
        {L.coordinators} automatically become {L.servants}
      </label>
      {/* Owner-approved (9 Oct 2026, migration 0106): a High School Steward
          looks after a whole grade (or grade and gender), granted once. */}
      <label className="block text-sm text-[#333] mb-1" htmlFor="coordinator-scope">
        {L.coordinators} are assigned to
      </label>
      <select
        id="coordinator-scope"
        value={appSettings.coordinator_scope}
        onChange={(e) => updateAppField("coordinator_scope", e.target.value as AppSettingsFormInput["coordinator_scope"])}
        className="mb-3 rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
      >
        <option value="group">a {appSettings.group_label.toLowerCase()}</option>
        <option value="grade">a grade</option>
        <option value="grade_gender">a grade and gender</option>
      </select>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    {/* Owner-approved (5 Oct 2026, migration 0089): the screen lock. */}
    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Screen Lock
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Screen Lock">
          <p>
            Locks the app on a {L.servantLower}&rsquo;s phone or computer after a few minutes without use, so nobody who picks it up can
            see {appSettings.member_label.toLowerCase()} details. It also hides the app while it&rsquo;s in the background.
            {L.servants} unlock it with Face ID, a fingerprint or their device&rsquo;s PIN (once they turn that on in My
            Settings &rarr; Screen Lock &amp; Face ID), their authenticator code, or by signing in again. Applies to everyone, Admins and {L.gcs} included.
          </p>
        </InfoTip>
      </h2>
      {!SCREEN_LOCK_AVAILABLE && (
        <p className="mb-3 rounded-md bg-[#fff3cd] px-3 py-2 text-xs text-[#856404]">
          The screen lock is paused for now, to stay within the free hosting allowance. It can be turned back on later.
        </p>
      )}
      <label className={`flex items-center gap-2 text-sm mb-3 ${SCREEN_LOCK_AVAILABLE ? "text-[#333]" : "text-[#999]"}`}>
        Lock after
        <select
          disabled={!SCREEN_LOCK_AVAILABLE}
          value={appSettings.idle_lock_minutes ?? ""}
          onChange={(e) => updateAppField("idle_lock_minutes", e.target.value === "" ? null : Number(e.target.value))}
          className="rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
        >
          <option value="">Off</option>
          {LOCK_MINUTE_CHOICES.map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </select>
        without use
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    {/* Owner-requested (6 Oct 2026, migration 0096). */}
    <NotificationDefaultsCard rows={notificationDefaults} />

    {/* Owner-requested (4 Oct 2026, migration 0087): for ministries that
        keep parents' details, e.g. High School and Sunday School. */}
    {/* Owner-requested (16 Oct 2026, migration 0118). */}
    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Read Only Access
        <InfoTip title="Read Only Access">
          <p>
            Read Only Access lets someone view a {appSettings.group_label.toLowerCase()}&rsquo;s{" "}
            {appSettings.member_label.toLowerCase()}s, attendance and outreach without changing anything. These two
            switches allow a few exceptions, for everyone in this ministry with Read Only Access.
          </p>
          <p>
            <strong>Add photos:</strong> add a photo to a {appSettings.member_label.toLowerCase()} who doesn&rsquo;t
            have one yet (never replace or delete one).
          </p>
          <p>
            <strong>Take attendance:</strong> mark {appSettings.member_label.toLowerCase()}s Present or Absent on the
            Attendance sheet of the {appSettings.group_label.toLowerCase()}s they have Read Only Access to.
          </p>
        </InfoTip>
      </h2>
      <div className="space-y-2 mb-3">
        <label className="flex items-center gap-2 text-sm text-[#333]">
          <input
            type="checkbox"
            checked={appSettings.read_only_can_add_photos}
            onChange={(e) => updateAppField("read_only_can_add_photos", e.target.checked)}
          />
          Read Only Access can add photos
        </label>
        <label className="flex items-center gap-2 text-sm text-[#333]">
          <input
            type="checkbox"
            checked={appSettings.read_only_can_take_attendance}
            onChange={(e) => updateAppField("read_only_can_take_attendance", e.target.checked)}
          />
          Read Only Access can take attendance
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    {/* Owner-requested (21 Nov 2026, migration 0130). */}
    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Hand-over {appSettings.group_label}
        <InfoTip title={`Hand-over ${appSettings.group_label}`}>
          <p>
            The hand-over {appSettings.group_label.toLowerCase()} holds the {appSettings.member_label.toLowerCase()}s
            who are moving on from this ministry. Normally only Admins can see it. When this is on, it works like any
            other {appSettings.group_label.toLowerCase()}: a General Coordinator or Admin gives {L.servants} and{" "}
            {L.coordinators} roles on it (Servant Assignments), and they can then see its{" "}
            {appSettings.member_label.toLowerCase()}s, take attendance, record outreach and move{" "}
            {appSettings.member_label.toLowerCase()}s in and out. It also counts in the General Coordinators&rsquo;
            views and totals.
          </p>
          <p>
            While this is on, the yearly Group Transition no longer waits for the hand-over{" "}
            {appSettings.group_label.toLowerCase()} to be empty, and nobody in it is archived. It can&rsquo;t be switched
            off while anyone still has a role on the hand-over {appSettings.group_label.toLowerCase()}.
          </p>
        </InfoTip>
      </h2>
      <label className="flex items-center gap-2 text-sm text-[#333] mb-3">
        <input
          type="checkbox"
          checked={appSettings.handover_group_active === true}
          onChange={(e) => updateAppField("handover_group_active", e.target.checked)}
        />
        Treat the hand-over {appSettings.group_label.toLowerCase()} like any other {appSettings.group_label.toLowerCase()}
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Parents&rsquo; Contact Details
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Parents’ Contact Details">
          <p>
            When on, each {appSettings.member_label.toLowerCase()}&rsquo;s details include Parent 1 and Parent 2 (name,
            phone and email), all optional. {L.servants} see and edit them like the other details, the check-in
            page&rsquo;s registration form asks for them, and after checking in a {appSettings.member_label.toLowerCase()}{" "}
            is offered to fill in any that are blank. Turning it off hides them everywhere; anything already entered is
            kept.
          </p>
        </InfoTip>
      </h2>
      <label className="flex items-center gap-2 text-sm text-[#333] mb-3">
        <input
          type="checkbox"
          checked={appSettings.show_parent_contacts}
          onChange={(e) => updateAppField("show_parent_contacts", e.target.checked)}
        />
        Keep parents&rsquo; contact details
      </label>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Current Birthdays Window
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Current Birthdays Window">
          <p>
            How many days before and after today a birthday counts as &ldquo;upcoming&rdquo; on the Dashboard.
          </p>
        </InfoTip>
      </h2>
      {appSettingsError && <p className="mb-3 text-sm text-[#dc3545]">{appSettingsError}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <label className="text-xs text-[#666]">
          Days before today
          <input
            type="number"
            min={0}
            value={appSettings.birthday_window_days_before}
            onChange={(e) => updateAppField("birthday_window_days_before", Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          Days after today
          <input
            type="number"
            min={0}
            value={appSettings.birthday_window_days_after}
            onChange={(e) => updateAppField("birthday_window_days_after", Number(e.target.value))}
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Attendance Window Settings
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Attendance Window Settings">
          <p>How far back average-attendance % looks, as a rolling number of weeks.</p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              The app calculates it based on the <strong>later</strong> of (today &minus; the rolling window) and each
              person&rsquo;s Join Date (their earliest attendance record) &mdash; so the window never reaches before they
              joined.
            </li>
            <li>Leave a field blank to calculate over that group&rsquo;s entire attendance history instead, with no rolling cap.</li>
            <li>{appSettings.member_label}s and {L.servantsLower} are configured independently.</li>
          </ul>
        </InfoTip>
      </h2>
      {windowError && <p className="mb-3 text-sm text-[#dc3545]">{windowError}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <label className="text-xs text-[#666]">
          {appSettings.member_label} attendance window (weeks, blank = no cap)
          <input
            type="number"
            min={1}
            value={windowSettings.youth_attendance_window_weeks ?? ""}
            onChange={(e) =>
              setWindowSettings((prev) => ({
                ...prev,
                youth_attendance_window_weeks: e.target.value === "" ? null : Number(e.target.value),
              }))
            }
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
        <label className="text-xs text-[#666]">
          {L.servant} attendance window (weeks, blank = no cap)
          <input
            type="number"
            min={1}
            value={windowSettings.servant_attendance_window_weeks ?? ""}
            onChange={(e) =>
              setWindowSettings((prev) => ({
                ...prev,
                servant_attendance_window_weeks: e.target.value === "" ? null : Number(e.target.value),
              }))
            }
            className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveWindows}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {windowSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Proximity
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Proximity">
          <p>
            Tags each {appSettings.university_label.toLowerCase()} as Local, Regional or Abroad, so people can be shown,
            filtered and judged by different Actions Needed thresholds. Turn it off for a group where everyone is local:
            every {appSettings.member_label.toLowerCase()} is then treated as Local, only one set of thresholds applies, and
            all proximity badges, filters, columns and charts are hidden.
          </p>
        </InfoTip>
      </h2>
      <div className="space-y-2 mb-3">
        <label className="flex items-center gap-2 text-sm text-[#333]">
          <input
            type="checkbox"
            checked={appSettings.proximity_enabled}
            onChange={(e) => updateAppField("proximity_enabled", e.target.checked)}
          />
          Use proximity (Local / Regional / Abroad)
        </label>
        <label
          className={`flex items-center gap-2 text-sm ${appSettings.proximity_enabled ? "text-[#333]" : "text-[#999]"}`}
        >
          <input
            type="checkbox"
            checked={appSettings.proximity_enabled && appSettings.show_proximity_on_attendance}
            disabled={!appSettings.proximity_enabled}
            onChange={(e) => updateAppField("show_proximity_on_attendance", e.target.checked)}
          />
          Show the Proximity column on the Attendance tab
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleSaveAppSettings}
          disabled={pending}
          className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
        >
          Save
        </button>
        {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
      </div>
    </div>

    <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5">
      <h2 className="flex items-center gap-1.5 text-lg font-bold text-brand mb-3">
        Actions Needed Thresholds
        {/* Owner-requested (15 Oct 2026): explanations behind an (i). */}
        <InfoTip title="Actions Needed Thresholds">
          <p>
            {appSettings.proximity_enabled ? "Per-proximity thresholds" : "Thresholds"} for the Dashboard&rsquo;s &ldquo;Outreach Needed&rdquo; cards. A member is flagged
            once, as of today, their current run of consecutive absences has reached the minimum below, and their most
            recent outreach (or lack of any) is older than the outreach-staleness window.
          </p>
          <p>
            These cards clear themselves automatically &mdash; no one needs to dismiss them by hand. A card disappears
            the moment the member shows up again, or as soon as any {L.servantLower} logs a new outreach entry for them.
          </p>
        </InfoTip>
      </h2>
      <div className="border border-[#f0f0f0] rounded-lg p-4 mb-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand mb-3">
          Look-back period
          <InfoTip title="Look-back period" className="[&_svg]:h-4 [&_svg]:w-4">
            <p>
              &ldquo;Min. presence count&rdquo; below counts visits over this many most recent months. Someone who
              hasn&rsquo;t attended at least that many times in this period isn&rsquo;t flagged.
            </p>
          </InfoTip>
        </h3>
        {lookbackError && <p className="mb-2 text-sm text-[#dc3545]">{lookbackError}</p>}
        <div className="flex items-end gap-3">
          <label className="text-xs text-[#666]">
            Months
            <input
              type="number"
              min={1}
              max={120}
              value={lookbackMonths}
              onChange={(e) => setLookbackMonths(Number(e.target.value))}
              className="mt-1 block w-24 rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
          </label>
          <button
            type="button"
            onClick={handleSaveLookback}
            disabled={pending}
            className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            Save
          </button>
          {lookbackSaved && <span className="text-xs text-[#155724]">Saved.</span>}
        </div>
      </div>

      {error && <p className="mb-3 text-sm text-[#dc3545]">{error}</p>}

      <div className="space-y-4">
        {visibleRows.map((row) => (
          <div key={row.proximity} className="border border-[#f0f0f0] rounded-lg p-4">
            <h3 className="text-sm font-bold text-brand mb-3">
              {appSettings.proximity_enabled ? row.proximity : `All ${appSettings.member_label.toLowerCase()}s`}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <label className="text-xs text-[#666]">
                Min. presence count
                <input
                  type="number"
                  min={0}
                  value={row.min_presence_count}
                  onChange={(e) => updateField(row.proximity, "min_presence_count", Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </label>
              <label className="text-xs text-[#666]">
                Min. consecutive absences (weeks)
                <input
                  type="number"
                  min={0}
                  value={row.min_absence_weeks}
                  onChange={(e) => updateField(row.proximity, "min_absence_weeks", Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </label>
              <label className="text-xs text-[#666]">
                Outreach staleness (weeks)
                <input
                  type="number"
                  min={0}
                  value={row.min_outreach_weeks}
                  onChange={(e) => updateField(row.proximity, "min_outreach_weeks", Number(e.target.value))}
                  className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
                />
              </label>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleSave(row)}
                disabled={pending}
                className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
              >
                Save
              </button>
              {savedProximity === row.proximity && <span className="text-xs text-[#155724]">Saved.</span>}
            </div>
          </div>
        ))}
      </div>

      {/* Owner-requested (27 Dec 2026, migration 0137). */}
      <div className="border border-[#f0f0f0] rounded-lg p-4 mt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand mb-3">
          Missed last service
          <InfoTip title="Missed last service" className="[&_svg]:h-4 [&_svg]:w-4">
            <p>
              A light orange card on the Dashboard for each {appSettings.member_label.toLowerCase()} who came to the
              previous service but missed the last one, and a line about them in the weekly recap. The card shows from
              the day after the service until someone logs an outreach entry, or the next service day.
            </p>
          </InfoTip>
        </h3>
        {appSettingsError && <p className="mb-2 text-sm text-[#dc3545]">{appSettingsError}</p>}
        <label className="flex items-center gap-2 text-sm text-[#333] mb-3">
          <input
            type="checkbox"
            checked={appSettings.missed_last_service_cards}
            onChange={(e) => updateAppField("missed_last_service_cards", e.target.checked)}
          />
          Prompt for outreach after one missed service
        </label>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSaveAppSettings}
            disabled={pending}
            className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            Save
          </button>
          {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
        </div>
      </div>

      {/* Owner-requested (15 Oct 2026, migration 0116): the Dashboard's
          My Servants Team cards have their own thresholds. */}
      <div className="border border-[#f0f0f0] rounded-lg p-4 mt-4">
        <h3 className="flex items-center gap-1.5 text-sm font-bold text-brand mb-3">
          {L.servants}
          <InfoTip title={L.servants} className="[&_svg]:h-4 [&_svg]:w-4">
            <p>
              For the Dashboard&rsquo;s &ldquo;My {L.servants} Team&rdquo; cards, seen by {L.coordinatorsLower} and{" "}
              {L.generalCoordinatorsLower}.
            </p>
          </InfoTip>
        </h3>
        {appSettingsError && <p className="mb-2 text-sm text-[#dc3545]">{appSettingsError}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="text-xs text-[#666]">
            Absent for (weeks in a row)
            <input
              type="number"
              min={1}
              max={52}
              value={appSettings.servant_absence_weeks}
              onChange={(e) => updateAppField("servant_absence_weeks", Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
          </label>
          <label className="text-xs text-[#666]">
            App not used for (days)
            <input
              type="number"
              min={1}
              max={365}
              value={appSettings.servant_quiet_days}
              onChange={(e) => updateAppField("servant_quiet_days", Number(e.target.value))}
              className="mt-1 w-full rounded-md border border-[#ddd] px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
          </label>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSaveAppSettings}
            disabled={pending}
            className="rounded-md bg-brand px-4 py-1.5 text-xs font-semibold text-white hover:bg-brand-dark disabled:opacity-60"
          >
            Save
          </button>
          {appSettingsSaved && <span className="text-xs text-[#155724]">Saved.</span>}
        </div>
      </div>
    </div>
    </div>
  );
}
