/** Owner-requested (17 Oct 2026, migration 0121): someone who serves (or has
 * registered) in another ministry and has nothing on THIS ministry's address
 * -- a failed sign-in landed them here, a wrong link, an old bookmark -- sees
 * this page instead of this ministry's registration form. Registering here
 * anyway takes a deliberate "Yes, register" (JOIN_PARAM).
 *
 * The rule behind it, as the owner clarified it on 2 Dec 2026 (migration
 * 0135): nobody in a ministry may see anything about the OTHER ministries'
 * people, data or servants. Naming the ministries a person is themselves
 * registered in is fine, and the page does (my_other_ministry_names()). */
export const NO_ACCESS_PATH = "/no-access";
export const JOIN_PARAM = "join";

export type AccessHere = { roleHere: boolean; pendingHere: boolean; elsewhere: boolean };

/** Reads my_access_here()'s answer: the signed-in person's own standing on
 * this address. */
export function parseAccess(data: unknown): AccessHere {
  const row = (data as { role_here: boolean; pending_here: boolean; elsewhere: boolean }[] | null)?.[0];
  return {
    roleHere: row?.role_here === true,
    pendingHere: row?.pending_here === true,
    elsewhere: row?.elsewhere === true,
  };
}

/** "A", "A and B", "A, B and C" -- the ministries a person is registered in. */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Nothing here, but serves or has registered in another ministry. */
export function belongsElsewhere(a: AccessHere): boolean {
  return !a.roleHere && !a.pendingHere && a.elsewhere;
}
