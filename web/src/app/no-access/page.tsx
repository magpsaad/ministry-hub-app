import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/get-current-user";
import { getAppSettings } from "@/lib/app-settings";
import { createClient } from "@/lib/supabase/server";
import { AppLogo } from "@/components/AppLogo";
import { SignOutButton } from "@/components/SignOutButton";
import { LinkSpinner } from "@/components/PendingButton";
import { HeaderWordmark } from "@/components/MinistryHubBrand";
import { JOIN_PARAM, belongsElsewhere, joinNames, parseAccess } from "@/lib/no-access";

/** Owner-requested (17 Oct 2026, migration 0121) -- where someone lands who
 * serves (or has registered) in another ministry but has nothing on this
 * ministry's address. Makes no profile here. Joining this ministry anyway is
 * a deliberate second choice.
 *
 * Redesigned 2 Dec 2026 (migration 0135): the old page had one big "Exit"
 * button and a tiny faded "I want to join" link, so people who did want to
 * join missed it and phoned the owner. Now it names the ministries the person
 * is already registered in (their own memberships only) and asks the question
 * outright. The join button is the quiet one, so choosing it is explicit; the
 * highlighted button is the safe "wrong link" exit. */
export default async function NoAccessPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const supabase = await createClient();
  const [access, others, settings] = await Promise.all([
    supabase.rpc("my_access_here").then((r) => parseAccess(r.data)),
    supabase.rpc("my_other_ministry_names").then((r) => (Array.isArray(r.data) ? (r.data as string[]) : [])),
    getAppSettings(),
  ]);
  if (!belongsElsewhere(access)) redirect("/");

  return (
    <div className="min-h-full flex flex-col bg-[#f5f5f5]">
      <header className="bg-gradient-to-br from-brand to-brand-light text-white px-5 py-6 text-center shadow-[0_2px_10px_rgba(0,0,0,0.1)] relative sticky top-[var(--qa-banner-h)] z-40">
        <div className="flex justify-center">
          <AppLogo logoUrl={settings.logo_url} title={settings.app_title_short} size={60} />
        </div>
        <h1 className="mt-3 text-[22px] font-bold">{settings.app_title_long}</h1>
        <div className="absolute top-2.5 right-4">
          <SignOutButton className="text-white/70 hover:text-white transition-colors" />
        </div>
        <HeaderWordmark corner="bottom" />
      </header>
      <main className="flex-1 max-w-md w-full mx-auto px-4 py-6 space-y-4">
        <div className="rounded-xl bg-white shadow-[0_4px_20px_rgba(0,0,0,0.06)] p-5 text-center space-y-3">
          <h2 className="text-base font-bold text-brand">
            You&rsquo;re already registered in {others.length > 0 ? joinNames(others) : "another ministry"}
          </h2>
          <p className="text-sm text-[#555]">Do you also want to register for {settings.app_title_long}?</p>
          <div className="flex flex-col gap-2.5 pt-2">
            <Link
              prefetch={false}
              href={`/register?${JOIN_PARAM}=1`}
              className="block w-full rounded-lg border border-[#bbb] bg-white px-4 py-3 text-sm font-medium text-[#444] hover:bg-[#f5f5f5]"
            >
              Yes, register for {settings.app_title_long}
              <LinkSpinner />
            </Link>
            <SignOutButton className="w-full justify-center gap-1.5 rounded-lg bg-brand px-4 py-3.5 text-[15px] font-medium text-white hover:opacity-90 disabled:opacity-60">
              No, I clicked on the wrong link &rarr; Exit
            </SignOutButton>
          </div>
          <p className="pt-1 text-xs text-[#777]">
            Registering sends a request. An Admin approves it before you get access.
          </p>
        </div>
        <p className="text-center text-xs text-[#999]">Signed in as {user.email}.</p>
      </main>
    </div>
  );
}
