import {createClient} from '@supabase/supabase-js';
import Dexie,{type Table} from 'dexie';
import type {CachedWorkout} from './pb2Model';
import type {DayName,WorkoutLog,ExerciseSubstitution,ExerciseNote} from './types';
const backendURL='https://qfrkiymocabzwwdmomnq.supabase.co', publishableKey='sb_publishable_rifW_O3CX_xlF7uF48obQQ_bUP-qPC7';
export const supabase=createClient(backendURL,publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
class WorkoutDB extends Dexie {
 logs!:Table<WorkoutLog,string>;
 notes!:Table<ExerciseNote,string>;
 pb2!:Table<CachedWorkout,[string,string]>;
 substitutions!:Table<ExerciseSubstitution,string>;
 constructor(){super('powerbuilding-workouts-v1');this.version(1).stores({logs:'id,user_id,dirty,[user_id+week+day]'});
 this.version(2).stores({logs:'id,user_id,dirty,[user_id+week+day]',substitutions:'id,user_id,dirty'});
 this.version(3).stores({logs:'id,user_id,dirty,[user_id+week+day]',substitutions:'id,user_id,dirty',notes:'id,user_id,dirty'});
 this.version(4).stores({pb2:'[user_id+day_id],user_id'});}
}
export const db=new WorkoutDB();
export const idFor=(u:string,w:number,d:DayName,e:string,s:number):string=>[u,w,d,e,s].join(':');

type SyncRow={id:string;user_id:string};
type LegacyTable='set_logs'|'exercise_substitutions'|'exercise_notes';
let observedAccount:string|null|undefined;
let generation=0;
export function accountGeneration(){return generation;}
export function isCurrentAccount(user:string,epoch:number){return observedAccount===user&&generation===epoch;}
function observeAccount(user:string|null){
 if(observedAccount!==user){observedAccount=user;generation++;}
}
// No asynchronous work inside Supabase's auth callback.
supabase.auth.onAuthStateChange((_event,session)=>observeAccount(session?.user.id??null));
export async function syncLease(user:string){
 const {data,error}=await supabase.auth.getSession();
 if(error||data.session?.user.id!==user)throw new Error('Account changed. Sync paused.');
 if(observedAccount===undefined)observeAccount(user);
 const epoch=generation;
 const current=()=>{if(generation!==epoch||observedAccount!==user)throw new Error('Account changed. Sync paused.');};
 current();
 async function token(){
  current();
  const {data,error}=await supabase.auth.getSession();
  current();
  if(error||data.session?.user.id!==user)throw new Error('Account changed. Sync paused.');
  return data.session.access_token;
 }
 // Bind network authorization to the lease, not the mutable default browser client.
 // Supabase invokes accessToken for each request; it cannot return another account's token.
 const client=createClient(backendURL,publishableKey,{accessToken:token});
 return {user,client,current,check:async()=>{await token();}};
}
type Lease=Awaited<ReturnType<typeof syncLease>>;
function owned<T extends SyncRow>(rows:T[],lease:Lease){
 lease.current();
 if(rows.some(row=>row.user_id!==lease.user||typeof row.id!=='string'||!row.id))throw new Error('Unexpected account or record identity in sync response.');
 return rows;
}
async function readRow<T extends SyncRow>(table:LegacyTable,id:string,lease:Lease):Promise<T|undefined>{
 await lease.check();
 const {data,error}=await lease.client.from(table).select('*').eq('user_id',lease.user).eq('id',id).limit(2);
 await lease.check();
 if(error)throw error;
 const rows=owned((data??[]) as T[],lease);
 if(rows.length>1||rows.some(r=>r.id!==id))throw new Error('Unexpected record identity in sync response.');
 return rows[0];
}
export async function cloudRows<T extends SyncRow>(table:LegacyTable,userId:string,existing?:Lease):Promise<T[]>{
 const lease=existing??await syncLease(userId);
 if(lease.user!==userId)throw new Error('Account changed. Sync paused.');
 const rows:T[]=[];const seen=new Set<string>();let cursor:string|undefined;
 for(;;){
  await lease.check();
  let query=lease.client.from(table).select('*').eq('user_id',userId).order('id').limit(500);
  if(cursor!==undefined)query=query.gt('id',cursor);
  const {data,error}=await query;
  await lease.check();
  if(error)throw error;
  const page=owned((data??[]) as T[],lease);
  for(const row of page){if(seen.has(row.id))throw new Error('History pagination did not advance. Local history preserved.');seen.add(row.id);rows.push(row);}
  if(page.length<500)return rows;
  cursor=page[page.length-1].id;
 }
}

const sameSet=(a:WorkoutLog,b:WorkoutLog)=>a.updated_at===b.updated_at&&a.weight===b.weight&&a.reps===b.reps&&a.rpe===b.rpe&&a.done===b.done&&a.completed_at===b.completed_at&&!!a.skipped===!!b.skipped&&a.deleted_at===b.deleted_at&&!!a.restore_deleted===!!b.restore_deleted;
const olderVersion=(incoming:number|undefined,current:number|undefined)=>current!=null&&(incoming==null||incoming<current);
const sameChoice=(a:ExerciseSubstitution,b:ExerciseSubstitution)=>a.updated_at===b.updated_at&&a.replacement===b.replacement;
const running=new Map<string,Promise<WorkoutLog[]>>();
async function runSync(userId:string):Promise<WorkoutLog[]>{
 const lease=await syncLease(userId);
 const failures:string[]=[];
 const attempt=async(label:string,work:()=>Promise<void>)=>{
  try{await work()}catch{await lease.check();failures.push(label);}
 };
 // No cache application after a stale account generation. Each dataset is independent:
 // one network or validation failure does not discard or stall unrelated local edits.
 await attempt('set history',async()=>{
  const remote=await cloudRows<WorkoutLog>('set_logs',userId,lease);
  const remoteIDs=new Set(remote.map(row=>row.id));
  const clean=await db.logs.where('user_id').equals(userId).filter(row=>!row.dirty&&!remoteIDs.has(row.id)).toArray();
  // Keyset paging avoids shifting offsets. Confirm every missing clean row directly
  // before pruning; never prune on a failed/partial response.
  const absent:WorkoutLog[]=[];
  for(const local of clean){const row=await readRow<WorkoutLog>('set_logs',local.id,lease);if(row)remote.push(row);else absent.push(local);}
  await lease.check();
  await db.transaction('rw',db.logs,async()=>{
   lease.current();
   for(const old of absent){const latest=await db.logs.get(old.id);lease.current();if(latest&&!latest.dirty&&latest.user_id===userId&&latest.version===old.version&&sameSet(latest,old))await db.logs.delete(old.id);}
   for(const row of remote){
    const local=await db.logs.get(row.id);lease.current();
    if(local&&local.user_id!==userId)throw new Error('Local record belongs to another account.');
    // Never roll back a server-owned revision or replace a newer conflict snapshot.
    if(local&&(olderVersion(row.version,local.version)||olderVersion(row.version,local.conflictRemote?.version)))continue;
    const emptyDraft=local?.dirty===1&&local.version==null&&!local.done&&!local.skipped&&local.weight==null&&local.reps==null&&local.rpe==null&&!local.completed_at&&!local.deleted_at&&!local.restore_deleted&&!local.conflictRemote;
    if(local?.dirty===1){
     if(emptyDraft&&row.done){await db.logs.put({...row,dirty:0,conflictRemote:undefined});continue;}
     if(local.version!==row.version||!!row.deleted_at&&!local.restore_deleted)await db.logs.put({...local,conflictRemote:row});
     continue;
    }
    // Versions are server-owned, timestamps are not authoritative across device clocks.
    if(!local||local.version!==row.version||row.updated_at>local.updated_at||row.deleted_at)await db.logs.put({...row,dirty:0,conflictRemote:undefined});
   }
   lease.current();
  });
  const pending=await db.logs.where('user_id').equals(userId).filter(x=>x.dirty===1&&!x.conflictRemote).toArray();
  for(const item of pending)await attempt('set upload',async()=>{
   // Fetch the latest local edit immediately before sending.
   const p=await db.logs.get(item.id);if(!p?.dirty||p.conflictRemote||p.user_id!==userId)return;
   if((p.weight!=null&&(!Number.isFinite(p.weight)||p.weight<0||p.weight>3000))||(p.reps!=null&&(!Number.isInteger(p.reps)||p.reps<0||p.reps>1000))||(p.rpe!=null&&(!Number.isFinite(p.rpe)||p.rpe<1||p.rpe>10)))throw new Error('Invalid saved set.');
   await lease.check();
   const expected=p.version??null;
   const {data,error}=await lease.client.rpc('sync_set_log_v3',{p_id:p.id,p_week:p.week,p_day:p.day,p_exercise_id:p.exercise_id,p_set_number:p.set_number,p_weight:p.weight,p_reps:p.reps,p_rpe:p.rpe,p_done:p.done,p_completed_at:p.completed_at??null,p_skipped:p.skipped??false,p_expected_version:expected,p_deleted:!!p.deleted_at,p_restore:!!p.restore_deleted});
   await lease.check();
   if(error)throw error;
   if(data==='conflict'){
    const remote=await readRow<WorkoutLog>('set_logs',p.id,lease);
    await db.transaction('rw',db.logs,async()=>{const latest=await db.logs.get(p.id);lease.current();if(remote&&latest?.dirty&&latest.user_id===userId&&latest.version===p.version&&!olderVersion(remote.version,latest.conflictRemote?.version)&&!olderVersion(remote.version,latest.version))await db.logs.put({...latest,conflictRemote:remote});});
    if(!remote)throw new Error('Set conflict awaiting cloud read-back.');
    return;
   }
   if(data!=='ok')throw new Error('Unexpected versioned set response.');
   await db.transaction('rw',db.logs,async()=>{
    const latest=await db.logs.get(p.id);lease.current();
    if(latest?.dirty&&latest.user_id===userId&&latest.version===p.version&&!latest.conflictRemote){
     // A newer edit after send is rebased onto the acknowledged version but stays dirty.
     await db.logs.update(p.id,{version:(expected??0)+1,dirty:sameSet(latest,p)?0:1,conflictRemote:undefined,restore_deleted:false});
    }
   });
  });
 });
 await attempt('exercise choices',async()=>{
  const remote=await cloudRows<ExerciseSubstitution>('exercise_substitutions',userId,lease);
  await db.transaction('rw',db.substitutions,async()=>{
   for(const row of remote){const local=await db.substitutions.get(row.id);lease.current();
    if(local&&local.user_id!==userId)throw new Error('Local exercise choice belongs to another account.');
    if(local&&(olderVersion(row.version,local.version)||olderVersion(row.version,local.conflictRemoteChoice?.version)))continue;
    if(local?.dirty){if(local.version!==row.version)await db.substitutions.put({...local,conflictRemoteChoice:row});continue;}
    if(!local||local.version!==row.version)await db.substitutions.put({...row,dirty:0,conflictRemoteChoice:undefined});
   }lease.current();
  });
  const pending=await db.substitutions.where('user_id').equals(userId).filter(x=>x.dirty===1&&!x.conflictRemoteChoice).toArray();
  for(const item of pending)await attempt('exercise choice upload',async()=>{
   const row=await db.substitutions.get(item.id);if(!row?.dirty||row.conflictRemoteChoice||row.user_id!==userId)return;
   await lease.check();
   const {data,error}=await lease.client.rpc('sync_exercise_substitution_v2',{p_id:row.id,p_week:row.week,p_day:row.day,p_exercise_id:row.exercise_id,p_replacement:row.replacement,p_expected_version:row.version??null});
   await lease.check();
   if(error)throw error;
   if(data==='conflict'){
    const cloud=await readRow<ExerciseSubstitution>('exercise_substitutions',row.id,lease);
    await db.transaction('rw',db.substitutions,async()=>{const latest=await db.substitutions.get(row.id);lease.current();if(cloud&&latest?.dirty&&latest.user_id===userId&&latest.version===row.version&&!olderVersion(cloud.version,latest.conflictRemoteChoice?.version)&&!olderVersion(cloud.version,latest.version))await db.substitutions.put({...latest,conflictRemoteChoice:cloud});});
    if(!cloud)throw new Error('Exercise conflict awaiting cloud read-back.');
    return;
   }
   if(data!=='ok')throw new Error('Unexpected versioned choice response.');
   await db.transaction('rw',db.substitutions,async()=>{
    const latest=await db.substitutions.get(row.id);lease.current();
    if(latest?.dirty&&latest.user_id===userId&&latest.version===row.version&&!latest.conflictRemoteChoice)await db.substitutions.put({...latest,dirty:sameChoice(latest,row)?0:1,version:(row.version??0)+1,conflictRemoteChoice:undefined});
   });
  });
 });
 await attempt('exercise notes',async()=>{
  const remote=await cloudRows<ExerciseNote>('exercise_notes',userId,lease);
  await db.transaction('rw',db.notes,async()=>{for(const row of remote){const local=await db.notes.get(row.id);lease.current();if(local&&local.user_id!==userId)throw new Error('Local note belongs to another account.');await db.notes.put({...row,dirty:0});}lease.current();});
  const pending=await db.notes.where('user_id').equals(userId).filter(x=>x.dirty===1).toArray();
  for(const row of pending)await attempt('note upload',async()=>{
   await lease.check();
   const {dirty,...payload}=row;
   const {error}=await lease.client.from('exercise_notes').upsert(payload,{onConflict:'id',ignoreDuplicates:true});
   await lease.check();if(error)throw error;
   await db.transaction('rw',db.notes,async()=>{const latest=await db.notes.get(row.id);lease.current();if(latest?.user_id===userId)await db.notes.update(row.id,{dirty:0});});
  });
 });
 await lease.check();
 if(failures.length)throw new Error('Some sync work needs retry: '+[...new Set(failures)].join(', ')+'. Pending edits retained.');
 return db.logs.where('user_id').equals(userId).filter(x=>!x.dirty).toArray();
}
export async function synchronize(userId:string,onRemoteLogs?:(rows:WorkoutLog[])=>void):Promise<void>{
 if(!navigator.onLine)return;
 const epoch=generation;
 const key=userId+':'+epoch;
 let work=running.get(key);
 if(!work){work=runSync(userId).finally(()=>running.delete(key));running.set(key,work);}
 const rows=await work;
 if(isCurrentAccount(userId,epoch))onRemoteLogs?.(rows);
}
export async function syncStatus(user:string){
 const [logs,choices,notes,pb2]=await Promise.all([db.logs.where('user_id').equals(user).toArray(),db.substitutions.where('user_id').equals(user).toArray(),db.notes.where('user_id').equals(user).toArray(),db.pb2.where('user_id').equals(user).toArray()]);
 const counts=[logs.filter(x=>x.dirty).length,choices.filter(x=>x.dirty).length,notes.filter(x=>x.dirty).length,pb2.filter(x=>x.dirty).length];
 const conflicts=logs.filter(x=>x.conflictRemote).length+choices.filter(x=>x.conflictRemoteChoice).length+pb2.filter(x=>x.conflict).length;
 return {pending:counts.reduce((a,b)=>a+b,0),conflicts,counts};
}

const reviewChanged=()=>new Error('This conflict changed. Review the latest device and cloud versions before resolving.');
export async function resolveReviewedSet(user:string,review:WorkoutLog,useCloud:boolean){
 const epoch=accountGeneration();if(!isCurrentAccount(user,epoch)||review.user_id!==user)throw reviewChanged();
 await db.transaction('rw',db.logs,async()=>{
  const current=await db.logs.get(review.id);
  if(!isCurrentAccount(user,epoch)||!current?.conflictRemote||JSON.stringify(current)!==JSON.stringify(review)||current.conflictRemote.user_id!==user)throw reviewChanged();
  const remote=current.conflictRemote;
  await db.logs.put(useCloud?{...remote,dirty:0,conflictRemote:undefined}:{...current,version:remote.version,conflictRemote:undefined,restore_deleted:!!remote.deleted_at,updated_at:new Date().toISOString(),dirty:1});
 });
}
export async function resolveReviewedChoice(user:string,review:ExerciseSubstitution,useCloud:boolean){
 const epoch=accountGeneration();if(!isCurrentAccount(user,epoch)||review.user_id!==user)throw reviewChanged();
 await db.transaction('rw',db.substitutions,async()=>{
  const current=await db.substitutions.get(review.id);
  if(!isCurrentAccount(user,epoch)||!current?.conflictRemoteChoice||JSON.stringify(current)!==JSON.stringify(review)||current.conflictRemoteChoice.user_id!==user)throw reviewChanged();
  const remote=current.conflictRemoteChoice;
  await db.substitutions.put(useCloud?{...remote,dirty:0,conflictRemoteChoice:undefined}:{...current,version:remote.version,conflictRemoteChoice:undefined,updated_at:new Date().toISOString(),dirty:1});
 });
}
