import Dexie,{type Table} from 'dexie';
import type {CustomTemplate,CustomSession,CustomSet} from './customWorkouts';
import {supabase} from './client';
type Snapshot={key:string;userId:string;kind:string;value:unknown;cachedAt:string};
export type PendingCustomWrite={id:string;userId:string;sequence:number;rpc:string;args:Record<string,unknown>;state:'pending'|'conflict';createdAt:string};
class CustomDB extends Dexie {
 snapshots!:Table<Snapshot,string>;
 writes!:Table<PendingCustomWrite,string>;
 constructor(){super('powerbuilding-custom-v1');this.version(1).stores({snapshots:'key,userId',writes:'id,[userId+sequence],userId,state'});}
}
export const customDB=new CustomDB();
const key=(user:string,kind:string)=>JSON.stringify([user,kind]);
export async function cacheSnapshot<T>(user:string,kind:string,value:T){await customDB.snapshots.put({key:key(user,kind),userId:user,kind,value,cachedAt:new Date().toISOString()});}
export async function cachedSnapshot<T>(user:string,kind:string):Promise<T|undefined>{return (await customDB.snapshots.get(key(user,kind)))?.value as T|undefined;}
const allowed=new Set(['custom_save_template','custom_start_session','custom_save_set','custom_finish_session']);
export async function enqueueCustomWrite(userId:string,rpc:string,args:Record<string,unknown>){
 if(!allowed.has(rpc))throw new Error('Unsupported custom workout operation');
 return customDB.transaction('rw',customDB.writes,async()=>{
  const existing=await customDB.writes.where('userId').equals(userId).toArray();
  const entry:PendingCustomWrite={id:crypto.randomUUID(),userId,sequence:Math.max(0,...existing.map(x=>x.sequence))+1,rpc,args:structuredClone(args),state:'pending',createdAt:new Date().toISOString()};
  await customDB.writes.add(entry);return entry;
 });
}
export async function flushCustomWrites(userId:string){
 // Serialize across tabs. Without Web Locks, retain the queue for review rather than risk duplicate uploads.
 if(!navigator.onLine||!navigator.locks)return;
 return navigator.locks.request('custom-workout-sync:'+userId,async()=>{
  const pending=await customDB.writes.where('userId').equals(userId).sortBy('sequence');
  for(const entry of pending){
   if(entry.state==='conflict')return;
   const {data:auth,error:authError}=await supabase.auth.getSession();
   if(authError||auth.session?.user.id!==userId)return;
   const {local_snapshot: _snapshot,...args}=entry.args;
   const {data,error}=await supabase.rpc(entry.rpc,args);
   if(error)throw error;
   if(data==='conflict'){await customDB.writes.update(entry.id,{state:'conflict'});return;}
   if(data!=='ok')throw new Error('Unexpected custom sync response; pending write retained');
   // Persist acknowledged writes before removing them from the outbox so
   // a subsequent offline read cannot revert to a pre-upload snapshot.
   await customDB.transaction('rw',customDB.snapshots,customDB.writes,async()=>{
    const a=entry.args;
    if(entry.rpc==='custom_start_session'){
     const k=key(userId,'sessions'), old=await customDB.snapshots.get(k);
     const rows=(old?.value??[]) as CustomSession[];
     if(!rows.some(x=>x.id===a.p_id)){
      const row:CustomSession={id:String(a.p_id),template_id:String(a.p_template_id),version:1,started_at:String(a.p_started),completed_at:null,deleted_at:null,template_snapshot:a.local_snapshot as CustomSession['template_snapshot']};
      await cacheSnapshot(userId,'sessions',[...rows,row]);
     }
    }else if(entry.rpc==='custom_save_set'){
     const kind='sets:'+String(a.p_session),old=await customDB.snapshots.get(key(userId,kind));
     const rows=(old?.value??[]) as CustomSet[];
     const row:CustomSet={exercise_id:String(a.p_exercise),set_number:Number(a.p_set),version:Number(a.p_expected??0)+1,weight_lb:a.p_weight as number|null,reps:a.p_reps as number|null,distance_ft:a.p_distance as number|null,duration_seconds:a.p_duration as number|null,rpe:a.p_rpe as number|null,done:!!a.p_done,skipped:!!a.p_skipped,deleted_at:a.p_deleted?entry.createdAt:null};
     const previous=rows.find(x=>x.exercise_id===row.exercise_id&&x.set_number===row.set_number);
     if(!previous||previous.version<=row.version)await cacheSnapshot(userId,kind,[...rows.filter(x=>x.exercise_id!==row.exercise_id||x.set_number!==row.set_number),row]);
    }else if(entry.rpc==='custom_finish_session'){
     const old=await customDB.snapshots.get(key(userId,'sessions')),rows=(old?.value??[]) as CustomSession[];
     await cacheSnapshot(userId,'sessions',rows.map(x=>x.id===a.p_id&&x.version<=Number(a.p_expected)?{...x,version:Number(a.p_expected)+1,completed_at:a.p_delete?x.completed_at:String(a.p_completed),deleted_at:a.p_delete?entry.createdAt:null}:x));
    }
    await customDB.writes.delete(entry.id);
   });
  }
 });
}
export async function customBackup(userId:string){const [snapshots,pending]=await Promise.all([customDB.snapshots.where('userId').equals(userId).toArray(),customDB.writes.where('userId').equals(userId).toArray()]);return {snapshots,pending};}
export async function clearCustomAccountCache(userId:string){await customDB.transaction('rw',customDB.snapshots,customDB.writes,async()=>{await customDB.snapshots.where('userId').equals(userId).delete();await customDB.writes.where('userId').equals(userId).delete();});}
export type CustomCacheTypes={templates:CustomTemplate[];sessions:CustomSession[];sets:CustomSet[]};

export async function conflictChain(userId:string,id:string){
 const rows=await customDB.writes.where('userId').equals(userId).sortBy('sequence');
 const first=rows.find(x=>x.id===id&&x.state==='conflict'&&x.rpc==='custom_save_set');
 if(!first)throw new Error('Conflict changed; refresh');
 const a=first.args;
 return rows.filter(x=>x.sequence>=first.sequence&&x.rpc==='custom_save_set'&&x.args.p_session===a.p_session&&x.args.p_exercise===a.p_exercise&&x.args.p_set===a.p_set);
}
export async function resolveSetConflict(userId:string,id:string,reviewedVersion:number|null,keepDevice:boolean,reviewedIds:string[],cloud:CustomSet|null){
 if(!navigator.locks)throw new Error('Conflict review requires browser lock support');
 await navigator.locks.request('custom-workout-sync:'+userId,async()=>{
  await customDB.transaction('rw',customDB.writes,customDB.snapshots,async()=>{
   const op=await customDB.writes.get(id);
   if(!op||op.userId!==userId||op.state!=='conflict'||op.rpc!=='custom_save_set')throw new Error('Conflict changed; refresh');
   const a=op.args;
   const related=(await customDB.writes.where('userId').equals(userId).toArray()).filter(x=>x.sequence>op.sequence&&x.rpc==='custom_save_set'&&x.args.p_session===a.p_session&&x.args.p_exercise===a.p_exercise&&x.args.p_set===a.p_set);
   const chain=[op,...related.sort((x,y)=>x.sequence-y.sequence)];
   if(JSON.stringify(chain.map(x=>x.id))!==JSON.stringify(reviewedIds))throw new Error('Pending edits changed; review again');
   if(cloud&&(cloud.exercise_id!==a.p_exercise||cloud.set_number!==a.p_set||cloud.version!==reviewedVersion))throw new Error('Cloud review mismatch');
   await cacheSnapshot(userId,'conflict-review:'+id,{chain,cloud,choice:keepDevice?'device':'cloud',resolvedAt:new Date().toISOString()});
   if(keepDevice){
    const latest=chain[chain.length-1];
    await customDB.writes.update(id,{state:'pending',args:{...latest.args,p_expected:reviewedVersion}});
    await customDB.writes.bulkDelete(chain.slice(1).map(x=>x.id));
   }else{
    const kind='sets:'+String(a.p_session),old=await cachedSnapshot<CustomSet[]>(userId,kind)??[];
    await cacheSnapshot(userId,kind,[...old.filter(x=>x.exercise_id!==a.p_exercise||x.set_number!==a.p_set),...(cloud?[cloud]:[])]);
    await customDB.writes.bulkDelete(chain.map(x=>x.id));
   }
  });
 });
}
