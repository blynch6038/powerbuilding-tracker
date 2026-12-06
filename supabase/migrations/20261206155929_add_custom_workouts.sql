-- Draft: standalone custom workouts. Do not apply until integration tests pass.
-- Owner-scoped keys prevent cross-account relationships; snapshots preserve history.
create table public.custom_workout_templates (
 user_id uuid not null references public.members(user_id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 name text not null check (length(btrim(name)) between 1 and 100),
 archived_at timestamptz,
 version bigint not null default 1,
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create table public.custom_workout_exercises (
 user_id uuid not null,
 template_id uuid not null,
 id uuid not null default gen_random_uuid(),
 position integer not null check(position>=1),
 exercise_name text not null check(length(btrim(exercise_name)) between 1 and 150),
 group_id uuid,
 group_kind text not null check(group_kind in ('individual','superset','circuit')),
 sets integer not null check(sets between 1 and 30),
 reps integer check(reps between 1 and 1000),
 weight_lb numeric check(weight_lb between 0 and 3000),
 distance_ft numeric check(distance_ft>0),
 duration_seconds integer check(duration_seconds>0),
 version bigint not null default 1,
 updated_at timestamptz not null default now(),
 primary key(user_id,template_id,id),
 unique(user_id,template_id,position) deferrable initially deferred,
 foreign key(user_id,template_id) references public.custom_workout_templates(user_id,id) on delete cascade,
 check((group_kind='individual')=(group_id is null)),
 check(num_nonnulls(reps,distance_ft,duration_seconds)=1)
);
-- Immutable server-authored template versions for delayed offline starts.
create table public.custom_workout_template_versions (
 user_id uuid not null,
 template_id uuid not null,
 version bigint not null check(version>0),
 snapshot jsonb not null check(jsonb_typeof(snapshot)='object'),
 archived boolean not null,
 recorded_at timestamptz not null default now(),
 primary key(user_id,template_id,version),
 foreign key(user_id,template_id) references public.custom_workout_templates(user_id,id) on delete cascade
);
alter table public.custom_workout_template_versions enable row level security;
revoke all on public.custom_workout_template_versions from public,anon,authenticated;
-- No direct client access: only the membership-checked session RPC reads this history.
create table public.custom_workout_sessions (
 user_id uuid not null references public.members(user_id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 template_id uuid not null,
 template_snapshot jsonb not null check(jsonb_typeof(template_snapshot)='object'),
 started_at timestamptz not null default now(),
 completed_at timestamptz check(completed_at>=started_at),
 deleted_at timestamptz,
 version bigint not null default 1,
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
create table public.custom_workout_set_logs (
 user_id uuid not null,
 session_id uuid not null,
 exercise_id uuid not null,
 set_number integer not null check(set_number between 1 and 30),
 weight_lb numeric check(weight_lb between 0 and 3000),
 reps integer check(reps between 0 and 1000),
 distance_ft numeric check(distance_ft>=0),
 duration_seconds integer check(duration_seconds>=0),
 rpe numeric check(rpe between 1 and 10),
 done boolean not null default false,
 skipped boolean not null default false,
 deleted_at timestamptz,
 version bigint not null default 1,
 updated_at timestamptz not null default now(),
 primary key(user_id,session_id,exercise_id,set_number),
 foreign key(user_id,session_id) references public.custom_workout_sessions(user_id,id) on delete cascade,
 check(not(done and skipped)),
 check(num_nonnulls(reps,distance_ft,duration_seconds)<=1)
);
create function public.bump_custom_workout_version() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then new.version:=1; else new.version:=old.version+1; end if;
 new.updated_at:=now();
 return new;
end $$;
revoke all on function public.bump_custom_workout_version() from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['custom_workout_templates','custom_workout_exercises','custom_workout_sessions','custom_workout_set_logs'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public, anon, authenticated',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy own_read on public.%I for select to authenticated using (user_id=(select auth.uid()) and exists(select 1 from public.members where user_id=(select auth.uid())))',t);
 execute format('create trigger bump_version before insert or update on public.%I for each row execute function public.bump_custom_workout_version()',t);
 execute format('create index on public.%I(user_id,updated_at)',t);
 end loop;
end $$;
-- Deliberately read-only for authenticated clients until version-checked write RPCs,
-- snapshot validation, atomic template editing and session lifecycle are implemented.

-- Draft companion to custom_workouts_draft.sql; apply together only in a test database.
-- Private non-exposed schema holds privileged implementation; public wrappers use invoker.
create schema if not exists custom_workout_private;
revoke all on schema custom_workout_private from public,anon,authenticated;
grant usage on schema custom_workout_private to authenticated;

create function custom_workout_private.save_template(p_id uuid,p_name text,p_exercises jsonb,p_expected bigint,p_archive boolean default false)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid := auth.uid();
begin
 if u is null or not exists(select 1 from public.members where user_id=u) then raise exception 'Unauthorized'; end if;
 if p_id is null or p_archive is null or jsonb_typeof(p_exercises) is distinct from 'array' then raise exception 'Invalid template'; end if;
 if jsonb_array_length(p_exercises) not between 1 and 100 then raise exception 'Invalid exercise count'; end if;
 if p_expected is null then
  insert into public.custom_workout_templates(user_id,id,name,archived_at) values(u,p_id,p_name,case when p_archive then now() end) on conflict do nothing;
 else
  update public.custom_workout_templates set name=p_name,archived_at=case when p_archive then coalesce(archived_at,now()) end where user_id=u and id=p_id and version=p_expected;
 end if;
 if not found then return 'conflict'; end if;
 delete from public.custom_workout_exercises where user_id=u and template_id=p_id;
 insert into public.custom_workout_exercises(user_id,template_id,id,position,exercise_name,group_id,group_kind,sets,reps,weight_lb,distance_ft,duration_seconds)
 select u,p_id,(x->>'id')::uuid,n::integer,x->>'exercise_name',(x->>'group_id')::uuid,x->>'group_kind',(x->>'sets')::integer,(x->>'reps')::integer,(x->>'weight_lb')::numeric,(x->>'distance_ft')::numeric,(x->>'duration_seconds')::integer
 from jsonb_array_elements(p_exercises) with ordinality a(x,n);
 if exists(select 1 from public.custom_workout_exercises where user_id=u and template_id=p_id and group_id is not null group by group_id having count(distinct group_kind)>1 or count(distinct sets)>1 or max(position)-min(position)+1<>count(*) or (min(group_kind)='superset' and count(*)<>2) or (min(group_kind)='circuit' and count(*)<3)) then raise exception 'Invalid exercise group'; end if;
 -- Record the exact server-approved prescription in the same transaction.
 insert into public.custom_workout_template_versions(user_id,template_id,version,snapshot,archived)
 select u,t.id,t.version,jsonb_build_object('name',t.name,'version',t.version,'exercises',
 coalesce((select jsonb_agg(to_jsonb(e)-'user_id'-'template_id'-'updated_at'-'version' order by e.position) from public.custom_workout_exercises e where e.user_id=u and e.template_id=t.id),'[]'::jsonb)),t.archived_at is not null
 from public.custom_workout_templates t where t.user_id=u and t.id=p_id;
 return 'ok';
end $$;

create function custom_workout_private.start_session(p_id uuid,p_template_id uuid,p_expected_template bigint,p_started timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); snap jsonb;
begin
 if u is null or not exists(select 1 from public.members where user_id=u) then raise exception 'Unauthorized'; end if;
 if p_id is null or p_started is null or p_started>now()+interval '5 minutes' then raise exception 'Invalid start'; end if;
 -- A lost response must not block a retry of the identical session creation.
 if exists(select 1 from public.custom_workout_sessions where user_id=u and id=p_id and template_id=p_template_id and started_at=p_started and (template_snapshot->>'version')::bigint=p_expected_template and deleted_at is null) then return 'ok'; end if;
 -- Use the immutable owned version, even if the current template was edited or archived.
 select snapshot into snap from public.custom_workout_template_versions
 where user_id=u and template_id=p_template_id and version=p_expected_template and not archived;
 if not found then return 'conflict'; end if;
 if jsonb_array_length(snap->'exercises')=0 then raise exception 'Empty template'; end if;
 insert into public.custom_workout_sessions(user_id,id,template_id,template_snapshot,started_at) values(u,p_id,p_template_id,snap,p_started) on conflict do nothing;
 if not found then
  if exists(select 1 from public.custom_workout_sessions where user_id=u and id=p_id and template_id=p_template_id and started_at=p_started and (template_snapshot->>'version')::bigint=p_expected_template and deleted_at is null) then return 'ok'; end if;
  return 'conflict';
 end if;
 return 'ok';
end $$;

create function custom_workout_private.save_set(p_session uuid,p_exercise uuid,p_set integer,p_expected bigint,p_weight numeric,p_reps integer,p_distance numeric,p_duration integer,p_rpe numeric,p_done boolean,p_skipped boolean,p_deleted boolean)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s public.custom_workout_sessions%rowtype; e jsonb; old_set public.custom_workout_set_logs%rowtype;
begin
 if u is null or not exists(select 1 from public.members where user_id=u) then raise exception 'Unauthorized'; end if;
 select * into s from public.custom_workout_sessions where user_id=u and id=p_session and deleted_at is null for update;
 if not found then return 'conflict'; end if;
 select * into old_set from public.custom_workout_set_logs where user_id=u and session_id=p_session and exercise_id=p_exercise and set_number=p_set;
 if found and old_set.version=coalesce(p_expected,0)+1 and row(old_set.weight_lb,old_set.reps,old_set.distance_ft,old_set.duration_seconds,old_set.rpe,old_set.done,old_set.skipped,old_set.deleted_at is not null) is not distinct from row(p_weight,p_reps,p_distance,p_duration,p_rpe,p_done,p_skipped,p_deleted) then return 'ok'; end if;
 if s.completed_at is not null then return 'conflict'; end if;
 select x into e from jsonb_array_elements(s.template_snapshot->'exercises') x where x->>'id'=p_exercise::text;
 if not found or p_set is null or p_set not between 1 and (e->>'sets')::integer then raise exception 'Invalid slot'; end if;
 if p_done is null or p_skipped is null or p_deleted is null or (p_done and p_skipped) then raise exception 'Invalid state'; end if;
 if (p_reps is not null and e->>'reps' is null) or (p_distance is not null and e->>'distance_ft' is null) or (p_duration is not null and e->>'duration_seconds' is null) or (p_done and not p_deleted and num_nonnulls(p_reps,p_distance,p_duration)<>1) then raise exception 'Invalid measurement'; end if;
 if p_expected is null then
  if p_deleted then return 'conflict'; end if;
  insert into public.custom_workout_set_logs(user_id,session_id,exercise_id,set_number,weight_lb,reps,distance_ft,duration_seconds,rpe,done,skipped) values(u,p_session,p_exercise,p_set,p_weight,p_reps,p_distance,p_duration,p_rpe,p_done,p_skipped) on conflict do nothing;
 else
  update public.custom_workout_set_logs set weight_lb=p_weight,reps=p_reps,distance_ft=p_distance,duration_seconds=p_duration,rpe=p_rpe,done=p_done,skipped=p_skipped,deleted_at=case when p_deleted then now() else null end where user_id=u and session_id=p_session and exercise_id=p_exercise and set_number=p_set and version=p_expected;
 end if;
 if not found then return 'conflict'; end if;
 return 'ok';
end $$;

create function custom_workout_private.finish_session(p_id uuid,p_expected bigint,p_completed timestamptz,p_delete boolean)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or not exists(select 1 from public.members where user_id=u) then raise exception 'Unauthorized'; end if;
 if p_delete is null or (not p_delete and (p_completed is null or p_completed>now()+interval '5 minutes')) then raise exception 'Invalid state'; end if;
 if exists(select 1 from public.custom_workout_sessions where user_id=u and id=p_id and version=p_expected+1 and ((p_delete and deleted_at is not null) or (not p_delete and deleted_at is null and completed_at=p_completed))) then return 'ok'; end if;
 update public.custom_workout_sessions set completed_at=case when p_delete then completed_at else p_completed end,deleted_at=case when p_delete then now() else null end where user_id=u and id=p_id and version=p_expected and deleted_at is null and (p_delete or completed_at is null);
 if not found then return 'conflict'; end if;
 return 'ok';
end $$;

-- Only these narrowly scoped invoker wrappers are exposed by the Data API.
create function public.custom_save_template(p_id uuid,p_name text,p_exercises jsonb,p_expected bigint,p_archive boolean default false) returns text language sql security invoker set search_path='' as $$ select custom_workout_private.save_template(p_id,p_name,p_exercises,p_expected,p_archive) $$;
create function public.custom_start_session(p_id uuid,p_template_id uuid,p_expected_template bigint,p_started timestamptz) returns text language sql security invoker set search_path='' as $$ select custom_workout_private.start_session(p_id,p_template_id,p_expected_template,p_started) $$;
create function public.custom_save_set(p_session uuid,p_exercise uuid,p_set integer,p_expected bigint,p_weight numeric,p_reps integer,p_distance numeric,p_duration integer,p_rpe numeric,p_done boolean,p_skipped boolean,p_deleted boolean) returns text language sql security invoker set search_path='' as $$ select custom_workout_private.save_set(p_session,p_exercise,p_set,p_expected,p_weight,p_reps,p_distance,p_duration,p_rpe,p_done,p_skipped,p_deleted) $$;
create function public.custom_finish_session(p_id uuid,p_expected bigint,p_completed timestamptz,p_delete boolean) returns text language sql security invoker set search_path='' as $$ select custom_workout_private.finish_session(p_id,p_expected,p_completed,p_delete) $$;
revoke all on all functions in schema custom_workout_private from public,anon,authenticated;
grant execute on all functions in schema custom_workout_private to authenticated;
do $$
declare f regprocedure;
begin
 for f in select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('custom_save_template','custom_start_session','custom_save_set','custom_finish_session') loop
 execute format('revoke all on function %s from public,anon,authenticated',f);
 execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
-- Duplication: client generates new template/exercise/group UUIDs and calls custom_save_template with null expected version.
-- Identical session/set/finish retries acknowledge an already-applied write; different payloads conflict.
-- Template retry and multi-operation reconciliation still require explicit review.
-- Offline starts recover the original nonarchived server-approved version. Unknown or archived-at-source versions conflict.
