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
