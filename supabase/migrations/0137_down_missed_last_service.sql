-- Undoes 0137_missed_last_service.sql. Put the previous code back FIRST:
-- the app reads app_settings.missed_last_service_cards on every page.
do $$
declare
  v text; pair text[];
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
  v := pg_get_functiondef('notify_tick()'::regprocedure);
  foreach pair slice 1 in array array[
    array[E'  v_m int; v_missed date; v_flagged uuid[];\n', ''],
    array[E'select count(*), coalesce(array_agg(y.member_id), ''{}'') into v_y, v_flagged\n'
          || E'          from notification_yellow(r.id) y where y.assigned_servant_id = rec.uid;\n'
          || E'        select count(*), max(q.missed_on) into v_m, v_missed\n'
          || E'          from missed_last_service(r.id, rec.uid) q where q.member_id <> all (v_flagged);\n',
          E'select count(*) into v_y from notification_yellow(r.id) y where y.assigned_servant_id = rec.uid;\n'],
    array['v_y + v_m + v_b', 'v_y + v_b'],
    array[E'          if v_m > 0 then v_parts := v_parts || (v_m || '' missed '' || to_char(v_missed, ''FMDay'') || '' but came the service before''); end if;\n', '']
  ] loop
    if position(pair[1] in v) = 0 then raise exception 'notify_tick has changed; patch it by hand'; end if;
    v := replace(v, pair[1], pair[2]);
  end loop;
  execute v;
end
$$;
drop function if exists missed_last_service(text, uuid);
update notification_events
set description = 'How many of your youths need outreach, are newly assigned, have follow-ups due or birthdays coming up -- and, for Coordinators and General Coordinators, how their servants are doing.'
where event = 'weekly_recap';
alter table app_settings drop column if exists missed_last_service_cards;
