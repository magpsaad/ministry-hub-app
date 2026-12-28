"use server";

import { createCheckinClient } from "@/lib/supabase/checkin-client";
import { hasCheckinPass } from "@/lib/checkin-session";
import { nightDeviceHash } from "@/lib/feedback-device";

export async function sendFeedbackAction(token: string, answers: Record<string, number | string>): Promise<{ error: string | null }> {
  if (!/^[0-9a-f-]{36}$/i.test(token) || !(await hasCheckinPass(token))) {
    return { error: "Please reload the page and try again." };
  }
  const supabase = await createCheckinClient();
  const { error } = await supabase.rpc("youth_feedback_submit", {
    p_token: token,
    p_device: await nightDeviceHash(token),
    p_answers: answers,
  });
  return { error: error ? error.message : null };
}
