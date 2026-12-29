-- Execute only against disposable PostgreSQL after the migration history and both custom SQL drafts.
begin;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
insert into auth.users(id) values ('10000000-0000-4000-8000-000000000001'),('10000000-0000-4000-8000-000000000002');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $test$
declare t uuid:='20000000-0000-4000-8000-000000000001'; e uuid:='30000000-0000-4000-8000-000000000001'; s uuid:='40000000-0000-4000-8000-000000000001'; ts timestamptz:=now()-interval '1 hour'; payload jsonb;
begin
 payload:=jsonb_build_array(jsonb_build_object('id',e,'exercise_name','Farmer''s Walk','group_kind','individual','sets',3,'distance_ft',15,'weight_lb',50));
 if public.custom_save_template(t,'Golf',payload,null,false)<>'ok' then raise exception 'create failed'; end if;
 if public.custom_save_template(t,'Golf updated',payload,1,true)<>'ok' then raise exception 'archive failed'; end if;
 if public.custom_start_session(s,t,1,ts)<>'ok' then raise exception 'historical start failed'; end if;
 if public.custom_start_session(s,t,1,ts)<>'ok' then raise exception 'start retry failed'; end if;
 if (select template_snapshot->>'name' from public.custom_workout_sessions where id=s)<>'Golf' then raise exception 'snapshot changed'; end if;
 if public.custom_save_set(s,e,1,null,50,null,15,null,7,true,false,false)<>'ok' then raise exception 'set failed'; end if;
 if public.custom_save_set(s,e,1,null,50,null,15,null,7,true,false,false)<>'ok' then raise exception 'set retry failed'; end if;
 if public.custom_save_set(s,e,1,null,55,null,15,null,7,true,false,false)<>'conflict' then raise exception 'stale edit accepted'; end if;
 if public.custom_finish_session(s,1,ts+interval '30 minutes',false)<>'ok' then raise exception 'finish failed'; end if;
 if public.custom_finish_session(s,1,ts+interval '30 minutes',false)<>'ok' then raise exception 'finish retry failed'; end if;
end $test$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $test$
begin
 if exists(select 1 from public.custom_workout_templates) or exists(select 1 from public.custom_workout_sessions) or exists(select 1 from public.custom_workout_set_logs) then raise exception 'cross-account read'; end if;
 if public.custom_start_session('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',1,now())<>'conflict' then raise exception 'cross-account start'; end if;
 if public.custom_finish_session('40000000-0000-4000-8000-000000000001',1,now(),false)<>'conflict' then raise exception 'cross-account finish'; end if;
end $test$;
reset role;
delete from auth.users where id='10000000-0000-4000-8000-000000000001';
do $test$
begin
 if exists(select 1 from public.custom_workout_templates) or exists(select 1 from public.custom_workout_template_versions) or exists(select 1 from public.custom_workout_sessions) or exists(select 1 from public.custom_workout_set_logs) then raise exception 'account deletion cascade failed'; end if;
end $test$;
rollback;

-- Only on the isolated catalog rehearsal branch; no deployment.
\ir test_catalog_rehearsal.sql
