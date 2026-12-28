-- Undoes 0138_release_number_right_away.sql.
do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;
drop trigger if exists trg_app_releases_tell_app on app_releases;
drop function if exists release_changed();
