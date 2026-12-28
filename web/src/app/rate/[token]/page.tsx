import { getAppSettings } from "@/lib/app-settings";
import { hasCheckinPass } from "@/lib/checkin-session";
import { createCheckinClient } from "@/lib/supabase/checkin-client";
import { formatNight, type PollForm } from "@/lib/youth-feedback";
import { AppLogo } from "@/components/AppLogo";
import { CheckinGate } from "@/components/checkin/CheckinGate";
import { FeedbackPoll } from "@/components/feedback/FeedbackPoll";

const MESSAGES = {
  invalid: ["Invalid Feedback Code", "This QR code isn’t recognized."],
  off: ["Feedback Is Off", "This QR code isn’t in use right now."],
  closed: ["Feedback Is Closed", "Feedback opens during service hours."],
} as const;

/** The public, no-login, anonymous feedback page behind the ministry's one
 * feedback QR code (migration 0139). Like check-in: a one-time bot check,
 * and the database is reached only from this server. */
export default async function FeedbackPollPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const [settings, hasPass] = await Promise.all([getAppSettings(), valid ? hasCheckinPass(token) : false]);

  let form: PollForm = { state: "invalid" };
  if (valid && hasPass) {
    const supabase = await createCheckinClient();
    const { data, error } = await supabase.rpc("youth_feedback_form", { p_token: token });
    if (error) throw new Error(error.message);
    form = data as PollForm;
  }

  return (
    <div className="min-h-full bg-[#f5f5f5]">
      <header className="bg-gradient-to-br from-brand to-brand-light text-white px-5 py-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.1)]">
        <div className="flex justify-center">
          <AppLogo logoUrl={settings.logo_url} title={settings.app_title_short} size={56} />
        </div>
        <h1 className="mt-3 text-xl font-bold">{settings.app_title_short}</h1>
        <p className="mt-1 text-sm opacity-90">{settings.member_label} Feedback</p>
      </header>
      <main className="max-w-md mx-auto px-4 py-6">
        {valid && !hasPass ? (
          <CheckinGate token={token} purpose="feedback" />
        ) : form.state === "open" ? (
          <>
            <div className="mb-4 text-center">
              <p className="text-lg font-bold text-[#333]">{form.session?.topic || "Tonight’s session"}</p>
              <p className="text-sm text-[#666]">
                {[form.session?.speaker, form.session?.format, formatNight(form.date)].filter(Boolean).join(", ")}
              </p>
            </div>
            <FeedbackPoll token={token} questions={form.questions} />
          </>
        ) : (
          <div className="rounded-xl bg-white p-6 text-center shadow-[0_4px_20px_rgba(0,0,0,0.06)]">
            <h2 className="text-lg font-bold text-[#dc3545]">{MESSAGES[form.state][0]}</h2>
            <p className="mt-2 text-sm text-[#666]">{MESSAGES[form.state][1]}</p>
          </div>
        )}
      </main>
    </div>
  );
}
