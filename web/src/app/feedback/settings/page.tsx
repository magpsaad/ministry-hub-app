import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/get-current-user";
import { createClient } from "@/lib/supabase/server";
import { getAppSettings } from "@/lib/app-settings";
import { getRoleLabels } from "@/lib/role-labels-server";
import { FeedbackHeader } from "@/components/feedback/FeedbackHeader";
import { FeedbackSettingsForm } from "@/components/feedback/FeedbackSettingsForm";
import type { FeedbackSettings } from "@/lib/youth-feedback";

/** Youth Feedback settings (migration 0139), Admins only. */
export default async function FeedbackSettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const [settings, L, { data, error }] = await Promise.all([
    getAppSettings(),
    getRoleLabels(),
    supabase.rpc("youth_feedback_settings"),
  ]);
  if (error?.code === "42501") redirect("/");
  if (error) throw new Error(error.message);

  return (
    <div className="min-h-full bg-[#f5f5f5]">
      <FeedbackHeader title={`${settings.member_label} Feedback Settings`} />
      <main className="max-w-2xl mx-auto px-4 py-6">
        <FeedbackSettingsForm
          initial={data as FeedbackSettings}
          memberLabel={settings.member_label}
          roleNames={{
            admin: "Admins",
            general_coordinator: L.generalCoordinators,
            sub_coordinator: L.coordinators,
            servant: L.servants,
          }}
        />
      </main>
    </div>
  );
}
