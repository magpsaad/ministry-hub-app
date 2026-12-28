-- Undo of 0139_youth_feedback.sql. Deletes all collected feedback.
-- Run with the code rolled back first:
--     begin; set local search_path to qa; \i 0139_down_youth_feedback.sql; commit;

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

drop function if exists youth_feedback_save_settings(jsonb);
drop function if exists youth_feedback_settings();
drop function if exists youth_feedback_code();
drop function if exists youth_feedback_delete_comment(uuid);
drop function if exists youth_feedback_remove_session(date);
drop function if exists youth_feedback_save_session(date, text, text, text);
drop function if exists youth_feedback_results();
drop function if exists youth_feedback_submit(uuid, text, jsonb);
drop function if exists youth_feedback_form(uuid);
drop function if exists youth_feedback_night(uuid);
drop function if exists youth_feedback_can_view(text);

drop table if exists feedback_answers;
drop table if exists feedback_responses;
drop table if exists feedback_sessions;
drop table if exists feedback_questions;
drop table if exists feedback_types;
drop table if exists feedback_codes;

alter table app_settings drop constraint if exists app_settings_youth_feedback_roles_check;
alter table app_settings drop column if exists youth_feedback_roles, drop column if exists youth_feedback_enabled;

notify pgrst, 'reload schema';
