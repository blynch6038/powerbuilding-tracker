-- REVIEW ONLY. Generate a versioned Supabase migration with CLI after approval.
-- Run on disposable isolated clone first. No existing object is modified.
begin;
create table public.pb_catalog_releases (
 release_id text primary key, contract_version integer not null check(contract_version=1),
 source_sha256 text not null check(source_sha256 ~ '^[a-f0-9]{64}$'),
 snapshot_sha256 text not null check(snapshot_sha256 ~ '^[a-f0-9]{64}$'),
 counts jsonb not null, state text not null default 'staged' check(state in ('staged','published')),
 created_at timestamptz not null default now(), published_at timestamptz,
 check ((state='published') = (published_at is not null))
);
create table public.pb_catalog_exercises (
 release_id text not null references public.pb_catalog_releases,
 catalog_id text not null, name text not null, family text not null, category text not null,
 equipment text not null, primary_muscles jsonb not null check(jsonb_typeof(primary_muscles)='array'),
 secondary_muscles jsonb not null check(jsonb_typeof(secondary_muscles)='array'),
 tracking text not null check(tracking in ('load_reps','duration','reps','reps_or_duration','duration_or_distance','resistance_reps','load_distance','verify','assisted_reps')),
 load_basis text not null, distance_unit text check(distance_unit='yd'),
 status text not null check(status in ('ready','manual','held')), reason text not null,
 primary key(release_id,catalog_id)
);
create table public.pb_catalog_aliases (
 release_id text not null, normalized_alias text not null check(normalized_alias ~ '^[a-z0-9]+$'),
 catalog_id text not null, primary key(release_id,normalized_alias),
 foreign key(release_id,catalog_id) references public.pb_catalog_exercises
);
create table public.pb_catalog_legacy_map (
 release_id text not null, product text not null check(product in ('original','custom')),
 source_type text not null, external_key text not null, context text not null default '',
 catalog_id text not null, primary key(release_id,product,source_type,external_key,context),
 foreign key(release_id,catalog_id) references public.pb_catalog_exercises
);
create table public.pb_catalog_edges (
 release_id text not null, from_id text not null, to_id text not null,
 decision text not null check(decision in ('suggested','conditional')),
 reason text not null, requires_prescription boolean not null check(requires_prescription),
 primary key(release_id,from_id,to_id), check(from_id<>to_id),
 foreign key(release_id,from_id) references public.pb_catalog_exercises,
 foreign key(release_id,to_id) references public.pb_catalog_exercises
);
create table public.pb_catalog_channels (
 product text not null check(product in ('original','custom')),
 platform text not null check(platform in ('web','ios')),
 enabled boolean not null default false, active_release text references public.pb_catalog_releases,
 prior_release text references public.pb_catalog_releases,
 min_contract integer not null default 1, primary key(product,platform),
 check(not enabled or active_release is not null)
);
create schema pb_catalog_private;
revoke all on schema pb_catalog_private from public,anon,authenticated,service_role;
create table pb_catalog_private.validation (
 release_id text primary key references public.pb_catalog_releases,
 manifest jsonb not null, validated_at timestamptz not null default now()
);
revoke all on all tables in schema pb_catalog_private from public,anon,authenticated,service_role;
-- Prevent any update/deletion of published release or child rows, including inserts after publish.
create function pb_catalog_private.guard_release() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.state='published' then raise exception 'Published release is immutable'; end if;
 if tg_op='UPDATE' then
  if new.release_id<>old.release_id or new.source_sha256<>old.source_sha256 or new.snapshot_sha256<>old.snapshot_sha256 or new.counts<>old.counts or new.contract_version<>old.contract_version then
   raise exception 'Release identity is immutable';
  end if;
  if new.state='published' then
   if not exists(select 1 from pb_catalog_private.validation v where v.release_id=new.release_id and v.manifest->>'snapshot_sha256'=new.snapshot_sha256 and v.manifest->>'source_sha256'=new.source_sha256 and v.manifest->'counts'=new.counts) then
    raise exception 'Missing validated manifest';
   end if;
   if (select count(*) from public.pb_catalog_exercises where release_id=new.release_id)<> (new.counts->>'exercises')::int
    or (select count(*) from public.pb_catalog_aliases where release_id=new.release_id)<> (new.counts->>'aliases')::int
    or (select count(*) from public.pb_catalog_legacy_map where release_id=new.release_id)<> (new.counts->>'legacy_map')::int
    or (select count(*) from public.pb_catalog_edges where release_id=new.release_id)<> (new.counts->>'edges')::int then
    raise exception 'Release count mismatch';
   end if;
   if exists(select 1 from public.pb_catalog_edges e join public.pb_catalog_exercises f on (f.release_id,f.catalog_id)=(e.release_id,e.from_id) join public.pb_catalog_exercises t on (t.release_id,t.catalog_id)=(e.release_id,e.to_id) where e.release_id=new.release_id and (f.status='held' or t.status='held' or (e.decision='suggested' and t.status<>'ready'))) then
    raise exception 'Invalid edge disposition';
   end if;
  end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger pb_catalog_immutable_release before update or delete on public.pb_catalog_releases
 for each row execute function pb_catalog_private.guard_release();
create function pb_catalog_private.guard_content() returns trigger
language plpgsql set search_path='' as $$
declare rid text;
begin
 if tg_op='INSERT' then rid:=new.release_id; else rid:=old.release_id; end if;
 if tg_op='UPDATE' and new.release_id<>old.release_id then raise exception 'Cannot move release content'; end if;
 perform 1 from public.pb_catalog_releases where release_id=rid for share;
 if exists(select 1 from public.pb_catalog_releases where release_id=rid and state='published') then
  raise exception 'Published content is immutable';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
-- All catalog writes are admin-only. Authenticated users may read published catalog 
-- only when their existing membership is visible through existing membership RLS.
do $$
declare t text; member_pred text := '(exists (select 1 from public.members where user_id=(select auth.uid())) or exists (select 1 from public.power_custom_memberships where user_id=(select auth.uid())))';
begin
 foreach t in array array['pb_catalog_releases','pb_catalog_exercises','pb_catalog_aliases','pb_catalog_legacy_map','pb_catalog_edges','pb_catalog_channels'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
  execute format('grant select on public.%I to authenticated',t);
  if t='pb_catalog_releases' then
   execute format('create policy catalog_member_read on public.%I for select to authenticated using (%s and state=''published'')',t,member_pred);
  elsif t='pb_catalog_channels' then
   execute format('create policy catalog_member_read on public.%I for select to authenticated using (%s)',t,member_pred);
  else
   execute format('create policy catalog_member_read on public.%I for select to authenticated using (%s and exists (select 1 from public.pb_catalog_releases r where r.release_id=%I.release_id and r.state=''published''))',t,member_pred,t);
   execute format('create trigger pb_catalog_immutable_content before insert or update or delete on public.%I for each row execute function pb_catalog_private.guard_content()',t);
  end if;
 end loop;
end $$;
create function pb_catalog_private.guard_channel() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.active_release is not null and not exists(select 1 from public.pb_catalog_releases where release_id=new.active_release and state='published' and contract_version>=new.min_contract) then
  raise exception 'Channel requires published compatible release';
 end if;
 if new.prior_release is not null and not exists(select 1 from public.pb_catalog_releases where release_id=new.prior_release and state='published') then
  raise exception 'Previous release must be published';
 end if;
 return new;
end $$;
create trigger pb_catalog_channel_guard before insert or update on public.pb_catalog_channels for each row execute function pb_catalog_private.guard_channel();
revoke all on all functions in schema pb_catalog_private from public,anon,authenticated,service_role;
insert into public.pb_catalog_channels(product,platform) values ('original','web'),('original','ios'),('custom','web'),('custom','ios');
create index pb_catalog_edges_target on public.pb_catalog_edges(release_id,to_id);
create index pb_catalog_aliases_target on public.pb_catalog_aliases(release_id,catalog_id);
create index pb_catalog_legacy_target on public.pb_catalog_legacy_map(release_id,catalog_id);
commit;
