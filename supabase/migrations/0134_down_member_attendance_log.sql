-- 0134_down_member_attendance_log.sql -- undoes 0134 (deploy the app that
-- doesn't call member_attendance_log first).
--     begin; set local search_path to qa; \i 0134_down_member_attendance_log.sql; commit;

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

drop function if exists member_attendance_log(uuid, date);
