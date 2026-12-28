/** Owner-requested (15 Oct 2026, migration 0116): the Dashboard panels each
 * person can choose to start open or collapsed (My Settings -> Dashboard).
 * The Overview always stays open. */
export const DASHBOARD_PANELS = ["servant_team", "birthdays", "registrations", "actions_needed"] as const;
export type DashboardPanel = (typeof DASHBOARD_PANELS)[number];
export type DashboardStartOpen = Record<DashboardPanel, boolean>;

/** Used until the person chooses otherwise. Actions Needed starts expanded for
 * everyone (owner-requested 28 Dec 2026), so servants see their own list as
 * soon as they open the app; the other panels start collapsed. */
export const DEFAULT_START_OPEN: DashboardStartOpen = {
  servant_team: false,
  birthdays: false,
  registrations: false,
  actions_needed: true,
};

/** "Youth" stays "Youth"; any other word gets an "s" ("Students"). */
export function memberPlural(memberLabel: string): string {
  return /youth$/i.test(memberLabel) ? memberLabel : `${memberLabel}s`;
}

/** The panels' names, in this ministry's words. */
export function dashboardPanelNames(memberLabel: string, servantsLabel: string): Record<DashboardPanel, string> {
  return {
    servant_team: `My ${servantsLabel} Team`,
    birthdays: `${memberLabel} Birthdays`,
    registrations: `New ${memberLabel} Registrations`,
    actions_needed: `Actions Needed for the ${memberPlural(memberLabel)}`,
  };
}
