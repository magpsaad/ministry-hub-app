import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/get-current-user";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/app-settings";
import { getRoleLabels } from "@/lib/role-labels-server";
import { FeedbackHeader } from "@/components/feedback/FeedbackHeader";
import { FeedbackResultsView } from "@/components/feedback/FeedbackResultsView";
import type { FeedbackResults } from "@/lib/youth-feedback";

/** Youth Feedback results and session details (migration 0139). One
 * database call; it checks who may see what. */
export default async function FeedbackPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const [settings, L, { data, error }] = await Promise.all([
    getAppSettings(),
    getRoleLabels(),
    supabase.rpc("youth_feedback_results"),
  ]);
  // Switched off, or not for this person's role.
  if (error?.code === "42501") redirect("/");
  if (error) throw new Error(error.message);

  return (
    <div className="min-h-full bg-[#f5f5f5]">
      <FeedbackHeader title={`${settings.member_label} Feedback`} />
      <main className="max-w-2xl mx-auto px-4 py-6">
        <FeedbackResultsView
          results={data as FeedbackResults}
          serviceWeekday={settings.service_weekday}
          managersLabel={`${L.generalCoordinators} and Admins`}
        />
      </main>
    </div>
  );
}
