import type {WorkoutLog} from './types';
import type {SharedCatalog,CatalogExercise} from './catalog-client.mjs';
export interface Movement {id:string;name:string;sets:number;reps?:string;notes?:string;loadUnit?:string;distanceUnit?:string;side?:string;load?:number;rpe?:number;distance?:number;durationSeconds?:number;restSeconds?:number;options?:Movement[];catalogRelease?:string;catalogTracking?:string;catalogLoadBasis?:string;catalogCategory?:string}
export interface PlanDay {id:string;day:string;name:string;guide?:string;category?:string;exercises:Movement[]}
export interface Plan {name:string;weeks:{week:number;workouts:PlanDay[]}[]}
export interface Entry {load:string;reps:string;distance:string;durationSeconds:string;rpe:string;completed:boolean;skipped?:boolean}
export interface Result {exercise:string;target:string;sets:Entry[];notes:string;catalogMovement?:Movement}
export interface Record2 {id:string;user_id:string;workout_snapshot:PlanDay;results:Result[];exerciseOrder?:number[];started_at:string;completed_at?:string;status:string;notes:string}
export interface PlanRow {user_id:string;day_id:string;revision:string;payload:Record2}
export interface CachedWorkout {user_id:string;day_id:string;payload:Record2;base?:string;dirty?:string;conflict?:PlanRow}
export const choices=(m:Movement)=>[m,...(m.options??[])];
export const emptyEntry=():Entry=>({load:'',reps:'',distance:'',durationSeconds:'',rpe:'',completed:false});
export const untouched=(s:Entry)=>!s.completed&&!s.skipped&&[s.load,s.reps,s.distance,s.durationSeconds,s.rpe].every(v=>v==='');
export const countField=(m:Movement):'durationSeconds'|'distance'|'reps'=>m.durationSeconds!=null?'durationSeconds':m.distance!=null?'distance':'reps';
export const target=(m:Movement)=>[m.sets+' sets',m.reps&&m.reps+' reps',m.load&&m.load+' '+(m.loadUnit??'lb'),m.distance!=null&&m.distance+' '+(m.distanceUnit??''),m.durationSeconds!=null&&(m.catalogRelease?m.durationSeconds+' sec':m.durationSeconds>=900?Math.floor(m.durationSeconds/60)+' min':'30–60 sec'),m.side==='each'&&'each side',m.rpe&&'RPE '+m.rpe,m.restSeconds&&m.restSeconds!==180&&!m.name.includes('Wrist')&&'Rest '+m.restSeconds+'s'].filter(Boolean).join(' · ');
export function makeRecord(user:string,day:PlanDay):Record2 {
 return {id:crypto.randomUUID(),user_id:user,workout_snapshot:day,results:day.exercises.map(m=>({exercise:m.name,target:target(m),sets:Array.from({length:m.sets},emptyEntry),notes:''})),started_at:new Date().toISOString(),status:'paused',notes:''};
}
export const movement=(day:PlanDay,r:Record2,i:number)=>r.results[i].catalogMovement??choices(day.exercises[i]).find(m=>m.name===r.results[i].exercise)??day.exercises[i];
// Only logging conventions represented without guessing in the existing eight-week set editor.
const loadBasisUnits:Record<string,string>={
 'Total bar + plates':'lb','Per dumbbell / per hand':'lb / hand',
 'Displayed stack load per active stack; record station':'lb',
 'Displayed machine load; record machine and settings':'lb',
 'Added plate weight; record machine/bar tare separately':'lb','Added plate weight; record setup':'lb',
 'Total implement + plates':'lb','Per hand / implement; record count and distance':'lb / hand'
};
const isCardio=(base:Movement)=>/stair stepper|exercise bike|stationary cycl|treadmill|elliptical|rowing machine|recumbent bike/i.test(base.name);
export function catalogEligible(base:Movement,e:CatalogExercise){
 if(!['ready','manual'].includes(e.status))return false;
 const mode=countField(base);
 if(mode==='reps')return e.category!=='cardio'&&(e.tracking==='reps'&&e.load_basis==='No external load by default'||e.tracking==='load_reps'&&!!loadBasisUnits[e.load_basis]);
 if(mode==='distance')return e.tracking==='load_distance'&&e.distance_unit==='yd'&&!!loadBasisUnits[e.load_basis];
 return e.tracking==='duration'&&e.load_basis==='No external load by default'&&(e.category==='cardio')===isCardio(base);
}
// Shared by the picker and regression tests: equipment is a filter, never an exclusion based on the current movement.
export function catalogPickerResults(catalog:SharedCatalog,base:Movement,current:Movement,query='',equipment='',muscle=''){
 const source=catalog.resolve(current.catalogRelease?current.id:current.name);
 const builtIn=new Set(choices(base).map(m=>catalog.resolve(m.name)?.id));
 const eligible=catalog.browsePB2('').filter(e=>catalogEligible(base,e)&&e.id!==source?.id&&!builtIn.has(e.id));
 const equipmentOptions=[...new Set(eligible.map(e=>e.equipment))].sort();
 const muscleOptions=[...new Set(eligible.flatMap(e=>e.primary))].sort();
 const queryIDs=new Set(catalog.browsePB2(query).map(e=>e.id));
 const matches=eligible.filter(e=>queryIDs.has(e.id)&&(!equipment||e.equipment===equipment)&&(!muscle||e.primary.includes(muscle)||e.secondary.includes(muscle)));
 return {source,eligible,equipmentOptions,muscleOptions,matches};
}
export interface CatalogPrescription {reps?:string;distance?:number;durationSeconds?:number;rpe?:number;side?:string}
const validReps=(s:unknown)=>typeof s==='string'&&/^([1-9]\d{0,2})(-([1-9]\d{0,2}))?$/.test(s)&&s.split('-').map(Number).every(n=>n<=100)&&Number(s.split('-')[0])<=Number(s.split('-').at(-1));
export function validCatalogMovement(base:Movement,m:Movement){
 if(typeof m.id!=='string'||!/^pb-[a-z0-9-]+$/.test(m.id)||typeof m.name!=='string'||!m.name.trim()||m.name.length>200||choices(base).some(x=>x.name===m.name)||
    typeof m.catalogRelease!=='string'||!/^v[0-9]+\.[0-9]+(?:\.[0-9]+)?$/.test(m.catalogRelease)||
    !m.catalogTracking||!m.catalogLoadBasis||!m.catalogCategory||m.sets!==base.sets||m.options!=null||m.load!=null||m.notes!=null||
    m.restSeconds!==base.restSeconds||!Number.isFinite(m.rpe)||m.rpe!<1||m.rpe!>10||!['each','both'].includes(m.side??'both'))return false;
 const e={tracking:m.catalogTracking,load_basis:m.catalogLoadBasis,category:m.catalogCategory,distance_unit:m.distanceUnit??null,status:'ready'} as CatalogExercise;
 if(!catalogEligible(base,e))return false;
 const mode=countField(base),unit=loadBasisUnits[m.catalogLoadBasis];
 if(mode==='reps')return validReps(m.reps)&&m.distance==null&&m.distanceUnit==null&&m.durationSeconds==null&&(m.catalogTracking==='load_reps'?m.loadUnit===unit:m.loadUnit==null);
 if(mode==='distance')return m.reps==null&&m.durationSeconds==null&&m.distanceUnit==='yd'&&Number.isInteger(m.distance)&&m.distance!>0&&m.distance!<=10000&&m.loadUnit===unit;
 return m.reps==null&&m.distance==null&&m.distanceUnit==null&&m.loadUnit==null&&Number.isInteger(m.durationSeconds)&&m.durationSeconds!>0&&m.durationSeconds!<=7200;
}
export function makeCatalogMovement(base:Movement,e:CatalogExercise,release:string,p:CatalogPrescription):Movement{
 if(!catalogEligible(base,e))throw Error('This exercise cannot be logged in this program slot.');
 const m:Movement={id:e.id,name:e.name,sets:base.sets,catalogRelease:release,catalogTracking:e.tracking,catalogLoadBasis:e.load_basis,catalogCategory:e.category,restSeconds:base.restSeconds,rpe:p.rpe,side:p.side==='each'?'each':'both'};
 if(e.tracking==='reps'||e.tracking==='load_reps')m.reps=p.reps?.trim();
 if(e.tracking==='load_reps'||e.tracking==='load_distance')m.loadUnit=loadBasisUnits[e.load_basis];
 if(e.tracking==='load_distance'){m.distance=p.distance;m.distanceUnit='yd'}
 if(e.tracking==='duration')m.durationSeconds=p.durationSeconds;
 if(!validCatalogMovement(base,m))throw Error('Enter valid reps, duration or distance and RPE before applying.');
 return m;
}
export function replaceMovement(day:PlanDay,r:Record2,i:number,m:Movement){
 const result=r.results[i],base=day.exercises[i];
 if(!result||!base||r.completed_at||!result.sets.every(untouched))throw Error('Change exercise before entering set data.');
 const custom=!!m.catalogRelease;
 if(custom?!validCatalogMovement(base,m):!choices(base).some(x=>x.id===m.id&&x.name===m.name))throw Error('Invalid program exercise.');
 r.results[i]={exercise:m.name,target:target(m),sets:result.sets,notes:result.notes,...(custom?{catalogMovement:m}:{})};
}
export const allSets=(r?:Record2)=>r?.results.flatMap(x=>x.sets)??[];
export function validEntry(s:Entry){return [s.load,s.distance].every(x=>x===''||(Number.isFinite(Number(x))&&Number(x)>=0))&&[s.reps,s.durationSeconds].every(x=>x===''||(/^\d+$/.test(x)&&Number.isSafeInteger(Number(x))))&&(s.rpe===''||(Number(s.rpe)>=1&&Number(s.rpe)<=10));}
export function canComplete(s:Entry,m:Movement){return validEntry(s)&&Number(s[countField(m)])>0&&(!m.loadUnit||s.load.trim()!=='')&&!s.skipped;}
export function orderOf(r:Record2){const normal=r.results.map((_,i)=>i),custom=r.exerciseOrder;return custom?.length===normal.length&&[...custom].sort((a,b)=>a-b).every((n,i)=>n===i)?custom:normal;}
const uuid=(s?:string)=>s?.toLowerCase();
export function validateRow(row:PlanRow,user:string,day:PlanDay){
 const r=row.payload;
 if(row.user_id!==user||r?.user_id!==user||row.day_id!==day.id||r.workout_snapshot?.id!==day.id||typeof row.revision!=='string'||!Array.isArray(r.results)||r.results.length!==day.exercises.length||!r.results.every((result,i)=>typeof result.notes==='string'&&typeof result.target==='string'&&(result.catalogMovement?validCatalogMovement(day.exercises[i],result.catalogMovement)&&result.catalogMovement.name===result.exercise:choices(day.exercises[i]).some(m=>m.name===result.exercise))&&Array.isArray(result.sets)&&result.sets.length===day.exercises[i].sets&&result.sets.every(s=>typeof s.completed==='boolean'&&[s.load,s.reps,s.distance,s.durationSeconds,s.rpe].every(v=>typeof v==='string')&&validEntry(s))))throw new Error('Unexpected eight-week workout. Local copy preserved.');
}
export function receive(local:CachedWorkout|undefined,row:PlanRow):CachedWorkout {
 const revision=uuid(row.revision)!;
 if(local?.dirty&&uuid(local.dirty)===revision)return {...local,base:revision,dirty:undefined,conflict:undefined};
 if(!local?.dirty)return {user_id:row.user_id,day_id:row.day_id,payload:row.payload,base:revision};
 if(uuid(local.base)!==revision)return {...local,conflict:row};
 return local;
}
export function acknowledge(local:CachedWorkout,revision:string):CachedWorkout{
 return {...local,base:uuid(revision),dirty:uuid(local.dirty)===uuid(revision)?undefined:local.dirty};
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
 const empty={reason:'No comparable working set. Choose a starting load.'}; const unit=m.loadUnit; if(!unit||week<1||week>8)return empty;
 const wrist=m.name.includes('Wrist'),goal=(wrist?[6,6,7,7,6,7,8,8]:[6,7,7,8,6,7,8,8])[week-1];
 const range=m.reps?.split(' ')[0].split('-').map(Number)??[], min=range[0],top=range.at(-1);
 const step=unit==='lb / hand'||m.name.startsWith('Barbell')||m.name.startsWith('Trap Bar')?5:2.5;
 if(week===5)return {reason:'Deload · choose a lighter weight at RPE 6.'};
 for(const w of [...plan.weeks].reverse().filter(w=>w.week<week&&w.week!==5)){
  const d=w.workouts.find(x=>x.day===day); const r=d&&records[d.id]; if(!r||r.user_id!==user||!r.completed_at)continue;
  const result=r.results.find(x=>x.exercise===m.name&&(m.catalogRelease?x.catalogMovement?.id===m.id&&x.catalogMovement?.catalogLoadBasis===m.catalogLoadBasis&&x.catalogMovement?.catalogTracking===m.catalogTracking&&x.catalogMovement?.loadUnit===unit&&x.catalogMovement?.distance===m.distance&&x.catalogMovement?.side===m.side:!x.catalogMovement));const last=result&&[...result.sets].reverse().find(s=>s.completed&&!s.skipped);const load=Number(last?.load);if(!last||!result||!Number.isFinite(load)||load<=0)continue;
  const prior='Week '+w.week+' · '+load+' '+unit+' × '+(m.distance!=null?last.distance+' yd':last.reps);
  if(!last.rpe||!last.reps||!min||!top)return {pounds:load,prior,reason:'Repeat the previous load and check effort.'};
  const effort=Number(last.rpe),count=Number(last.reps);
  if(effort>=10||count<min)return {prior,reason:'Review a lower weight before repeating this set.'};
  const ready=wrist?result.sets.every(s=>s.completed&&Number(s.reps)>=20&&s.rpe!==''&&Number(s.rpe)<=(w.week<=4?7:8)):count>=top&&effort<=8;
  if(ready&&(wrist||step===2.5))return {prior,reason:'Use the smallest available increase if controlled.'};
  return {pounds:ready?load+step:load,prior,reason:ready?'Top reps reached. Increase 5 lb.':'Hold weight and build reps.'};
 }
 if(m.catalogRelease)return empty; // No ambiguous transfer from legacy identities.
 const matches=logs.filter(l=>l.user_id===user&&l.done&&!l.skipped&&!l.deleted_at&&!/warmup|floor-press|max-test/.test(l.exercise_id)&&l.set_number>0&&l.weight!=null&&Number.isFinite(l.weight)&&l.weight>0&&l.weight<=3000&&l.reps!=null&&l.reps>0&&perHand(l)===(unit==='lb / hand')&&nameKey(nameFor(l))===nameKey(m.name)&&(m.distance==null?l.reps<=20:l.reps===m.distance));
 matches.sort((a,b)=>(b.completed_at??b.updated_at).localeCompare(a.completed_at??a.updated_at)||b.set_number-a.set_number);
 const row=matches[0];if(!row||row.weight==null||row.reps==null)return empty;
 const prior='10-week · '+row.weight+' '+unit+' × '+row.reps+(m.distance==null?'':' yd')+(row.rpe==null?'':' · RPE '+row.rpe);
 if(m.distance!=null)return {pounds:row.weight,prior,reason:'Same carry and distance. Adjust for effort.'};
 if(!top)return empty;
 const reserve=Math.min(4,Math.max(0,10-(row.rpe??10)));
 const start=Math.floor(Math.min(row.weight,row.weight*(30+row.reps+reserve)/(30+top+10-goal))/step)*step;
 return {pounds:start>0?start:undefined,prior,reason:'Starting estimate for '+top+' reps at RPE '+goal+'.'+(row.rpe==null?' Prior RPE missing.':'')+' Adjust to available weights.'};
}

