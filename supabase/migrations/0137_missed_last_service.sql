-- 0137_missed_last_service.sql (owner-requested 27 Dec 2026)
--
-- Prompt for outreach to a youth who came to their class's previous service
-- but missed the last one.
--
--    * app_settings.missed_last_service_cards (default ON, every ministry):
--      the Dashboard's light orange Actions Needed cards, and the recap line.
--      The cards are worked out from what the Dashboard already reads
--      (lib/actions-needed.ts computeMissedLastService), no extra read.
--    * missed_last_service(ministry, servant): the same rule for the weekly
--      recap -- that servant's own youths. Internal, called by notify_tick.
--      "The last service" is the latest service weekday BEFORE today, so
--      nobody is flagged while attendance is still being taken, and the next
--      service day clears it. A class that took no attendance that day is
--      skipped; "the previous service" is the class's own last one before it.
--      Cleared by outreach logged on the missed day or later.
--    * notify_tick: a recap part, "2 missed Friday but came the service
--      before". Youths already counted as needing outreach (the long-absence
--      rule) aren't counted twice.
--
-- Run once per environment, QA first, BEFORE the code:
--     begin; set local search_path to qa; \i 0137_missed_last_service.sql; commit;
-- Undo with 0137_down_missed_last_service.sql. Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

alter table app_settings
  add column if not exists missed_last_service_cards boolean not null default true;

create or replace function missed_last_service(p_ministry text, p_servant uuid)
returns table (member_id uuid, missed_on date, came_on date)
language sql stable security definer as $$
  with s as (
    select coalesce(timezone, 'America/Toronto') tz, service_weekday wd,
           (now() at time zone coalesce(timezone, 'America/Toronto'))::date today
    from app_settings where ministry_id = p_ministry and missed_last_service_cards
  ), d as (
    -- 0 on the service day itself: nothing to show that day
    select tz, wd, today - ((extract(isodow from today)::int - wd + 7) % 7) missed
    from s where extract(isodow from today)::int <> wd
  ), mine as materialized (
    select mem.id, mem.group_id
    from members mem
    join groups g on g.id = mem.group_id and not g.is_archived and (g.kind <> 'terminal' or handover_open(g.ministry_id))
    where mem.ministry_id = p_ministry and mem.assigned_servant_id = p_servant
      and mem.status = 'active' and not coalesce(mem.is_visitor, false)
  ), cls as materialized (
    -- once per class, not once per youth
    select c.group_id, d.missed, d.tz, prev.service_date came
    from (select distinct group_id from mine) c
    cross join d
    cross join lateral (
      select ar.service_date
      from attendance_records ar
      join members x on x.id = ar.member_id and x.group_id = c.group_id and x.status = 'active'
      where ar.ministry_id = p_ministry and ar.attendee_type = 'member' and ar.event_id is null
        and ar.service_date < d.missed and extract(isodow from ar.service_date)::int = d.wd
      order by ar.service_date desc limit 1
    ) prev
    where exists (
      select 1 from attendance_records ar
      join members x on x.id = ar.member_id and x.group_id = c.group_id and x.status = 'active'
      where ar.ministry_id = p_ministry and ar.attendee_type = 'member' and ar.event_id is null
        and ar.service_date = d.missed)
  )
  select m.id, cls.missed, cls.came
  from mine m
  join cls on cls.group_id = m.group_id
  where exists (select 1 from attendance_records ar
                where ar.member_id = m.id and ar.event_id is null and ar.service_date = cls.came)
    and not exists (select 1 from attendance_records ar
                    where ar.member_id = m.id and ar.event_id is null and ar.service_date = cls.missed)
    and not exists (select 1 from outreach_entries oe
                    where oe.member_id = m.id and (oe.occurred_at at time zone cls.tz)::date >= cls.missed)
$$;

do $$
declare
  v text; pair text[];
begin
  execute format('alter function missed_last_service(text, uuid) set search_path = %I, public, pg_temp', current_schema());
  revoke all on function missed_last_service(text, uuid) from public, anon, authenticated;

  v := pg_get_functiondef('notify_tick()'::regprocedure);
  if position('missed_last_service' in v) > 0 then return; end if;
  foreach pair slice 1 in array array[
    array[E'  v_team text;\nbegin\n',
          E'  v_team text;\n  v_m int; v_missed date; v_flagged uuid[];\nbegin\n'],
    array[E'select count(*) into v_y from notification_yellow(r.id) y where y.assigned_servant_id = rec.uid;\n',
          E'select count(*), coalesce(array_agg(y.member_id), ''{}'') into v_y, v_flagged\n'
          || E'          from notification_yellow(r.id) y where y.assigned_servant_id = rec.uid;\n'
          || E'        select count(*), max(q.missed_on) into v_m, v_missed\n'
          || E'          from missed_last_service(r.id, rec.uid) q where q.member_id <> all (v_flagged);\n'],
    array[E'if v_y + v_b + v_p + v_g > 0 or v_team is not null then',
          E'if v_y + v_m + v_b + v_p + v_g > 0 or v_team is not null then'],
    array[E'          if v_b > 0 then v_parts := v_parts || (v_b || '' newly assigned''); end if;\n',
          E'          if v_m > 0 then v_parts := v_parts || (v_m || '' missed '' || to_char(v_missed, ''FMDay'') || '' but came the service before''); end if;\n'
          || E'          if v_b > 0 then v_parts := v_parts || (v_b || '' newly assigned''); end if;\n']
  ] loop
    if (length(v) - length(replace(v, pair[1], ''))) <> length(pair[1]) then
      raise exception 'notify_tick has changed; patch it by hand (%)', left(pair[1], 60);
    end if;
    v := replace(v, pair[1], pair[2]);
  end loop;
  execute v;
end
$$;

-- (descriptions are limited to 200 characters)
update notification_events
set description = 'How many of your youths need outreach, missed the last service, are new, have follow-ups due or birthdays -- and, for Coordinators and General Coordinators, how their servants are doing.'
where event = 'weekly_recap';
