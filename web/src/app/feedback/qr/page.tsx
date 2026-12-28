import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/get-current-user";
import { getAccessSummary } from "@/lib/roles";
import { getAppSettings } from "@/lib/app-settings";
import { getFeedbackQrCode } from "@/lib/qrcodes";
import { feedbackLinkVisible } from "@/lib/youth-feedback";
import { FeedbackHeader } from "@/components/feedback/FeedbackHeader";
import { QrCodesInteractive } from "@/components/qrcodes/QrCodesInteractive";

/** The ministry's feedback QR code, for whoever can open Youth Feedback. */
export default async function FeedbackQrPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [access, settings] = await Promise.all([getAccessSummary(user.id), getAppSettings()]);
  if (!feedbackLinkVisible(settings.youth_feedback_enabled, settings.youth_feedback_roles, access)) redirect("/");
  const code = await getFeedbackQrCode();
  if (!code) redirect("/feedback");

  return (
    <div className="min-h-full bg-[#f5f5f5]">
      <div className="print:hidden contents">
        <FeedbackHeader title="Feedback QR Code" />
      </div>
      <main className="max-w-md mx-auto px-4 py-6">
        <QrCodesInteractive qrCodes={[code]} logoUrl={settings.logo_url ?? null} fileTitle={code.label} printLabel="Print" />
      </main>
    </div>
  );
}
