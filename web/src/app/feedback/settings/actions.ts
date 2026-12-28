"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { roleWords } from "@/lib/role-labels-server";
import { ministrySettingsChanged } from "@/lib/ministry-cache-refresh";
import type { FeedbackSettings } from "@/lib/youth-feedback";

/** Saves the whole settings page in one call; the database allows Admins
 * only. */
export async function saveFeedbackSettingsAction(settings: FeedbackSettings): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("youth_feedback_save_settings", { p: settings });
  if (error) {
    return {
      error: error.code === "23505" ? "Two question types have the same name." : await roleWords(error.message),
    };
  }
  await ministrySettingsChanged();
  revalidatePath("/", "layout");
  return { error: null };
}
