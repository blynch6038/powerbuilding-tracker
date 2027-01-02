import {db,syncLease,accountGeneration,isCurrentAccount} from './client';
import rawPlan from './EightWeekPlan.json';
import {acknowledge,makeRecord,receiveIfCurrent,resolveReviewed,validateRow,isClosed,setDayExcused,DAY_RECOVERY_WRITES_ENABLED,RECOVERY_ROLLOUT_MESSAGE,mayUploadRecovery,type Plan,type PlanDay,type Record2,type PlanRow,type CachedWorkout} from './pb2Model';
export const plan:Plan=rawPlan;
export const days=plan.weeks.flatMap(w=>w.workouts);
const running=new Map<string,Promise<void>>();
const key=(user:string,day:string):[string,string]=>[user,day];
type Lease=Awaited<ReturnType<typeof syncLease>>;
export async function editWorkout(user:string,day:PlanDay,edit:(r:Record2)=>void){
 await db.transaction('rw',db.pb2,async()=>{
  const old=await db.pb2.get(key(user,day.id));
  if(old?.conflict||isClosed(old?.payload))throw new Error('Workout is locked.');
  const payload=old?structuredClone(old.payload):makeRecord(user,day);
  edit(payload);
  await db.pb2.put({...old,user_id:user,day_id:day.id,payload,dirty:crypto.randomUUID()});
 });
}
// One transaction for a same-week batch. A closed/conflicting day rolls back the entire selection.
export async function setRecoveryDays(user:string,dayIDs:string[],excused:boolean,enabled=DAY_RECOVERY_WRITES_ENABLED){
 if(excused&&!enabled)throw new Error(RECOVERY_ROLLOUT_MESSAGE);
 const ids=[...new Set(dayIDs)],week=plan.weeks.find(w=>ids.every(id=>w.workouts.some(d=>d.id===id)));
 const epoch=accountGeneration();
 if(!ids.length||!week||!isCurrentAccount(user,epoch))throw new Error('Choose workouts in one week for the current account.');
 await db.transaction('rw',db.pb2,async()=>{
  for(const id of ids){
   const day=week.workouts.find(d=>d.id===id)!;
   const old=await db.pb2.get(key(user,id));
   if(!isCurrentAccount(user,epoch)||old?.conflict||old&&old.payload.user_id!==user||!excused&&!old)throw new Error('Workout changed. Review conflicts or account before retrying.');
   const payload=old?structuredClone(old.payload):makeRecord(user,day);
   setDayExcused(payload,excused);
   await db.pb2.put({...old,user_id:user,day_id:id,payload,dirty:crypto.randomUUID()});
  }
  if(!isCurrentAccount(user,epoch))throw new Error('Account changed. Recovery action cancelled.');
 });
}
export async function resolveWorkout(user:string,review:CachedWorkout,useCloud:boolean){
 const epoch=accountGeneration();if(!isCurrentAccount(user,epoch)||review.user_id!==user)throw new Error('Account changed. Reopen workout.');
 await db.transaction('rw',db.pb2,async()=>{const old=await db.pb2.get(key(user,review.day_id));if(!isCurrentAccount(user,epoch)||!old)throw new Error('Workout conflict changed. Review again.');await db.pb2.put(resolveReviewed(old,review,useCloud));});
}
async function pull(user:string,lease:Lease){
 const observed=new Map((await db.pb2.where('user_id').equals(user).toArray()).map(row=>[row.day_id,row]));
 await lease.check();
 const {data,error}=await lease.client.from('pb2_workouts').select('*').eq('user_id',user).order('day_id');
 await lease.check();
 if(error)throw error;
 const rows=(data??[]) as PlanRow[];
 for(const row of rows){const day=days.find(d=>d.id===row.day_id);if(!day)throw new Error('Unknown workout ID; local workouts preserved.');validateRow(row,user,day);}
 await db.transaction('rw',db.pb2,async()=>{
  for(const row of rows){const local=await db.pb2.get(key(user,row.day_id));lease.current();const merged=receiveIfCurrent(local,row,observed.get(row.day_id));if(merged)await db.pb2.put(merged);}lease.current();
 });
}
async function run(user:string,enabled:boolean){
 if(!navigator.onLine)return;
 const lease=await syncLease(user);
 await pull(user,lease);
 const pending=await db.pb2.where('user_id').equals(user).toArray();
 let failed=0,blocked=0;
 for(const initial of pending){
  const local=await db.pb2.get(key(user,initial.day_id));if(!local?.dirty||local.conflict)continue;
  if(!mayUploadRecovery(local.payload,enabled)){blocked++;continue;}
  try{
   await lease.check();
   const row:PlanRow={user_id:user,day_id:local.day_id,revision:local.dirty,payload:local.payload};
   const table=lease.client.from('pb2_workouts');
   const response=local.base
    ?await table.update(row).eq('user_id',user).eq('day_id',local.day_id).eq('revision',local.base).select('revision')
    :await table.insert(row).select('revision');
   await lease.check();
   if(response.error||!response.data?.some(r=>String(r.revision).toLowerCase()===row.revision.toLowerCase())){
    // Keep both versions; a miss is not a reason to stop unrelated days.
    await pull(user,lease);
    const reviewed=await db.pb2.get(key(user,local.day_id));
    if(reviewed?.conflict||reviewed?.base?.toLowerCase()===row.revision.toLowerCase())continue;
    failed++;continue;
   }
   await db.transaction('rw',db.pb2,async()=>{
    const latest=await db.pb2.get(key(user,local.day_id));lease.current();
    if(latest)await db.pb2.put(acknowledge(latest,row.revision,local.base));
   });
  }catch{await lease.check();failed++;}
 }
 if(failed||blocked)throw new Error([failed?failed+' workout sync attempts need retry. Local edits retained.':'',blocked?RECOVERY_ROLLOUT_MESSAGE+' Pending recovery changes retained.':''].filter(Boolean).join(' '));
}
export function syncPB2(user:string,enabled=DAY_RECOVERY_WRITES_ENABLED){
 const id=user+':'+accountGeneration();
 const existing=running.get(id);if(existing)return existing;
 const work=run(user,enabled).finally(()=>running.delete(id));running.set(id,work);return work;
}
