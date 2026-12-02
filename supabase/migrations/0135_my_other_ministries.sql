-- 0135_my_other_ministries.sql -- THE "NO ACCESS" PAGE NAMES THE MINISTRIES THE
-- PERSON IS ALREADY REGISTERED IN (owner-requested 2 Dec 2026).
-- Why: someone registered in one ministry who lands on another ministry's
-- address saw "You don't have access" with a small, faded link to join, and
-- many missed it and phoned the owner. The page now says "You're already
-- registered in <ministry>. Do you also want to register for <this one>?".
-- The owner's clarified rule (2 Dec 2026): nobody in a ministry may see
-- anything about the OTHER ministries' people, data or servants -- but naming
-- the ministries a person themselves belongs to is fine.
-- * my_other_ministry_names(): for the signed-in person only -- the full
--   titles (Ministry Settings -> long title) of the OTHER ministries where
--   they hold a role or have a registration waiting. Their own memberships and
--   nothing else; empty for anyone else. Same people as my_access_here()'s
--   "elsewhere".
-- Run once per environment, QA first:
--     begin; set local search_path to qa; \i 0135_my_other_ministries.sql; commit;
-- Undo with 0135_down_my_other_ministries.sql. Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

create or replace function my_other_ministry_names()
returns text[]
language sql stable security definer as $$
  with me as (select auth.uid() as uid, current_ministry_id() as m)
  select coalesce(array_agg(s.app_title_long order by s.app_title_long), '{}'::text[])
  from me
  join app_settings s on s.ministry_id <> me.m
  where me.uid is not null and me.m is not null
    and (exists (select 1 from user_roles r where r.user_id = me.uid and r.ministry_id = s.ministry_id)
         or exists (select 1 from pending_servants p
                    where p.submitted_by_profile_id = me.uid and p.ministry_id = s.ministry_id
                      and p.resulting_profile_id is null));
$$;

do $$
declare s text := current_schema();
begin
  execute format('alter function my_other_ministry_names() set search_path = %I, public, pg_temp', s);
  revoke all on function my_other_ministry_names() from public, anon;
  grant execute on function my_other_ministry_names() to authenticated;
end
$$;
