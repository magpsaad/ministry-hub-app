-- 0136_down_no_duplicate_registration.sql -- undoes 0136 (deploy the app
-- that calls absorb_own_pending_registration instead of
-- prepare_own_registration first).
--     begin; set local search_path to qa; \i 0136_down_no_duplicate_registration.sql; commit;

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

drop function if exists prepare_own_registration();
drop function if exists claim_own_checkin_registration(uuid, text);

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
  execute format('alter function submit_own_servant_registration(text, text, text, text) set search_path = %I, public, pg_temp', s);
end
$$;
