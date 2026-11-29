-- 0133_down_outreach_greeting.sql -- undoes 0133 (deploy the app that
-- doesn't call outreach_contact / set_my_outreach_greeting first). Every
-- saved greeting is lost.
--     begin; set local search_path to qa; \i 0133_down_outreach_greeting.sql; commit;

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

drop function if exists outreach_contact(uuid);
drop function if exists set_my_outreach_greeting(text);
alter table profiles drop constraint if exists profiles_outreach_greeting_len;
alter table profiles drop column if exists outreach_greeting;
