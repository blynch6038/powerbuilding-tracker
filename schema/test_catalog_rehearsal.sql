-- DISPOSABLE CI DATABASE ONLY. Synthetic identities and exercises; no production credentials.
\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database() <> 'powerbuilding_test' THEN RAISE EXCEPTION 'Disposable CI only'; END IF; END $$;
do $$ begin if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin; end if; end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
-- The original repository's migration history may lack the current Custom app schema.
-- In that case recreate only the Custom membership interface in the disposable database.
do $$ begin
 if to_regclass('public.power_custom_memberships') is null then
  create table public.power_custom_memberships(user_id uuid primary key references auth.users(id),email text,role text,created_at timestamptz default now());
  alter table public.power_custom_memberships enable row level security;
  grant select on public.power_custom_memberships to authenticated;
  create policy rehearsal_custom_membership on public.power_custom_memberships for select to authenticated using(user_id=(select auth.uid()));
 end if;
end $$;
\ir catalog_schema_review.sql
begin;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000011'),('10000000-0000-4000-8000-000000000012'),('10000000-0000-4000-8000-000000000013');
-- Account 11 original only, 12 Custom only, 13 neither; explicitly clear any auto membership from fixture auth triggers.
delete from public.members where user_id in ('10000000-0000-4000-8000-000000000012','10000000-0000-4000-8000-000000000013');
insert into public.members(user_id) values ('10000000-0000-4000-8000-000000000011') on conflict do nothing;
delete from public.power_custom_memberships where user_id in ('10000000-0000-4000-8000-000000000011','10000000-0000-4000-8000-000000000013');
insert into public.power_custom_memberships(user_id,email,role) values ('10000000-0000-4000-8000-000000000012','fixture@example.invalid','member') on conflict do nothing;
insert into public.pb_catalog_releases(release_id,contract_version,source_sha256,snapshot_sha256,counts) values ('fixture',1,repeat('a',64),repeat('b',64),'{"exercises":1021,"aliases":1133,"legacy_map":94,"edges":1134}');
insert into public.pb_catalog_exercises(release_id,catalog_id,name,family,category,equipment,primary_muscles,secondary_muscles,tracking,load_basis,status,reason)
 select 'fixture','item-'||i,'Synthetic exercise '||i,'fixture','strength','fixture','[]','[]','load_reps','fixture',case when i<=377 then 'ready' when i<=1007 then 'manual' else 'held' end,'fixture' from generate_series(1,1021) i;
insert into public.pb_catalog_aliases select 'fixture','alias'||i,'item-'||(1+(i-1)%1021) from generate_series(1,1133) i;
insert into public.pb_catalog_legacy_map select 'fixture','original','fixture','key-'||i,'','item-'||i from generate_series(1,94) i;
insert into public.pb_catalog_edges select 'fixture','item-1','item-'||i,case when i<=11 then 'suggested' else 'conditional' end,'fixture',true from generate_series(2,1007) i;
insert into public.pb_catalog_edges select 'fixture','item-2','item-'||i,'conditional','fixture',true from generate_series(3,130) i;
-- All members see disabled channels, never staged content.
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',true);
do $$ begin
 if (select count(*) from public.pb_catalog_channels)<>4 or exists(select 1 from public.pb_catalog_channels where enabled) or exists(select 1 from public.pb_catalog_exercises) or exists(select 1 from public.pb_catalog_releases) then raise exception 'Staging visibility'; end if;
 if has_table_privilege(current_user,'public.pb_catalog_exercises','INSERT,UPDATE,DELETE') or has_schema_privilege(current_user,'pb_catalog_private','USAGE') then raise exception 'Write/private privileges'; end if;
end $$;
reset role;
do $$ begin
 begin update public.pb_catalog_channels set enabled=true,active_release='fixture' where product='original'; raise exception 'Staged activation accepted'; exception when raise_exception then if sqlerrm='Staged activation accepted' then raise; end if; end;
 begin update public.pb_catalog_releases set state='published',published_at=now() where release_id='fixture'; raise exception 'Unvalidated publish accepted'; exception when raise_exception then if sqlerrm='Unvalidated publish accepted' then raise; end if; end;
end $$;
insert into pb_catalog_private.validation values('fixture',jsonb_build_object('snapshot_sha256',repeat('b',64),'source_sha256',repeat('a',64),'counts','{"exercises":1021,"aliases":1133,"legacy_map":94,"edges":1134}'::jsonb),now());
update public.pb_catalog_releases set state='published',published_at=now() where release_id='fixture';
do $$ begin
 begin update public.pb_catalog_exercises set name='wrong' where release_id='fixture' and catalog_id='item-1'; raise exception 'Published change accepted'; exception when raise_exception then if sqlerrm='Published change accepted' then raise; end if; end;
 begin delete from public.pb_catalog_edges where release_id='fixture' and from_id='item-1'; raise exception 'Published delete accepted'; exception when raise_exception then if sqlerrm='Published delete accepted' then raise; end if; end;
end $$;
update public.pb_catalog_channels set enabled=true,active_release='fixture' where product='custom' and platform='web';
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000011',true);
do $$ begin
 if (select count(*) from public.pb_catalog_exercises)<>1021 or (select count(*) from public.pb_catalog_aliases)<>1133 or (select count(*) from public.pb_catalog_edges)<>1134 or (select count(*) from public.pb_catalog_legacy_map)<>94 then raise exception 'Original member read failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000012',true);
do $$ begin
 if (select count(*) from public.pb_catalog_exercises)<>1021 then raise exception 'Custom member read failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000013',true);
do $$ begin
 if exists(select 1 from public.pb_catalog_exercises) or exists(select 1 from public.pb_catalog_channels) then raise exception 'Nonmember leak'; end if;
end $$;
reset role;
set local role anon;
do $$ begin
 if has_table_privilege(current_user,'public.pb_catalog_exercises','SELECT') then raise exception 'Anonymous grant'; end if;
end $$;
reset role;
update public.pb_catalog_channels set enabled=false where product='custom' and platform='web';
do $$ begin
 if exists(select 1 from public.pb_catalog_channels where enabled) then raise exception 'Rollback switch failed'; end if;
 if (select count(*) from public.pb_catalog_exercises)<>1021 then raise exception 'Rollback removed records'; end if;
end $$;
rollback;
\echo PASS synthetic catalog RLS, 1021 exercises, 1134 edges, publish guards, immutability, channel rollback.
