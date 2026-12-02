-- 0135_down_my_other_ministries.sql -- undo 0135 (QA first; the app code that
-- calls my_other_ministry_names() must be rolled back first).
--     begin; set local search_path to qa; \i 0135_down_my_other_ministries.sql; commit;

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

drop function if exists my_other_ministry_names();
