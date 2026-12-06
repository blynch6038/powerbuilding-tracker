import {supabase} from './client';
export type GroupKind='individual'|'superset'|'circuit';
export interface CustomExercise {id:string;exercise_name:string;group_id:string|null;group_kind:GroupKind;sets:number;reps:number|null;weight_lb:number|null;distance_ft:number|null;duration_seconds:number|null}
export interface CustomTemplate {id:string;user_id:string;name:string;version:number;archived_at:string|null;exercises:CustomExercise[]}
export interface CustomSession {id:string;template_id:string;version:number;started_at:string;completed_at:string|null;deleted_at:string|null;template_snapshot:{name:string;version:number;exercises:CustomExercise[]}}
export interface CustomSet {exercise_id:string;set_number:number;version:number;weight_lb:number|null;reps:number|null;distance_ft:number|null;duration_seconds:number|null;rpe:number|null;done:boolean;skipped:boolean;deleted_at:string|null}
async function rpc(name:string,args:Record<string,unknown>){const {data,error}=await supabase.rpc(name,args);if(error)throw error;if(data!=='ok')throw new Error('Workout changed on another device. Refresh and review before retrying.')}
async function rows<T>(table:string,user:string,order:string,filter?:[string,string]):Promise<T[]> {
 const result:T[]=[];
 for(let offset=0;;offset+=500){let q=supabase.from(table).select('*').eq('user_id',user);if(filter)q=q.eq(...filter);let ordered=q.order(order);if(table==='custom_workout_set_logs')ordered=ordered.order('set_number');if(table==='custom_workout_exercises')ordered=ordered.order('template_id');const {data,error}=await ordered.range(offset,offset+499);if(error)throw error;result.push(...(data as T[]));if(data.length<500)return result;}
}
export async function templates(user:string){const [t,e]=await Promise.all([rows<Omit<CustomTemplate,'exercises'>>('custom_workout_templates',user,'id'),rows<CustomExercise&{template_id:string;position:number}>('custom_workout_exercises',user,'id')]);return t.map(x=>({...x,exercises:e.filter(y=>y.template_id===x.id).sort((a,b)=>a.position-b.position)}))}
export const sessions=(user:string)=>rows<CustomSession>('custom_workout_sessions',user,'id');
export const sets=(user:string,session:string)=>rows<CustomSet>('custom_workout_set_logs',user,'exercise_id',['session_id',session]);
export function saveTemplate(t:CustomTemplate,create=false){return rpc('custom_save_template',{p_id:t.id,p_name:t.name,p_exercises:t.exercises,p_expected:create?null:t.version,p_archive:!!t.archived_at})}
export function duplicate(t:CustomTemplate){const groups=new Map<string,string>();return {...t,id:crypto.randomUUID(),name:t.name+' copy',version:0,archived_at:null,exercises:t.exercises.map(e=>{if(e.group_id&&!groups.has(e.group_id))groups.set(e.group_id,crypto.randomUUID());return {...e,id:crypto.randomUUID(),group_id:e.group_id?groups.get(e.group_id)!:null}})}}
export function start(t:CustomTemplate,id:string){return rpc('custom_start_session',{p_id:id,p_template_id:t.id,p_expected_template:t.version,p_started:new Date().toISOString()})}
export function saveSet(session:string,s:CustomSet){return rpc('custom_save_set',{p_session:session,p_exercise:s.exercise_id,p_set:s.set_number,p_expected:s.version||null,p_weight:s.weight_lb,p_reps:s.reps,p_distance:s.distance_ft,p_duration:s.duration_seconds,p_rpe:s.rpe,p_done:s.done,p_skipped:s.skipped,p_deleted:!!s.deleted_at})}
export function finish(s:CustomSession,remove=false){return rpc('custom_finish_session',{p_id:s.id,p_expected:s.version,p_completed:remove?null:new Date().toISOString(),p_delete:remove})}
export function executionOrder(exercises:CustomExercise[]){const result:{exercise:CustomExercise;set:number}[]=[];for(let i=0;i<exercises.length;){const e=exercises[i];let end=i+1;if(e.group_id)while(end<exercises.length&&exercises[end].group_id===e.group_id)end++;const group=exercises.slice(i,end);for(let n=1;n<=Math.max(...group.map(x=>x.sets));n++)for(const x of group)if(n<=x.sets)result.push({exercise:x,set:n});i=end;}return result;}
