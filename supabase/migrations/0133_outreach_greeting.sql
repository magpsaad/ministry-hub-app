-- 0133_outreach_greeting.sql -- EACH SERVANT'S OWN TEXT / WHATSAPP GREETING
-- (owner-requested 28 Nov 2026). The outreach form's Text and WhatsApp
-- buttons fill in "Hi {youth}, it's {me} from {ministry} 🙂"; each person can
-- now word it their own way in My Settings -> Outreach Greeting.
--
-- * profiles.outreach_greeting: the person's greeting, with {youth} (the
--   youth's first name), {me} (their own first name), {ministry} (the
--   ministry's short name) and {ministry_long} (its full name) filled in when
--   a message is opened. Null = the standard wording. Up to 300 letters.
-- * set_my_outreach_greeting(text): saves (or, empty, clears) the signed-in
--   person's own greeting in this ministry -- nobody can set anyone else's.
-- * outreach_contact(member): what the outreach buttons need in ONE call --
--   the youth's home address (through members' own security rule, as
--   before) and the person's greeting. Replaces the app's members read.
-- Run once per environment, QA first:
--     begin; set local search_path to qa; \i 0133_outreach_greeting.sql; commit;
-- Undo with 0133_down_outreach_greeting.sql (deploy the app that doesn't
-- call it first). Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

alter table profiles add column if not exists outreach_greeting text;
alter table profiles drop constraint if exists profiles_outreach_greeting_len;
alter table profiles add constraint profiles_outreach_greeting_len
  check (outreach_greeting is null or char_length(outreach_greeting) between 1 and 300);

create or replace function set_my_outreach_greeting(p_greeting text)
returns void
language plpgsql security definer as $$
declare v text := nullif(btrim(coalesce(p_greeting, '')), '');
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if char_length(v) > 300 then
    raise exception 'Please keep the greeting to 300 characters or fewer.';
  end if;
  update profiles set outreach_greeting = v
   where ministry_id = current_ministry_id() and id = auth.uid();
  if not found then
    raise exception 'Your profile wasn''t found.';
  end if;
end
$$;

create or replace function outreach_contact(p_member uuid)
returns jsonb
language sql stable security invoker as $$
  select jsonb_build_object(
    'address', (select nullif(btrim(m.home_address), '') from members m where m.id = p_member),
    'greeting', (select p.outreach_greeting from profiles p
                  where p.ministry_id = current_ministry_id() and p.id = auth.uid()));
$$;

do $$
declare s text := current_schema();
begin
  execute format('alter function set_my_outreach_greeting(text) set search_path = %I, public, pg_temp', s);
  execute format('alter function outreach_contact(uuid) set search_path = %I, public, pg_temp', s);
  revoke all on function set_my_outreach_greeting(text) from public, anon;
  revoke all on function outreach_contact(uuid) from public, anon;
  grant execute on function set_my_outreach_greeting(text) to authenticated;
  grant execute on function outreach_contact(uuid) to authenticated;
end
$$;
