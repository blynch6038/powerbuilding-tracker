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
   await customDB.writes.delete(entry.id);
  }
 });
}
export async function customBackup(userId:string){const [snapshots,pending]=await Promise.all([customDB.snapshots.where('userId').equals(userId).toArray(),customDB.writes.where('userId').equals(userId).toArray()]);return {snapshots,pending};}
export async function clearCustomAccountCache(userId:string){await customDB.transaction('rw',customDB.snapshots,customDB.writes,async()=>{await customDB.snapshots.where('userId').equals(userId).delete();await customDB.writes.where('userId').equals(userId).delete();});}
export type CustomCacheTypes={templates:CustomTemplate[];sessions:CustomSession[];sets:CustomSet[]};

export async function resolveSetConflict(userId:string,id:string,reviewedVersion:number|null,keepDevice:boolean){
 if(!navigator.locks)throw new Error('Conflict review requires browser lock support');
 await navigator.locks.request('custom-workout-sync:'+userId,async()=>{
  await customDB.transaction('rw',customDB.writes,async()=>{
   const op=await customDB.writes.get(id);
   if(!op||op.userId!==userId||op.state!=='conflict'||op.rpc!=='custom_save_set')throw new Error('Conflict changed; refresh');
   const a=op.args;
   const related=(await customDB.writes.where('userId').equals(userId).toArray()).filter(x=>x.sequence>op.sequence&&x.rpc==='custom_save_set'&&x.args.p_session===a.p_session&&x.args.p_exercise===a.p_exercise&&x.args.p_set===a.p_set);
   if(related.length)throw new Error('Multiple pending edits for this set require review together; export a backup before reconciliation.');
   if(keepDevice)await customDB.writes.update(id,{state:'pending',args:{...a,p_expected:reviewedVersion}});
   else await customDB.writes.delete(id);
  });
 });
}
