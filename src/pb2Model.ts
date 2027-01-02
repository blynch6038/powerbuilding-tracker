import type {WorkoutLog} from './types';
export interface Movement {id:string;name:string;sets:number;reps?:string;notes?:string;loadUnit?:string;distanceUnit?:string;side?:string;load?:number;rpe?:number;distance?:number;durationSeconds?:number;restSeconds?:number;options?:Movement[]}
export interface PlanDay {id:string;day:string;name:string;guide?:string;category?:string;exercises:Movement[]}
export interface Plan {name:string;weeks:{week:number;workouts:PlanDay[]}[]}
export interface Entry {load:string;reps:string;distance:string;durationSeconds:string;rpe:string;completed:boolean;skipped?:boolean}
export interface Result {exercise:string;target:string;sets:Entry[];notes:string}
export interface Record2 {id:string;user_id:string;workout_snapshot:PlanDay;results:Result[];exerciseOrder?:number[];started_at:string;completed_at?:string;status:string;notes:string}
export interface PlanRow {user_id:string;day_id:string;revision:string;payload:Record2}
export interface CachedWorkout {user_id:string;day_id:string;payload:Record2;base?:string;dirty?:string;conflict?:PlanRow}
export const choices=(m:Movement)=>[m,...(m.options??[])];
export const emptyEntry=():Entry=>({load:'',reps:'',distance:'',durationSeconds:'',rpe:'',completed:false});
export const untouched=(s:Entry)=>!s.completed&&!s.skipped&&[s.load,s.reps,s.distance,s.durationSeconds,s.rpe].every(v=>v==='');
export const countField=(m:Movement):'durationSeconds'|'distance'|'reps'=>m.durationSeconds!=null?'durationSeconds':m.distance!=null?'distance':'reps';
export const target=(m:Movement)=>[m.sets+' sets',m.reps&&m.reps+' reps',m.load&&m.load+' '+(m.loadUnit??'lb'),m.distance!=null&&m.distance+' '+(m.distanceUnit??''),m.durationSeconds!=null&&(m.durationSeconds>=900?Math.floor(m.durationSeconds/60)+' min':'30–60 sec'),m.side==='each'&&'each side',m.rpe&&'RPE '+m.rpe,m.restSeconds&&m.restSeconds!==180&&!m.name.includes('Wrist')&&'Rest '+m.restSeconds+'s'].filter(Boolean).join(' · ');
export function makeRecord(user:string,day:PlanDay):Record2 {
 return {id:crypto.randomUUID(),user_id:user,workout_snapshot:day,results:day.exercises.map(m=>({exercise:m.name,target:target(m),sets:Array.from({length:m.sets},emptyEntry),notes:''})),started_at:new Date().toISOString(),status:'paused',notes:''};
}
export const movement=(day:PlanDay,r:Record2,i:number)=>choices(day.exercises[i]).find(m=>m.name===r.results[i].exercise)??day.exercises[i];
export const allSets=(r?:Record2)=>r?.results.flatMap(x=>x.sets)??[];
// Whole-day recovery is a separate lifecycle state, not fabricated completed or skipped sets.
// Compatibility-first rollout: ship readers/locks before enabling new recovery writes.
export const DAY_RECOVERY_WRITES_ENABLED:boolean=false;
export const RECOVERY_ROLLOUT_MESSAGE='Whole-workout excuses will be enabled after all Power Builder clients are updated.';
export const isExcused=(r?:Record2)=>r?.status==='excused';
export const mayUploadRecovery=(r:Record2,enabled=DAY_RECOVERY_WRITES_ENABLED)=>!isExcused(r)||enabled;
export const isClosed=(r?:Record2)=>!!r?.completed_at||isExcused(r);
export function canExcuseDay(r?:Record2){return !isClosed(r)&&(!r||allSets(r).some(s=>!s.completed));}
export function setDayExcused(r:Record2,excused:boolean){
 if(excused?!canExcuseDay(r):!isExcused(r)||!!r.completed_at)throw new Error('Workout is not eligible for this recovery action.');
 r.status=excused?'excused':'paused';
}
export function sessionHeading(r:Record2,conflicted:boolean){
 if(conflicted)return 'SYNC CONFLICT — REVIEW REQUIRED';
 if(isExcused(r))return 'WORKOUT EXCUSED';
 if(r.completed_at)return 'SESSION COMPLETE';
 return allSets(r).some(s=>!s.completed&&!s.skipped)?'IN SESSION':'REVIEW WORKOUT';
}
export function dayCompletion(day:PlanDay,r?:Record2){
 const total=day.exercises.reduce((n,m)=>n+m.sets,0);
 const sets=allSets(r),done=sets.filter(s=>s.completed&&!s.skipped);
 const excused=isExcused(r)?Math.max(0,total-done.length):sets.filter(s=>s.skipped&&!s.completed).length;
 const exercises=day.exercises.map((m,index)=>{const result=r?.results[index],resolved=result?.sets.filter(s=>s.completed||s.skipped).length??0;return {index,name:result?.exercise??m.name,remaining:isExcused(r)?0:Math.max(0,m.sets-resolved)}});
 return {total,done,excused,remaining:Math.max(0,total-done.length-excused),exercises};
}
export function validEntry(s:Entry){return [s.load,s.distance].every(x=>x===''||(Number.isFinite(Number(x))&&Number(x)>=0))&&[s.reps,s.durationSeconds].every(x=>x===''||(/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))))&&(s.rpe===''||(Number(s.rpe)>=1&&Number(s.rpe)<=10));}
export function canComplete(s:Entry,m:Movement){return validEntry(s)&&Number(s[countField(m)])>0&&(!m.loadUnit||s.load.trim()!=='')&&!s.skipped;}
export function orderOf(r:Record2){const normal=r.results.map((_,i)=>i),custom=r.exerciseOrder;return custom?.length===normal.length&&[...custom].sort((a,b)=>a-b).every((n,i)=>n===i)?custom:normal;}
const uuid=(s?:string)=>s?.toLowerCase();
export function validateRow(row:PlanRow,user:string,day:PlanDay){
 const r=row.payload;
 if(row.user_id!==user||r?.user_id!==user||row.day_id!==day.id||r.workout_snapshot?.id!==day.id||typeof row.revision!=='string'||!Array.isArray(r.results)||r.results.length!==day.exercises.length||!r.results.every((result,i)=>typeof result.notes==='string'&&typeof result.target==='string'&&choices(day.exercises[i]).some(m=>m.name===result.exercise)&&Array.isArray(result.sets)&&result.sets.length===day.exercises[i].sets&&result.sets.every(s=>typeof s.completed==='boolean'&&[s.load,s.reps,s.distance,s.durationSeconds,s.rpe].every(v=>typeof v==='string')&&validEntry(s))))throw new Error('Unexpected eight-week workout. Local copy preserved.');
}
export function receive(local:CachedWorkout|undefined,row:PlanRow):CachedWorkout {
 const revision=uuid(row.revision)!;
 if(local?.dirty&&uuid(local.dirty)===revision)return {...local,base:revision,dirty:undefined,conflict:undefined};
 if(!local?.dirty)return {user_id:row.user_id,day_id:row.day_id,payload:row.payload,base:revision};
 if(uuid(local.base)!==revision)return {...local,conflict:row};
 return local;
}
// UUIDs are not ordered. A response may be applied only if the cached base and
// conflict still match the snapshot captured before its request.
export function samePullBase(current:CachedWorkout|undefined,observed:CachedWorkout|undefined){
 return uuid(current?.base)===uuid(observed?.base)&&uuid(current?.conflict?.revision)===uuid(observed?.conflict?.revision);
}
export function receiveIfCurrent(local:CachedWorkout|undefined,row:PlanRow,observed:CachedWorkout|undefined){
 return samePullBase(local,observed)?receive(local,row):local;
}
export function acknowledge(local:CachedWorkout,revision:string,expectedBase?:string):CachedWorkout{
 if(local.conflict||uuid(local.base)!==uuid(expectedBase))return local;
 return {...local,base:uuid(revision),dirty:uuid(local.dirty)===uuid(revision)?undefined:local.dirty};
}
export function resolveReviewed(local:CachedWorkout,review:CachedWorkout,useCloud:boolean):CachedWorkout{
 if(!local.conflict||!review.conflict||local.user_id!==review.user_id||local.day_id!==review.day_id||!samePullBase(local,review)||uuid(local.dirty)!==uuid(review.dirty)||JSON.stringify(local.payload)!==JSON.stringify(review.payload)||JSON.stringify(local.conflict.payload)!==JSON.stringify(review.conflict.payload))throw new Error('Workout conflict changed. Review both versions again.');
 return resolve(local,useCloud);
}
export function resolve(local:CachedWorkout,useCloud:boolean):CachedWorkout{
 if(!local.conflict)return local;
 const remote=local.conflict;
 return {...local,base:uuid(remote.revision),payload:useCloud?remote.payload:local.payload,dirty:useCloud?undefined:crypto.randomUUID(),conflict:undefined};
}
export function nameKey(name:string){
 const raw=name.toLowerCase().replace(/-/g,' ').replace(/ db /g,' dumbbell ');
 const aliases:Record<string,string>={'bench press':'barbell bench press','barbell bench press volume':'barbell bench press','barbell bench press (volume)':'barbell bench press','chest supported row':'chest supported dumbbell row','hack squat machine':'hack squat','farmers carry':'farmer carry','flat dumbbell press':'dumbbell chest press','cable overhead triceps extension':'overhead cable triceps extension'};
 return aliases[raw]??raw;
}
export function suggest(m:Movement,week:number,day:string,plan:Plan,records:Record<string,Record2>,user:string,logs:WorkoutLog[],nameFor:(l:WorkoutLog)=>string,perHand:(l:WorkoutLog)=>boolean):{pounds?:number;prior?:string;reason:string}{
 const empty={reason:'No comparable working set. Choose a starting load.'}; const unit=m.loadUnit; if(!user.trim()||!unit||week<1||week>8)return empty;
 const wrist=m.name.includes('Wrist'),goal=(wrist?[6,6,7,7,6,7,8,8]:[6,7,7,8,6,7,8,8])[week-1];
 const range=m.reps?.split(' ')[0].split('-').map(Number)??[], min=range[0],top=range.at(-1);
 const step=unit==='lb / hand'||m.name.startsWith('Barbell')||m.name.startsWith('Trap Bar')?5:2.5;
 if(week===5)return {reason:'Deload · choose a lighter weight at RPE 6.'};
 const validReps=(s:Entry)=>/^\d+$/.test(s.reps)&&Number.isSafeInteger(Number(s.reps));
 const validRPE=(s:Entry)=>s.rpe.trim()!==''&&Number(s.rpe)>=1&&Number(s.rpe)<=10;
 const validDistance=(s:Entry)=>s.distance.trim()!==''&&Number.isFinite(Number(s.distance))&&Number(s.distance)>=0;
 let deloadPrior:string|undefined;
 for(const w of [...plan.weeks].reverse().filter(w=>w.week<week)){
  const d=w.workouts.find(x=>x.day===day); const r=d&&records[d.id]; if(!d||!r||r.user_id!==user)continue;
  const index=d.exercises.findIndex((x,index)=>choices(x).some(a=>a.name===m.name)&&r.results[index]?.exercise===m.name);
  const result=r.results[index];const completed=result?.sets.filter(s=>s.completed&&!s.skipped)??[];
  const last=completed.at(-1);if(!last||!result)continue;
  const load=Number(last.load);
  const usableLoad=last.load.trim()!==''&&Number.isFinite(load)&&load>0;
  const prior='Week '+w.week+' · '+(usableLoad?load+' '+unit+' × '+(m.distance!=null?last.distance+' yd':last.reps):'last completed set has no usable positive load');
  const hold=(reason:string)=>({pounds:load,prior,reason});
  // Recovery evidence must be inspected even on distance movements and during a deload.
  if(completed.some(s=>validRPE(s)&&Number(s.rpe)===10))return {prior,reason:'Review a lower weight before repeating this set.'};
  if(m.distance!=null&&completed.some(s=>validDistance(s)&&Number(s.distance)<m.distance!))return {prior,reason:'Previous carry was shorter than prescribed. Review the load before repeating the prescribed distance.'};
  if(m.distance==null&&min&&completed.some(s=>validReps(s)&&Number(s.reps)<min))return {prior,reason:'Review a lower weight before repeating this set.'};
  if(!usableLoad)return {prior,reason:'The latest completed set has no usable positive load. Choose a load manually.'};
  if(m.distance!=null&&!completed.every(validDistance))return {prior,reason:'Review the recorded carry distance before choosing a load.'};
  if(w.week===5){
   if(completed.some(s=>validRPE(s)&&Number(s.rpe)>8))return {prior,reason:'High effort during deload. Review a lower weight before resuming progression.'};
   // A normal deload does not replace the non-deload working baseline.
   deloadPrior=prior;continue;
  }
  if(w.week!==week-1)return hold('Returning after a training break or deload. Repeat the previous load and reassess.');
  const expected=d.exercises[index].sets;
  if(isExcused(r)||!r.completed_at||result.sets.length!==expected||completed.length!==expected)return hold('Previous session was incomplete or excused. Repeat the previous load and reassess.');
  if(m.distance!=null)return hold('Previous carry met the prescribed distance. Adjust for effort.');
  if(!min||!top)return hold('Repeat the previous load and check effort.');
  if(!completed.every(s=>validReps(s)&&validRPE(s)&&Number.isFinite(Number(s.load))&&Number(s.load)>0))return hold('Repeat the previous load and check effort.');
  const ready=wrist?completed.every(s=>Number(s.reps)>=20&&Number(s.rpe)<=(w.week<=4?7:8)):Number(last.reps)>=top&&completed.every(s=>Number(s.rpe)<=8);
  if(ready&&(wrist||step===2.5))return {prior,reason:'Use the smallest available increase if controlled.'};
  return {pounds:ready?load+step:load,prior,reason:ready?'Top reps reached. Increase 5 lb.':'Hold weight and build reps.'};
 }
 if(deloadPrior)return {prior:deloadPrior,reason:'No non-deload working baseline. Choose a load manually before resuming progression.'};
 const matches=logs.filter(l=>l.user_id===user&&l.done&&!l.skipped&&!l.deleted_at&&!/warmup|floor-press|max-test/.test(l.exercise_id)&&l.set_number>0&&l.weight!=null&&Number.isFinite(l.weight)&&l.weight>0&&l.weight<=3000&&l.reps!=null&&l.reps>0&&perHand(l)===(unit==='lb / hand')&&nameKey(nameFor(l))===nameKey(m.name)&&(m.distance!=null||l.reps<=20));
 matches.sort((a,b)=>(b.completed_at??b.updated_at).localeCompare(a.completed_at??a.updated_at)||b.set_number-a.set_number);
 const row=matches[0];if(!row||row.weight==null||row.reps==null)return empty;
 const prior='10-week · '+row.weight+' '+unit+' × '+row.reps+(m.distance==null?'':' yd')+(row.rpe==null?'':' · RPE '+row.rpe);
 if(m.distance!=null){
  if(row.rpe===10)return {prior,reason:'Review a lower weight before repeating this set.'};
  if(row.reps<m.distance)return {prior,reason:'Previous carry was shorter than prescribed. Review the load before repeating the prescribed distance.'};
  if(row.reps!==m.distance)return {prior,reason:'Previous carry distance differs from the prescribed distance. Choose a load manually.'};
  return {pounds:row.weight,prior,reason:'Same carry and distance. Adjust for effort.'};
 }
 if(!top)return empty;
 const reserve=Math.min(4,Math.max(0,10-(row.rpe??10)));
 const start=Math.floor(Math.min(row.weight,row.weight*(30+row.reps+reserve)/(30+top+10-goal))/step)*step;
 return {pounds:start>0?start:undefined,prior,reason:'Starting estimate for '+top+' reps at RPE '+goal+'.'+(row.rpe==null?' Prior RPE missing.':'')+' Adjust to available weights.'};
}
