"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getRoleLabels } from "@/lib/role-labels-server";
import {
  getMemberOutreach,
  getOutreachEntries,
  getFollowUpsDue,
  type OutreachEntry,
  type OutreachEntryFull,
  type FollowUpDueEntry,
} from "@/lib/outreach";
import { getAppSettings } from "@/lib/app-settings";

export async function getMemberOutreachAction(memberId: string): Promise<OutreachEntry[]> {
  return getMemberOutreach(memberId);
}

export async function getOutreachEntriesAction(groupId: string): Promise<OutreachEntryFull[]> {
  return getOutreachEntries(groupId);
}

export async function getFollowUpsDueAction(groupId: string): Promise<FollowUpDueEntry[]> {
  return getFollowUpsDue(groupId);
}

/** Owner-requested (4 Oct 2026): what the outreach form's Text / WhatsApp /
 * Visit buttons need for one youth -- their home address (Visit), the
 * ministry's short and full names, and (0133, 28 Nov 2026) the signed-in
 * servant's own greeting. The address and greeting come in one call
 * (outreach_contact), read as the servant, so the usual access rules decide
 * whether the address comes back; the names come from the cached settings. */
export async function getOutreachContactAction(memberId: string): Promise<{
  address: string | null;
  ministryName: string | null;
  ministryLongName: string | null;
  greeting: string | null;
}> {
  const supabase = await createClient();
  const [{ data }, settings] = await Promise.all([
    supabase.rpc("outreach_contact", { p_member: memberId }),
    getAppSettings(),
  ]);
  const row = (data ?? {}) as { address?: string | null; greeting?: string | null };
  return {
    address: row.address?.trim() || null,
    ministryName: settings.app_title_short || null,
    ministryLongName: settings.app_title_long || null,
    greeting: row.greeting?.trim() || null,
  };
}

export type AddOutreachInput = {
  member_id: string;
  occurred_at: string; // ISO datetime
  type: string | null;
  notes: string | null;
  follow_up_due: string | null;
};

/** Servant always defaults to the current user (REQUIREMENTS.md §6.6), even
 * when launched as a "quick outreach" from Birthdays/Member Detail rather
 * than not the member's assigned servant. */
export async function addOutreachEntryAction(groupId: string, input: AddOutreachInput) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in" };

  const { error } = await supabase.from("outreach_entries").insert({
    member_id: input.member_id,
    servant_id: user.id,
    occurred_at: input.occurred_at,
    type: input.type,
    notes: input.notes,
    follow_up_due: input.follow_up_due,
  });
  if (error) {
    return {
      error: /row-level security/i.test(error.message)
        ? "You don't have permission to add outreach for this person (view-only access)."
        : error.message,
    };
  }

  revalidatePath(`/g/${groupId}/dashboard`);
  revalidatePath(`/g/${groupId}/outreach`);
  return { error: null };
}

export type EditOutreachInput = {
  occurred_at: string;
  type: string | null;
  notes: string | null;
  follow_up_due: string | null;
};

/** RLS restricts this to the entry's own creator regardless of what the UI
 * shows (REQUIREMENTS.md §6.6 -- "only the creator sees Edit/Delete"). */
export async function updateOutreachEntryAction(groupId: string, entryId: string, input: EditOutreachInput) {
  const supabase = await createClient();
  const { error } = await supabase
    .from("outreach_entries")
    .update({
      occurred_at: input.occurred_at,
      type: input.type,
      notes: input.notes,
      follow_up_due: input.follow_up_due,
    })
    .eq("id", entryId);
  if (error) return { error: error.message };

  revalidatePath(`/g/${groupId}/outreach`);
  return { error: null };
}

/** REQUIREMENTS.md §6.3/§7.1 -- dismisses one Follow-up Due Actions Needed
 * card. Sets `follow_up_dismissed_at` rather than clearing `follow_up_due`
 * itself, so the original entry's follow-up date stays visible as a record;
 * only its "still needs action" state is cleared. Logged as OUTREACH_UPDATED
 * -- this is an update to the outreach entry, not a distinct audit action
 * type of its own.
 *
 * Owner-reported: only the servant who logged the entry (servant_id) should
 * be able to dismiss its own follow-up card -- same issue and same fix as
 * dismissNewAssignmentAction's (members/actions.ts), RLS alone only scopes
 * by group, not by person. */
export async function dismissFollowUpAction(groupId: string, entryId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in" };

  const { data: entry } = await supabase.from("outreach_entries").select("servant_id").eq("id", entryId).single();
  if (!entry || entry.servant_id !== user.id) {
    const L = await getRoleLabels();
    return { error: `Only the ${L.servantLower} who logged this entry can dismiss it.` };
  }

  const { error } = await supabase
    .from("outreach_entries")
    .update({ follow_up_dismissed_at: new Date().toISOString() })
    .eq("id", entryId);
  if (error) return { error: error.message };

  revalidatePath(`/g/${groupId}/dashboard`);
  return { error: null };
}

export async function deleteOutreachEntryAction(groupId: string, entryId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("outreach_entries").delete().eq("id", entryId);
  if (error) return { error: error.message };

  revalidatePath(`/g/${groupId}/outreach`);
  revalidatePath(`/g/${groupId}/dashboard`);
  return { error: null };
}
