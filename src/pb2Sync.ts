import {db,supabase} from './client';
import rawPlan from './EightWeekPlan.json';
import {acknowledge,makeRecord,receive,resolve,validateRow,type Plan,type PlanDay,type Record2,type PlanRow} from './pb2Model';
export const plan:Plan=rawPlan;
export const days=plan.weeks.flatMap(w=>w.workouts);
const running=new Map<string,Promise<void>>();
const key=(user:string,day:string):[string,string]=>[user,day];
async function assertAccount(user:string){const {data,error}=await supabase.auth.getSession();if(error||data.session?.user.id!==user)throw new Error('Account changed. Sync paused.');}
export async function editWorkout(user:string,day:PlanDay,edit:(r:Record2)=>void){
 await db.transaction('rw',db.pb2,async()=>{
  const old=await db.pb2.get(key(user,day.id));
  if(old?.conflict||old?.payload.completed_at)throw new Error('Workout is locked.');
  const payload=old?structuredClone(old.payload):makeRecord(user,day);
  edit(payload);
  await db.pb2.put({...old,user_id:user,day_id:day.id,payload,dirty:crypto.randomUUID()});
 });
}
export async function resolveWorkout(user:string,day:string,useCloud:boolean){
 await db.transaction('rw',db.pb2,async()=>{const old=await db.pb2.get(key(user,day));if(old?.conflict)await db.pb2.put(resolve(old,useCloud));});
}
async function pull(user:string){
 await assertAccount(user);
 const {data,error}=await supabase.from('pb2_workouts').select('*').eq('user_id',user).order('day_id');
 if(error)throw error;
 const rows=(data??[]) as PlanRow[];
 for(const row of rows){const day=days.find(d=>d.id===row.day_id);if(!day)throw new Error('Unknown workout ID; local workouts preserved.');validateRow(row,user,day);}
 await db.transaction('rw',db.pb2,async()=>{
  for(const row of rows)await db.pb2.put(receive(await db.pb2.get(key(user,row.day_id)),row));
 });
}
async function run(user:string){
 if(!navigator.onLine)return;
 await pull(user);
 const pending=await db.pb2.where('user_id').equals(user).toArray();
 for(const initial of pending){
  const local=await db.pb2.get(key(user,initial.day_id));if(!local?.dirty||local.conflict)continue;
  await assertAccount(user);
  const row:PlanRow={user_id:user,day_id:local.day_id,revision:local.dirty,payload:local.payload};
  const table=supabase.from('pb2_workouts');
  const response=local.base
   ?await table.update(row).eq('user_id',user).eq('day_id',local.day_id).eq('revision',local.base).select('revision')
   :await table.insert(row).select('revision');
  if(response.error||!response.data?.some(r=>String(r.revision).toLowerCase()===row.revision.toLowerCase())){
   // A simultaneous insert/PATCH must be read back to preserve both versions.
   await pull(user);
   const reviewed=await db.pb2.get(key(user,local.day_id));
   if(reviewed?.conflict||reviewed?.base?.toLowerCase()===row.revision.toLowerCase())continue;
   throw new Error(response.error?.message??'Workout changed during sync; saved locally.');
  }
  await db.transaction('rw',db.pb2,async()=>{
   const latest=await db.pb2.get(key(user,local.day_id));if(latest)await db.pb2.put(acknowledge(latest,row.revision));
  });
 }
}
export function syncPB2(user:string){
 const existing=running.get(user);if(existing)return existing;
 const work=run(user).finally(()=>running.delete(user));running.set(user,work);return work;
}
