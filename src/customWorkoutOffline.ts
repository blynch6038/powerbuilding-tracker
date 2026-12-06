import {customDB,cacheSnapshot,cachedSnapshot,flushCustomWrites,enqueueCustomWrite} from './customWorkoutStorage';
import type {CustomTemplate,CustomSession,CustomSet} from './customWorkouts';
import {canonicalExerciseName} from './exerciseNames';
// Overlay pending operations on authoritative snapshots without mutating cloud versions.
export async function localView(user:string){
 const [t,h,q]=await Promise.all([cachedSnapshot<CustomTemplate[]>(user,'templates'),cachedSnapshot<CustomSession[]>(user,'sessions'),customDB.writes.where('userId').equals(user).sortBy('sequence')]);
 return {templates:t??[],sessions:h??[],pending:q};
}
export async function readThrough<T>(user:string,key:string,fetcher:()=>Promise<T>):Promise<T>{
 if(navigator.onLine){try{const result=await fetcher();await cacheSnapshot(user,key,result);return result;}catch(e){const cached=await cachedSnapshot<T>(user,key);if(cached!==undefined)return cached;throw e;}}
 const cached=await cachedSnapshot<T>(user,key);if(cached===undefined)throw new Error('Connect once to download this workout before using it offline.');return cached;
}
export async function sessionSetView(user:string,session:string,base:CustomSet[]){
 const pending=await customDB.writes.where('userId').equals(user).sortBy('sequence');
 const rows=new Map(base.map(s=>[s.exercise_id+':'+s.set_number,s]));
 for(const op of pending){const a=op.args;if(op.rpc!=='custom_save_set'||a.p_session!==session)continue;
 const row:CustomSet={exercise_id:String(a.p_exercise),set_number:Number(a.p_set),version:Number(a.p_expected??0)+1,weight_lb:a.p_weight as number|null,reps:a.p_reps as number|null,distance_ft:a.p_distance as number|null,duration_seconds:a.p_duration as number|null,rpe:a.p_rpe as number|null,done:!!a.p_done,skipped:!!a.p_skipped,deleted_at:a.p_deleted?op.createdAt:null};rows.set(row.exercise_id+':'+row.set_number,row);}
 return [...rows.values()];
}
export function validateCustomSet(s:CustomSet){
 const valid=(n:number|null,min:number,max:number,integer=false)=>n===null||(Number.isFinite(n)&&n>=min&&n<=max&&(!integer||Number.isInteger(n)));
 if(!valid(s.weight_lb,0,3000)||!valid(s.reps,0,1000,true)||!valid(s.distance_ft,0,10000000)||!valid(s.duration_seconds,0,2147483647,true)||!valid(s.rpe,1,10))throw new Error('Review weight, measurement and RPE before saving.');
 const measurements=[s.reps,s.distance_ft,s.duration_seconds].filter(n=>n!==null);
 if(measurements.length>1||s.done&&s.skipped||s.done&&!s.deleted_at&&(measurements.length!==1||measurements[0]!<=0))throw new Error('A completed set requires one positive measurement and cannot be skipped.');
}
export async function queueSet(user:string,session:string,s:CustomSet){
 validateCustomSet(s);
 await enqueueCustomWrite(user,'custom_save_set',{p_session:session,p_exercise:s.exercise_id,p_set:s.set_number,p_expected:s.version||null,p_weight:s.weight_lb,p_reps:s.reps,p_distance:s.distance_ft,p_duration:s.duration_seconds,p_rpe:s.rpe,p_done:s.done,p_skipped:s.skipped,p_deleted:!!s.deleted_at});
 // A failed upload must not erase the locally saved operation.
 try{await flushCustomWrites(user);}catch{/* queue retained */}
}
export async function previousWeight(user:string,exerciseName:string,history:CustomSession[],currentId:string,load:(id:string)=>Promise<CustomSet[]>):Promise<number|null>{
 const name=canonicalExerciseName(exerciseName);
 for(const session of history.filter(x=>x.id!==currentId&&x.completed_at&&!x.deleted_at).sort((a,b)=>b.completed_at!.localeCompare(a.completed_at!))){
 const matches=session.template_snapshot.exercises.filter(x=>canonicalExerciseName(x.exercise_name)===name);
 if(!matches.length)continue;
 const rows=await load(session.id);
 const last=rows.filter(s=>matches.some(e=>e.id===s.exercise_id)&&s.done&&!s.skipped&&!s.deleted_at).sort((a,b)=>b.set_number-a.set_number)[0];
 if(last)return last.weight_lb;
 }
 return null;
}

export async function queuedSessionView(user:string,base:CustomSession[]){
 const {pending,templates}=await localView(user);
 const map=new Map(base.map(s=>[s.id,s]));
 for(const op of pending){const a=op.args;
  if(op.rpc==='custom_start_session'&&!map.has(String(a.p_id))){
   const snap=a.local_snapshot as CustomSession['template_snapshot']|undefined;
   const t=templates.find(x=>x.id===a.p_template_id&&x.version===a.p_expected_template);
   if(snap||t)map.set(String(a.p_id),{id:String(a.p_id),template_id:String(a.p_template_id),version:1,started_at:String(a.p_started),completed_at:null,deleted_at:null,template_snapshot:snap??{name:t!.name,version:t!.version,exercises:t!.exercises}});
  }
  if(op.rpc==='custom_finish_session'){const s=map.get(String(a.p_id));if(s)map.set(s.id,{...s,version:Number(a.p_expected)+1,completed_at:a.p_delete?s.completed_at:String(a.p_completed),deleted_at:a.p_delete?op.createdAt:null});}
 }
 return [...map.values()];
}
export async function queueStart(user:string,t:CustomTemplate,id:string){
 const started=new Date().toISOString();
 await enqueueCustomWrite(user,'custom_start_session',{p_id:id,p_template_id:t.id,p_expected_template:t.version,p_started:started,local_snapshot:{name:t.name,version:t.version,exercises:t.exercises}});
 await cacheSnapshot(user,'sets:'+id,[]);
 try{await flushCustomWrites(user)}catch{/* retained */}
}
export async function queueFinish(user:string,s:CustomSession){
 await enqueueCustomWrite(user,'custom_finish_session',{p_id:s.id,p_expected:s.version,p_completed:new Date().toISOString(),p_delete:false});
 try{await flushCustomWrites(user)}catch{/* retained */}
}
