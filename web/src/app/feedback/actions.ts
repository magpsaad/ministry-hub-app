"use server";

import { createClient } from "@/lib/supabase/server";
import { roleWords } from "@/lib/role-labels-server";

/** The database checks who may do each of these. */
async function call(fn: string, args: Record<string, unknown>): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn, args);
  return { error: error ? await roleWords(error.message) : null };
}

export async function saveFeedbackSessionAction(date: string, speaker: string, topic: string, format: string) {
  return call("youth_feedback_save_session", { p_date: date || null, p_speaker: speaker, p_topic: topic, p_format: format });
}

export async function removeFeedbackSessionAction(date: string) {
  return call("youth_feedback_remove_session", { p_date: date });
}

export async function deleteFeedbackCommentAction(id: string) {
  return call("youth_feedback_delete_comment", { p_id: id });
}
