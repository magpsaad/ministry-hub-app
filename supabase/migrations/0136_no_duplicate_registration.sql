-- 0136_no_duplicate_registration.sql -- ONE REGISTRATION PER PERSON
-- (owner-reported 4 Dec 2026, Engy Nasr in SAY). She checked in with the
-- QR code as a new servant (that made her registration), then signed in.
-- The app couldn't tell that registration was hers -- a QR one is only tied
-- to an account when it's approved -- so it showed her the registration
-- form. She was approved while the form was open, then pressed Submit, and
-- that made a second registration with the same email, which then sat on
-- Pending Servants as "hasn't opened the app yet".
--
-- * prepare_own_registration() -- the /register page, every load (replaces
--   its absorb_own_pending_registration() call, which it still does):
--   someone with no role here and no registration of their own here takes
--   over the newest waiting QR registration made with THEIR OWN confirmed
--   sign-in email (the same rule approvals use, 0078). They then see
--   "Awaiting approval" instead of the form. Their QR check-ins stay with it.
-- * submit_own_servant_registration() -- the form's Submit:
--   - someone who already serves here (approved while the form was open)
--     makes no registration; their answers go onto their own profile where
--     it's blank, and it returns null so the app takes them in;
--   - otherwise it takes over the QR registration (as above) before
--     looking for their own, so a form opened before that still updates the
--     one registration instead of adding a second.
-- A registration made with a different email than the sign-in one can't be
-- matched safely and still shows separately, as before.
-- Run once per environment, QA first, BEFORE the app code that calls
-- prepare_own_registration():
--     begin; set local search_path to qa; \i 0136_no_duplicate_registration.sql; commit;
-- Undo with 0136_down_no_duplicate_registration.sql (deploy the app that
-- doesn't call prepare_own_registration first). Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

-- Internal: tie the newest waiting QR registration made with the caller's
-- own confirmed email to them, unless they already have one of their own.
create or replace function claim_own_checkin_registration(p_uid uuid, p_m text)
returns void language plpgsql security definer as $$
declare v_email text; v_id uuid;
begin
  if p_uid is null or p_m is null then return; end if;
  if exists (select 1 from pending_servants
             where ministry_id = p_m and submitted_by_profile_id = p_uid and resulting_profile_id is null) then
    return;
  end if;
  select u.email into v_email from auth.users u where u.id = p_uid and u.email_confirmed_at is not null;
  if v_email is null then return; end if;
  select id into v_id from pending_servants
  where ministry_id = p_m and submitted_by_profile_id is null and resulting_profile_id is null
    and approved_at is null and lower(email) = lower(v_email)
  order by submitted_at desc limit 1;
  if v_id is null then return; end if;
  update pending_servants set submitted_by_profile_id = p_uid where id = v_id;
end
$$;

-- The /register page, every load.
create or replace function prepare_own_registration()
returns void language plpgsql security definer as $$
declare v_uid uuid := auth.uid(); v_m text := current_ministry_id();
begin
  if v_uid is null or v_m is null then return; end if;
  if not exists (select 1 from user_roles where ministry_id = v_m and user_id = v_uid) then
    perform claim_own_checkin_registration(v_uid, v_m);
  end if;
  perform absorb_own_pending_registration();
end
$$;

create or replace function submit_own_servant_registration(p_phone text, p_gender text,
                                                           p_father_of_confession text default null,
                                                           p_comments text default null)
returns uuid language plpgsql security definer as $$
declare
  v_uid uuid := auth.uid();
  v_m text := current_ministry_id();
  v_email text; v_full_name text; v_pending_id uuid;
begin
  if v_uid is null then raise exception 'Not signed in'; end if;
  if not ministry_exists(v_m) then raise exception 'Unknown ministry'; end if;

  select email, full_name into v_email, v_full_name from profiles where ministry_id = v_m and id = v_uid;
  if v_full_name is null then raise exception 'Profile not found'; end if;

  -- Already serving here (approved while the form was open): no new
  -- registration, just fill in their own profile where it's blank.
  if exists (select 1 from user_roles where ministry_id = v_m and user_id = v_uid) then
    update profiles set
      phone = coalesce(profiles.phone, nullif(btrim(p_phone), '')),
      gender = coalesce(profiles.gender, p_gender),
      father_of_confession = coalesce(profiles.father_of_confession, nullif(btrim(p_father_of_confession), ''))
    where ministry_id = v_m and id = v_uid;
    return null;
  end if;

  perform claim_own_checkin_registration(v_uid, v_m);

  update pending_servants
  set phone = p_phone, gender = p_gender, father_of_confession = p_father_of_confession, registration_comments = p_comments
  where ministry_id = v_m and submitted_by_profile_id = v_uid and resulting_profile_id is null
  returning id into v_pending_id;

  if v_pending_id is null then
    insert into pending_servants (ministry_id, full_name, phone, email, father_of_confession, gender, registration_comments, submitted_by_profile_id)
    values (v_m, v_full_name, p_phone, v_email, p_father_of_confession, p_gender, p_comments, v_uid)
    returning id into v_pending_id;
  end if;
  return v_pending_id;
end
$$;

do $$
declare s text := current_schema();
begin
  execute format('alter function claim_own_checkin_registration(uuid, text) set search_path = %I, public, pg_temp', s);
  execute format('alter function prepare_own_registration() set search_path = %I, public, pg_temp', s);
  execute format('alter function submit_own_servant_registration(text, text, text, text) set search_path = %I, public, pg_temp', s);
  revoke all on function claim_own_checkin_registration(uuid, text) from public, anon, authenticated;
  revoke all on function prepare_own_registration() from public, anon;
  grant execute on function prepare_own_registration() to authenticated;
  revoke all on function submit_own_servant_registration(text, text, text, text) from public, anon;
  grant execute on function submit_own_servant_registration(text, text, text, text) to authenticated;
end
$$;
