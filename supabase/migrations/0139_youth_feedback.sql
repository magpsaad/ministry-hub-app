-- 0139_youth_feedback.sql -- YOUTH FEEDBACK (owner-approved design,
-- 28 Dec 2026; FEEDBACK_PLAN.md)
--
-- Youths rate a session anonymously from one permanent QR code per
-- ministry. Off unless a ministry switches it on. Per ministry: who sees
-- results (any of Admins / General Coordinators / Coordinators / Servants),
-- the question types and the questions (faces 1-5, multiple choice,
-- written).
--
-- * Nobody reads or writes the feedback tables directly: no grants, no
--   policies. Everything goes through the functions below, which check the
--   role, so "who sees results" is enforced here and not only on screen.
-- * Anonymous: an answer carries no name, youth record, account or time --
--   only a one-night marker hash, so a second try replaces the first.
-- * The poll page's two functions also require the app server's private key
--   (checkin_require_server, 0080), like check-in.
-- * Results (scores, shares, written answers) only for nights with 5 or
--   more answers.
--
-- Run once per environment, QA first, BEFORE the code:
--     begin; set local search_path to qa; \i 0139_youth_feedback.sql; commit;
-- Undo with 0139_down_youth_feedback.sql. Writes no audit entries.

do $$
begin
  if current_schema() not in ('qa', 'prod') then
    raise exception 'Run with search_path set to qa or prod (got %)', current_schema();
  end if;
end
$$;

alter table app_settings
  add column if not exists youth_feedback_enabled boolean not null default false,
  add column if not exists youth_feedback_roles text[] not null default '{admin,general_coordinator}';
alter table app_settings drop constraint if exists app_settings_youth_feedback_roles_check;
alter table app_settings add constraint app_settings_youth_feedback_roles_check
  check (cardinality(youth_feedback_roles) > 0
         and youth_feedback_roles <@ array['admin', 'general_coordinator', 'sub_coordinator', 'servant']);

create table if not exists feedback_codes (
  ministry_id text primary key references ministries(id),
  token uuid not null unique default gen_random_uuid()
);

create table if not exists feedback_types (
  id uuid primary key default gen_random_uuid(),
  ministry_id text not null references ministries(id),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  position integer not null default 0
);
create unique index if not exists feedback_types_name_uq on feedback_types (ministry_id, lower(btrim(name)));

create table if not exists feedback_questions (
  id uuid primary key default gen_random_uuid(),
  ministry_id text not null references ministries(id),
  type_id uuid not null references feedback_types(id),
  wording text not null check (char_length(btrim(wording)) between 1 and 200),
  kind text not null check (kind in ('faces', 'choice', 'text')),
  required boolean not null default true,
  -- multiple choice: [{"id": "...", "label": "...", "removed": false}]
  choices jsonb not null default '[]',
  position integer not null default 0,
  removed_at timestamptz
);
create index if not exists feedback_questions_ministry_idx on feedback_questions (ministry_id, position);

create table if not exists feedback_sessions (
  ministry_id text not null references ministries(id),
  session_date date not null,
  speaker text check (char_length(speaker) <= 80),
  topic text check (char_length(topic) <= 150),
  format text check (char_length(format) <= 60),
  primary key (ministry_id, session_date)
);

-- Keyed by date, not by session: answers are collected whether or not the
-- details have been entered yet.
create table if not exists feedback_responses (
  id uuid primary key default gen_random_uuid(),
  ministry_id text not null references ministries(id),
  session_date date not null,
  device_hash text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  unique (ministry_id, session_date, device_hash)
);

create table if not exists feedback_answers (
  id uuid primary key default gen_random_uuid(),
  response_id uuid not null references feedback_responses(id) on delete cascade,
  question_id uuid not null references feedback_questions(id),
  rating smallint check (rating between 1 and 5),
  choice_id text,
  comment text check (char_length(comment) <= 300),
  unique (response_id, question_id)
);

do $$
declare t text;
begin
  foreach t in array array['feedback_codes', 'feedback_types', 'feedback_questions', 'feedback_sessions',
                           'feedback_responses', 'feedback_answers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant all on %I to service_role', t);
  end loop;
end
$$;

-- ---------------------------------------------------------------- who may
create or replace function youth_feedback_can_view(p_m text)
returns boolean language sql stable security definer as $$
  select coalesce((
    select s.youth_feedback_enabled and ministry_is_active(p_m) and (
      ('admin' = any(s.youth_feedback_roles) and is_admin_in(p_m))
      or exists (
        select 1 from user_roles ur
        where ur.ministry_id = p_m and ur.user_id = auth.uid() and ur.role::text = any(s.youth_feedback_roles)
          and case when ur.role::text in ('admin', 'general_coordinator') then aal2_ok(auth.uid()) else factor_ok(auth.uid()) end
          and not exists (select 1 from profiles p where p.ministry_id = p_m and p.id = ur.user_id and p.deactivated_at is not null)))
    from app_settings s where s.ministry_id = p_m), false)
$$;

-- ---------------------------------------------------------------- the poll page
-- The night's state for a code on this ministry's address.
create or replace function youth_feedback_night(p_token uuid,
  out r_ministry_id text, out r_state text, out r_date date)
language plpgsql stable security definer as $$
declare s app_settings; v_now timestamp;
begin
  select c.ministry_id into r_ministry_id from feedback_codes c
   where c.token = p_token and c.ministry_id = current_ministry_id() and ministry_is_active(c.ministry_id);
  if r_ministry_id is null then r_state := 'invalid'; return; end if;
  select * into s from app_settings where ministry_id = r_ministry_id;
  if not s.youth_feedback_enabled then r_state := 'off'; return; end if;
  v_now := now() at time zone coalesce(s.timezone, 'America/Toronto');
  r_date := v_now::date;
  -- The service day, or a date a session was added for; from check-in's
  -- start time until midnight.
  if (extract(isodow from v_now)::int = s.service_weekday
      or exists (select 1 from feedback_sessions f where f.ministry_id = r_ministry_id and f.session_date = r_date))
     and (s.checkin_opens_at is null or v_now::time >= s.checkin_opens_at) then
    r_state := 'open';
  else
    r_state := 'closed';
  end if;
end
$$;

create or replace function youth_feedback_form(p_token uuid)
returns jsonb language plpgsql stable security definer as $$
declare n record;
begin
  perform checkin_require_server();
  select * into n from youth_feedback_night(p_token);
  if n.r_state <> 'open' then return jsonb_build_object('state', n.r_state); end if;
  return jsonb_build_object(
    'state', 'open',
    'date', n.r_date,
    'session', (select jsonb_build_object('speaker', f.speaker, 'topic', f.topic, 'format', f.format)
                from feedback_sessions f where f.ministry_id = n.r_ministry_id and f.session_date = n.r_date),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', q.id, 'wording', q.wording, 'kind', q.kind, 'required', q.required,
                    'choices', (select coalesce(jsonb_agg(jsonb_build_object('id', c ->> 'id', 'label', c ->> 'label') order by o), '[]')
                                from jsonb_array_elements(q.choices) with ordinality x(c, o)
                                where not coalesce((c ->> 'removed')::boolean, false))) order by q.position), '[]')
                  from feedback_questions q where q.ministry_id = n.r_ministry_id and q.removed_at is null));
end
$$;

create or replace function youth_feedback_submit(p_token uuid, p_device text, p_answers jsonb)
returns void language plpgsql volatile security definer as $$
declare
  n record;
  q feedback_questions;
  a jsonb;
  v_response uuid;
  v_rating int;
  v_choice text;
  v_text text;
  v_given int := 0;
begin
  perform checkin_require_server();
  select * into n from youth_feedback_night(p_token);
  if n.r_state <> 'open' then raise exception 'Feedback is closed for tonight.' using errcode = 'P0001'; end if;
  if p_device !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Please reload the page and try again.';
  end if;

  perform pg_advisory_xact_lock(hashtext('youth_feedback:' || n.r_ministry_id));
  -- A second try on the same night replaces the first.
  delete from feedback_responses where ministry_id = n.r_ministry_id and session_date = n.r_date and device_hash = p_device;
  if (select count(*) from feedback_responses where ministry_id = n.r_ministry_id and session_date = n.r_date) >= 600 then
    raise exception 'No more answers can be taken tonight.';
  end if;
  insert into feedback_responses (ministry_id, session_date, device_hash)
  values (n.r_ministry_id, n.r_date, p_device) returning id into v_response;

  -- Answers are {"<question id>": 1-5 | "<choice id>" | "written text"}.
  for q in select * from feedback_questions where ministry_id = n.r_ministry_id and removed_at is null order by position loop
    a := p_answers -> q.id::text;
    v_rating := null; v_choice := null; v_text := null;
    if q.kind = 'faces' and jsonb_typeof(a) = 'number' then
      v_rating := (a #>> '{}')::numeric::int;
      if v_rating not between 1 and 5 then raise exception 'Please pick one of the faces.'; end if;
    elsif q.kind = 'choice' and jsonb_typeof(a) = 'string' then
      select c ->> 'id' into v_choice from jsonb_array_elements(q.choices) c
       where c ->> 'id' = a #>> '{}' and not coalesce((c ->> 'removed')::boolean, false);
    elsif q.kind = 'text' and jsonb_typeof(a) = 'string' then
      v_text := nullif(btrim(left(a #>> '{}', 300)), '');
    end if;
    if v_rating is null and v_choice is null and v_text is null then
      if q.required then raise exception 'Please answer: %', q.wording; end if;
    else
      insert into feedback_answers (response_id, question_id, rating, choice_id, comment)
      values (v_response, q.id, v_rating, v_choice, v_text);
      v_given := v_given + 1;
    end if;
  end loop;
  if v_given = 0 then raise exception 'Please answer at least one question.'; end if;
end
$$;

-- ---------------------------------------------------------------- results
-- Everything the Youth Feedback page shows, in one call. Totals across
-- nights are worked out on the person's device from these.
create or replace function youth_feedback_results()
returns jsonb language plpgsql stable security definer as $$
declare
  v_m text := current_ministry_id();
  v_view boolean := youth_feedback_can_view(current_ministry_id());
  v_manage boolean := coalesce(is_admin_or_gc_in(current_ministry_id()), false);
  s app_settings;
begin
  select * into s from app_settings where ministry_id = v_m;
  if not coalesce(s.youth_feedback_enabled, false) or not (v_view or v_manage) then
    raise exception 'You don''t have access to the feedback results.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'canView', v_view,
    'canManage', v_manage,
    'today', (now() at time zone coalesce(s.timezone, 'America/Toronto'))::date,
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.position, t.name), '[]')
              from feedback_types t where t.ministry_id = v_m),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'typeId', q.type_id, 'wording', q.wording,
                    'kind', q.kind, 'choices', q.choices) order by (q.removed_at is not null), q.position), '[]')
                  from feedback_questions q where q.ministry_id = v_m and v_view),
    'nights', (
      with counts as (
        select r.session_date d, count(*)::int n from feedback_responses r
        where r.ministry_id = v_m and v_view group by r.session_date
      ), dates as (
        select d from counts union select session_date from feedback_sessions where ministry_id = v_m
      ), shown as (
        select a.*, r.session_date d from feedback_answers a
        join feedback_responses r on r.id = a.response_id
        join counts c on c.d = r.session_date and c.n >= 5
        where r.ministry_id = v_m
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'date', x.d, 'speaker', f.speaker, 'topic', f.topic, 'format', f.format,
        'count', case when v_view then coalesce(c.n, 0) end,
        'faces', (select coalesce(jsonb_agg(jsonb_build_object('q', g.question_id, 'n', g.n, 'sum', g.total)), '[]')
                  from (select question_id, count(*)::int n, sum(rating)::int total from shown
                        where shown.d = x.d and rating is not null group by question_id) g),
        'choices', (select coalesce(jsonb_agg(jsonb_build_object('q', g.question_id, 'c', g.choice_id, 'n', g.n)), '[]')
                    from (select question_id, choice_id, count(*)::int n from shown
                          where shown.d = x.d and choice_id is not null group by question_id, choice_id) g),
        -- Ordered by random ids, so the order says nothing about who sent what.
        'comments', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'q', question_id, 'text', comment) order by id), '[]')
                     from shown where shown.d = x.d and comment is not null)
      ) order by x.d desc), '[]')
      from dates x
      left join counts c on c.d = x.d
      left join feedback_sessions f on f.ministry_id = v_m and f.session_date = x.d));
end
$$;

create or replace function youth_feedback_save_session(p_date date, p_speaker text, p_topic text, p_format text)
returns void language plpgsql volatile security definer as $$
declare v_m text := current_ministry_id();
begin
  if not coalesce(is_admin_or_gc_in(v_m), false) then
    raise exception 'Only General Coordinators and Admins can enter session details.' using errcode = '42501';
  end if;
  if p_date is null then raise exception 'Choose the date.'; end if;
  insert into feedback_sessions (ministry_id, session_date, speaker, topic, format)
  values (v_m, p_date, nullif(btrim(p_speaker), ''), nullif(btrim(p_topic), ''), nullif(btrim(p_format), ''))
  on conflict (ministry_id, session_date) do update
    set speaker = excluded.speaker, topic = excluded.topic, format = excluded.format;
end
$$;

-- Only a session nobody has answered (a date entered by mistake).
create or replace function youth_feedback_remove_session(p_date date)
returns void language plpgsql volatile security definer as $$
declare v_m text := current_ministry_id();
begin
  if not coalesce(is_admin_or_gc_in(v_m), false) then
    raise exception 'Only General Coordinators and Admins can remove a session.' using errcode = '42501';
  end if;
  if exists (select 1 from feedback_responses where ministry_id = v_m and session_date = p_date) then
    raise exception 'This session already has answers, so it can''t be removed.';
  end if;
  delete from feedback_sessions where ministry_id = v_m and session_date = p_date;
end
$$;

create or replace function youth_feedback_delete_comment(p_id uuid)
returns void language plpgsql volatile security definer as $$
declare v_m text := current_ministry_id();
begin
  if not (coalesce(is_admin_or_gc_in(v_m), false) and youth_feedback_can_view(v_m)) then
    raise exception 'You can''t delete written answers.' using errcode = '42501';
  end if;
  update feedback_answers a set comment = null
   from feedback_responses r
   where a.id = p_id and r.id = a.response_id and r.ministry_id = v_m;
end
$$;

-- ---------------------------------------------------------------- settings
create or replace function youth_feedback_code()
returns uuid language sql stable security definer as $$
  select c.token from feedback_codes c join app_settings s on s.ministry_id = c.ministry_id
  where c.ministry_id = current_ministry_id() and s.youth_feedback_enabled and is_app_user_in(c.ministry_id)
$$;

-- The starting types and questions, the first time a ministry opens the
-- settings.
create or replace function youth_feedback_settings()
returns jsonb language plpgsql volatile security definer as $$
declare v_m text := current_ministry_id(); s app_settings; v_speaker uuid; v_topic uuid; v_format uuid; v_general uuid;
begin
  if not coalesce(is_admin_in(v_m), false) then
    raise exception 'Only Admins can change the feedback settings.' using errcode = '42501';
  end if;
  insert into feedback_codes (ministry_id) values (v_m) on conflict (ministry_id) do nothing;
  if not exists (select 1 from feedback_types where ministry_id = v_m) then
    insert into feedback_types (ministry_id, name, position) values (v_m, 'Speaker', 1) returning id into v_speaker;
    insert into feedback_types (ministry_id, name, position) values (v_m, 'Topic', 2) returning id into v_topic;
    insert into feedback_types (ministry_id, name, position) values (v_m, 'Format', 3) returning id into v_format;
    insert into feedback_types (ministry_id, name, position) values (v_m, 'General', 4) returning id into v_general;
    insert into feedback_questions (ministry_id, type_id, wording, kind, required, position) values
      (v_m, v_speaker, 'How was the speaker?', 'faces', true, 1),
      (v_m, v_topic, 'How useful was the topic?', 'faces', true, 2),
      (v_m, v_format, 'How did you like the format?', 'faces', true, 3),
      (v_m, v_general, 'One thing to keep or change?', 'text', false, 4);
  end if;
  select * into s from app_settings where ministry_id = v_m;
  return jsonb_build_object(
    'enabled', s.youth_feedback_enabled,
    'roles', to_jsonb(s.youth_feedback_roles),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.position, t.name), '[]')
              from feedback_types t where t.ministry_id = v_m),
    'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'typeId', q.type_id, 'wording', q.wording,
                    'kind', q.kind, 'required', q.required,
                    'choices', (select coalesce(jsonb_agg(c order by o), '[]') from jsonb_array_elements(q.choices) with ordinality x(c, o)
                                where not coalesce((c ->> 'removed')::boolean, false))) order by q.position), '[]')
                  from feedback_questions q where q.ministry_id = v_m and q.removed_at is null));
end
$$;

-- The whole settings page saved at once. Ids are made by the page for new
-- types, questions and choices. A question or choice left out is removed
-- from the poll; its past answers are kept.
create or replace function youth_feedback_save_settings(p jsonb)
returns void language plpgsql volatile security definer as $$
declare
  v_m text := current_ministry_id();
  v_roles text[];
  t jsonb; q jsonb; c jsonb;
  v_pos int := 0;
  v_id uuid; v_type uuid; v_kind text; v_old feedback_questions; v_choices jsonb; v_kept text[];
begin
  if not coalesce(is_admin_in(v_m), false) then
    raise exception 'Only Admins can change the feedback settings.' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct r), '{}') into v_roles from jsonb_array_elements_text(p -> 'roles') r;
  if cardinality(v_roles) = 0 then raise exception 'Tick at least one role that sees results.'; end if;

  for t in select * from jsonb_array_elements(p -> 'types') loop
    v_pos := v_pos + 1;
    v_id := (t ->> 'id')::uuid;
    if exists (select 1 from feedback_types where id = v_id and ministry_id <> v_m) then raise exception 'Type not found'; end if;
    insert into feedback_types (id, ministry_id, name, position) values (v_id, v_m, btrim(t ->> 'name'), v_pos)
    on conflict (id) do update set name = excluded.name, position = excluded.position;
  end loop;

  v_pos := 0;
  v_kept := '{}';
  for q in select * from jsonb_array_elements(p -> 'questions') loop
    v_pos := v_pos + 1;
    v_id := (q ->> 'id')::uuid;
    v_type := (q ->> 'typeId')::uuid;
    v_kind := q ->> 'kind';
    v_kept := v_kept || v_id::text;
    if not exists (select 1 from feedback_types where id = v_type and ministry_id = v_m) then raise exception 'Choose a type for every question.'; end if;
    if nullif(btrim(q ->> 'wording'), '') is null then raise exception 'Every question needs its wording.'; end if;
    select * into v_old from feedback_questions where id = v_id;
    if v_old.id is not null and (v_old.ministry_id <> v_m or v_old.kind <> v_kind) then raise exception 'Question not found'; end if;

    v_choices := '[]';
    if v_kind = 'choice' then
      for c in select * from jsonb_array_elements(coalesce(q -> 'choices', '[]')) loop
        if nullif(btrim(c ->> 'label'), '') is null then continue; end if;
        v_choices := v_choices || jsonb_build_object('id', (c ->> 'id')::uuid, 'label', left(btrim(c ->> 'label'), 80), 'removed', false);
      end loop;
      if jsonb_array_length(v_choices) not between 2 and 6 then
        raise exception 'A multiple-choice question needs 2 to 6 choices: %', q ->> 'wording';
      end if;
      -- Choices dropped now are kept, marked removed, for past results.
      v_choices := v_choices || coalesce((
        select jsonb_agg(o || '{"removed": true}') from jsonb_array_elements(coalesce(v_old.choices, '[]')) o
        where not exists (select 1 from jsonb_array_elements(v_choices) n where n ->> 'id' = o ->> 'id')), '[]');
    end if;

    insert into feedback_questions (id, ministry_id, type_id, wording, kind, required, choices, position)
    values (v_id, v_m, v_type, btrim(q ->> 'wording'), v_kind, coalesce((q ->> 'required')::boolean, false), v_choices, v_pos)
    on conflict (id) do update set type_id = excluded.type_id, wording = excluded.wording, required = excluded.required,
      choices = excluded.choices, position = excluded.position, removed_at = null;
  end loop;
  if v_pos = 0 then raise exception 'Keep at least one question.'; end if;

  update feedback_questions set removed_at = now()
   where ministry_id = v_m and removed_at is null and not (id::text = any(v_kept));
  -- Types the page dropped go only if no question, past or present, uses them.
  delete from feedback_types x where x.ministry_id = v_m
     and not exists (select 1 from jsonb_array_elements(p -> 'types') e where (e ->> 'id')::uuid = x.id)
     and not exists (select 1 from feedback_questions y where y.type_id = x.id);

  update app_settings set youth_feedback_enabled = coalesce((p ->> 'enabled')::boolean, false), youth_feedback_roles = v_roles
   where ministry_id = v_m;
end
$$;

-- ---------------------------------------------------------------- grants
do $$
declare
  s text := current_schema();
  f text;
begin
  foreach f in array array[
    'youth_feedback_can_view(text)', 'youth_feedback_night(uuid)', 'youth_feedback_form(uuid)',
    'youth_feedback_submit(uuid, text, jsonb)', 'youth_feedback_results()',
    'youth_feedback_save_session(date, text, text, text)', 'youth_feedback_remove_session(date)',
    'youth_feedback_delete_comment(uuid)', 'youth_feedback_code()', 'youth_feedback_settings()',
    'youth_feedback_save_settings(jsonb)'] loop
    execute format('alter function %I.%s set search_path to %I, public, pg_temp', s, f, s);
    execute format('revoke all on function %I.%s from public, anon, authenticated', s, f);
    execute format('grant execute on function %I.%s to service_role', s, f);
  end loop;
  -- The poll page calls these signed out (with the app server's key).
  foreach f in array array['youth_feedback_form(uuid)', 'youth_feedback_submit(uuid, text, jsonb)'] loop
    execute format('grant execute on function %I.%s to anon, authenticated', s, f);
  end loop;
  foreach f in array array['youth_feedback_results()', 'youth_feedback_save_session(date, text, text, text)',
                           'youth_feedback_remove_session(date)', 'youth_feedback_delete_comment(uuid)',
                           'youth_feedback_code()', 'youth_feedback_settings()', 'youth_feedback_save_settings(jsonb)'] loop
    execute format('grant execute on function %I.%s to authenticated', s, f);
  end loop;
end
$$;

notify pgrst, 'reload schema';
