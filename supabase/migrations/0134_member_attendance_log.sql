-- 0134_member_attendance_log.sql -- ONE YOUTH'S ATTENDANCE LOG IN ONE CALL
-- (owner-requested 28 Nov 2026). The youth's record gets an "Attendance Log"
-- button showing the same list the Attendance sheet's % opens. The sheet
-- reads the whole class; this reads just what one youth's list needs:
--   * the youth's class and join date,
--   * the service days they were at, and the events they were at,
--   * the class's service days (days anyone in the class has attendance --
--     the days the sheet's % counts),
--   * the attendance-taking events for the class (or the whole ministry)
--     that have started, each marked held once it's over or someone in the
--     class was there.
-- SECURITY INVOKER: every read goes through the tables' own security rules,
-- exactly as the sheet's reads do. The app picks the service weekday and the
-- period (lib/attendance-average.ts), as on the sheet.
-- Run once per environment, QA first:
--     begin; set local search_path to qa; \i 0134_member_attendance_log.sql; commit;
-- Undo with 0134_down_member_attendance_log.sql (deploy the app that doesn't
-- call it first). Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

create or replace function member_attendance_log(p_member uuid, p_today date)
returns jsonb
language sql stable security invoker as $$
  with m as (
    select id, group_id, join_date from members where id = p_member
  ),
  class_rows as (
    select r.service_date, r.event_id
      from attendance_records r
      join members x on x.id = r.member_id
     where x.group_id = (select group_id from m)
       and x.status = 'active'
       and r.attendee_type = 'member'
  )
  select case when not exists (select 1 from m) then null else jsonb_build_object(
    'group_id', (select group_id from m),
    'join_date', (select join_date from m),
    'present_dates', coalesce((select jsonb_agg(r.service_date order by r.service_date)
                                 from attendance_records r
                                where r.member_id = p_member and r.attendee_type = 'member' and r.event_id is null), '[]'::jsonb),
    'present_events', coalesce((select jsonb_agg(r.event_id)
                                  from attendance_records r
                                 where r.member_id = p_member and r.attendee_type = 'member' and r.event_id is not null), '[]'::jsonb),
    'class_dates', coalesce((select jsonb_agg(d order by d)
                               from (select distinct service_date d from class_rows where event_id is null) s), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
                               'id', e.id,
                               'date', e.start_date,
                               'endDate', e.end_date,
                               'title', e.title,
                               'groupIds', case when e.audience = 'all' then null else to_jsonb(e.audience_group_ids) end,
                               'held', e.end_date < p_today or exists (select 1 from class_rows c where c.event_id = e.id))
                             order by e.start_date)
                          from service_calendar_events e
                         where e.take_attendance
                           and e.start_date <= p_today
                           and (e.audience = 'all' or (select group_id from m) = any(e.audience_group_ids))), '[]'::jsonb)
  ) end;
$$;

do $$
declare s text := current_schema();
begin
  execute format('alter function member_attendance_log(uuid, date) set search_path = %I, public, pg_temp', s);
  revoke all on function member_attendance_log(uuid, date) from public, anon;
  grant execute on function member_attendance_log(uuid, date) to authenticated;
end
$$;
