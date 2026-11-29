/** Owner-requested (28 Nov 2026, migration 0133): each servant's own Text /
 * WhatsApp greeting. Stored with short codes -- {youth}, {me}, {ministry},
 * {ministry_long} -- that are filled in when a message is opened. On the
 * settings page they show as plain words in brackets ("[Youth's first
 * name]"), so the stored text never depends on how a ministry words things. */

export const GREETING_MAX = 300;

/** The standard wording (what everyone had before 0133). */
export const DEFAULT_GREETING = "Hi {youth}, it's {me} from {ministry} 🙂";

export type GreetingCode = "youth" | "me" | "ministry" | "ministry_long";

export const GREETING_CODES: GreetingCode[] = ["youth", "me", "ministry", "ministry_long"];

/** The words a code shows as on the settings page. */
export function greetingCodeLabel(code: GreetingCode, memberLabel: string): string {
  switch (code) {
    case "youth":
      return `${memberLabel}'s first name`;
    case "me":
      return "My first name";
    case "ministry":
      return "Ministry short name";
    case "ministry_long":
      return "Ministry full name";
  }
}

/** Stored text -> what the settings box shows. */
export function greetingToDisplay(stored: string, memberLabel: string): string {
  let out = stored;
  for (const code of GREETING_CODES) out = out.split(`{${code}}`).join(`[${greetingCodeLabel(code, memberLabel)}]`);
  return out;
}

/** What the settings box shows -> stored text. Brackets are matched without
 * minding capitals or extra spaces. */
export function greetingFromDisplay(display: string, memberLabel: string): string {
  let out = display;
  for (const code of GREETING_CODES) {
    const words = greetingCodeLabel(code, memberLabel)
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    out = out.replace(new RegExp(`\\[\\s*${words}\\s*\\]`, "gi"), `{${code}}`);
  }
  return out;
}

function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** The greeting as it goes into the message. The person's own (or the
 * standard one), with the names filled in. With no ministry name known, the
 * standard wording's " from …" is left out, as before. */
export function fillGreeting(
  template: string | null | undefined,
  values: { youthName: string | null; servantName: string | null; ministryShort: string | null; ministryLong: string | null },
): string {
  const own = template?.trim() || null;
  let t = own ?? DEFAULT_GREETING;
  if (!own && !values.ministryShort) t = t.replace(" from {ministry}", "");
  const fill: Record<GreetingCode, string> = {
    youth: firstName(values.youthName),
    me: firstName(values.servantName),
    ministry: values.ministryShort ?? "",
    ministry_long: values.ministryLong ?? values.ministryShort ?? "",
  };
  return t.replace(/\{(youth|me|ministry_long|ministry)\}/g, (_, code: GreetingCode) => fill[code]);
}
