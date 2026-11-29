"use server";

import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/app-settings";
import { DEFAULT_GREETING, GREETING_MAX, greetingFromDisplay } from "@/lib/outreach-greeting";

/** My Settings -> Outreach Greeting (owner-requested 28 Nov 2026, migration
 * 0133). Takes the text as the box shows it ("[Youth's first name]"), stores
 * it with short codes. Empty (or the standard wording) clears it. */
export async function saveMyGreetingAction(display: string) {
  const settings = await getAppSettings();
  const typed = greetingFromDisplay(display, settings.member_label).trim();
  // The standard wording is stored as "none", so it follows any later change.
  const stored = typed === DEFAULT_GREETING ? "" : typed;
  if (stored.length > GREETING_MAX) return { error: `Please keep the greeting to ${GREETING_MAX} characters or fewer.` };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_my_outreach_greeting", { p_greeting: stored });
  if (error) return { error: error.message };
  return { error: null };
}
