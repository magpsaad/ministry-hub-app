import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/get-current-user";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/app-settings";
import { getRoleLabels } from "@/lib/role-labels-server";
import { FeedbackHeader } from "@/components/feedback/FeedbackHeader";
import { LinkSpinner } from "@/components/PendingButton";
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
        <div className="mb-4 flex justify-end">
          <Link
            href="/feedback/qr"
            className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark shadow-[0_2px_4px_rgba(0,0,0,0.15)]"
          >
            Feedback QR Code
            <LinkSpinner />
          </Link>
        </div>
        <FeedbackResultsView
          results={data as FeedbackResults}
          serviceWeekday={settings.service_weekday}
          managersLabel={`${L.generalCoordinators} and Admins`}
        />
      </main>
    </div>
  );
}
