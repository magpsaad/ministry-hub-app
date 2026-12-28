-- 0138: the version number changes right away (owner-requested 27 Dec 2026).
-- The app keeps one shared copy of the latest release number and re-reads it
-- once a day. The console's release notes screen clears that copy; a release
-- added directly in the database didn't. Now any change to app_releases tells
-- the app, by the same route as the notifications (pg_net, sent after the
-- change is saved). Run AFTER the code that has /api/release-changed.
-- Never blocks saving a release: if the call can't be made, the number still
-- corrects itself within a day.
do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

create or replace function release_changed()
returns trigger language plpgsql security definer as $$
declare
  v_url text;
begin
  select regexp_replace(url, '/api/push/tick$', '/api/release-changed') into v_url
  from notification_dispatch where id = 1;
  if v_url like '%/api/release-changed' then
    perform net.http_post(url := v_url, body := '{}'::jsonb,
                          headers := '{"Content-Type": "application/json"}'::jsonb);
  end if;
  return null;
exception when others then
  return null;
end
$$;

do $$
begin
  execute format('alter function release_changed() set search_path = %I, public, pg_temp', current_schema());
end
$$;
revoke all on function release_changed() from public, anon, authenticated;

drop trigger if exists trg_app_releases_tell_app on app_releases;
create trigger trg_app_releases_tell_app
  after insert or update or delete on app_releases
  for each statement execute function release_changed();
