import React,{useState} from 'react';
import {RPEPicker} from './RPEPicker';
import {weeklyCompletion,type WeeklySet} from './weeklyCompletion';
import type {DayName,WorkoutLog,ExerciseSubstitution,WorkoutPatch} from './types';
import {recommendWeight} from './recommendations';
import {primaryBodyPart} from './bodyParts';
import {warmupSchedule} from './warmupSchedule';
import {program} from './program';
import {isFarmerCarry} from './loadConvention';
type Props={week:number;day:DayName;userId:string;logs:WorkoutLog[];choices:ExerciseSubstitution[];save:(set:WeeklySet,patch:WorkoutPatch)=>Promise<void>};
const label=(d:string)=>'Day '+(['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].indexOf(d)+1);
const compound=(s:WeeklySet)=>/bench|squat|deadlift|romanian/i.test(s.exercise.name);
export function WeeklyCompletionScreen({initialWeek,initialDay,...props}:Omit<Props,'week'|'day'>&{initialWeek:number;initialDay:DayName}){
 const [week,setWeek]=useState(initialWeek),[day,setDay]=useState(initialDay);
 const workouts=program[week-1]?.workouts??[];
 const selectedDay=workouts.some(w=>w.day===day)?day:workouts[0]?.day??day;
 return <><section className="exercise weekly-selectors"><label>Week<select value={week} onChange={e=>setWeek(Number(e.target.value))}>{program.map(w=><option key={w.week} value={w.week}>Week {w.week}</option>)}</select></label><label>Current training day<select value={selectedDay} onChange={e=>setDay(e.target.value as DayName)}>{workouts.map(w=><option key={w.day} value={w.day}>{label(w.day)} · {w.day}</option>)}</select></label><small>The training day filters catch-up sets from earlier days.</small></section><WeeklyCompletion key={week+':'+selectedDay} {...props} week={week} day={selectedDay}/></>;
}
export default function WeeklyCompletion({week,day,userId,logs,choices,save}:Props){
 const summary=weeklyCompletion(week,day,userId,logs,choices);
 const [selected,setSelected]=useState<string[]>([]),[mode,setMode]=useState(false),[minutes,setMinutes]=useState(15);
 const available=summary.open.filter(s=>s.day!==day&&!logs.some(r=>r.id===s.key&&r.deleted_at));
 const chosen=available.filter(s=>selected.includes(s.key));
 const dayOrder=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const nearbyParts=new Set(summary.sets.filter(s=>Math.abs(dayOrder.indexOf(s.day)-dayOrder.indexOf(day))<=1).map(s=>primaryBodyPart(s.exercise.id)));
 const suggest=()=>setSelected(available.filter(s=>!compound(s)&&!nearbyParts.has(primaryBodyPart(s.exercise.id))).slice(0,Math.floor(minutes/3)).map(s=>s.key));
 const own=logs.filter(r=>r.user_id===userId);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[selectedDays,setSelectedDays]=useState<DayName[]>([]);
 const warmups=(d:DayName):WeeklySet[]=>{const original=program[week-1]?.workouts.find(w=>w.day===d)?.exercises[0];const active=summary.sets.find(s=>s.day===d&&s.exercise.id===original?.id)?.exercise; if(!original||(!active&&original.sets>0))return [];return (warmupSchedule[week-1]?.[d]??[]).map(([weight,reps],i)=>{const exercise={...original,id:original.id+'-warmup',target:weight,reps:String(reps)};const key=[userId,week,d,exercise.id,i+1].join(':');const row=own.find(r=>r.id===key&&!r.deleted_at);return {key,week,day:d,exercise,setNumber:i+1,status:row?.done?'completed':row?.skipped?'skipped':'open'};});};
 async function excuse(rows:WeeklySet[]){setBusy(true);setError('');try{for(const s of rows.filter(s=>s.status!=='completed'&&s.status!=='skipped'&&!logs.some(r=>r.id===s.key&&r.deleted_at)))await save(s,{skipped:true,done:false});}catch(e){setError(String(e))}finally{setBusy(false)}}
 return <section className="exercise"><h3>Week {week} · Training completion</h3><h2>{summary.planned?summary.percent+'%':'Excused / rest'}</h2><progress max={Math.max(1,summary.planned)} value={summary.completed}/><p>{summary.completed} / {summary.planned} working sets · {summary.remaining} remaining · {summary.skipped.length} excused</p>
 {Array.from(new Set(summary.sets.map(s=>s.day))).map(d=>{const rows=summary.sets.filter(s=>s.day===d&&s.status!=='skipped');return <div key={d}>{label(d)}: {rows.filter(s=>s.status==='completed').length}/{rows.length} <progress max={Math.max(1,rows.length)} value={rows.filter(s=>s.status==='completed').length}/> <button disabled={busy||![...rows,...warmups(d)].some(s=>s.status!=='completed'&&s.status!=='skipped')} onClick={()=>void excuse([...rows,...warmups(d)])}>Excuse remaining day</button></div>})}
 <details><summary>Travel / recovery · multiple days</summary>{Array.from(new Set(summary.sets.map(s=>s.day))).map(d=><label key={d} style={{display:'block'}}><input type="checkbox" checked={selectedDays.includes(d)} onChange={e=>setSelectedDays(v=>e.target.checked?[...v,d]:v.filter(x=>x!==d))}/> {label(d)} · {d}</label>)}<button disabled={busy||!selectedDays.length} onClick={()=>void excuse([...summary.sets.filter(s=>selectedDays.includes(s.day)),...selectedDays.flatMap(warmups)])}>Excuse selected days</button></details>
 <details><summary>Excuse sets or exercises</summary>{summary.sets.filter(s=>s.day===day&&s.status!=='completed'&&s.status!=='skipped').map(s=><div key={s.key}>{s.exercise.name} · Set {s.setNumber} <button disabled={busy} onClick={()=>void excuse([s])}>Excuse set</button>{s.setNumber===Math.min(...summary.sets.filter(x=>x.day===day&&x.exercise.id===s.exercise.id&&x.status!=='completed'&&x.status!=='skipped').map(x=>x.setNumber))&&<button disabled={busy} onClick={()=>void excuse([...summary.sets.filter(x=>x.day===day&&x.exercise.id===s.exercise.id),...warmups(day).filter(x=>x.exercise.id===s.exercise.id+'-warmup')])}>Excuse exercise</button>}</div>)}</details>{error&&<p role="alert">{error}</p>}
 <details open={mode||undefined}><summary>Catch-up sets · {available.length} from earlier days</summary><p>{summary.future.length} future sets are not overdue. {summary.skipped.length} intentionally skipped. Catch-up work keeps its original workout assignment.</p>
 <label>Available minutes <input type="number" min="0" max="120" value={minutes} onChange={e=>setMinutes(Math.max(0,Math.min(120,Number(e.target.value))))}/></label><button onClick={suggest}>Suggest accessory sets</button>
 <p>Estimate: {chosen.reduce((n,s)=>n+(compound(s)?5:3),0)} minutes, excluding setup/warm-up. Suggestions exclude heavy lifts and muscle groups scheduled within one day. Check recovery before adding any sets.</p>
 {!mode&&available.map(s=><label key={s.key} style={{display:'block'}}><input type="checkbox" checked={selected.includes(s.key)} onChange={e=>setSelected(v=>e.target.checked?[...v,s.key]:v.filter(k=>k!==s.key))}/> {label(s.day)} · {s.exercise.name} · Set {s.setNumber}</label>)}
 {!mode&&summary.skipped.map(s=><div key={s.key}>{label(s.day)} · {s.exercise.name} · Set {s.setNumber} — skipped <button onClick={()=>void save(s,{skipped:false,done:false}).catch(e=>alert(String(e)))}>Reopen</button></div>)}<button disabled={!chosen.length&&!mode} onClick={()=>setMode(!mode)}>{mode?'Return to selection':'Start catch-up workout'}</button>
 {mode&&chosen.map(s=><CatchUpSet key={s.key} set={s} userId={userId} logs={own} today={day} save={save}/>)}
 {mode&&!chosen.length&&<p>No selected open sets remain.</p>}</details></section>;
}
function CatchUpSet({set:s,userId,logs,today,save}:{set:WeeklySet;userId:string;logs:WorkoutLog[];today:DayName;save:Props['save']}){
 const row=logs.find(r=>r.id===s.key);
 const guidance=recommendWeight(s.week,today,s.exercise,logs,userId);
 const [weight,setWeight]=useState(String(row?.weight??s.exercise.target??guidance.weight??'')),[reps,setReps]=useState(String(row?.reps??(isFarmerCarry(s.exercise.id)?50:/^\d+$/.test(s.exercise.reps)?s.exercise.reps:''))),[rpe,setRpe]=useState(String(row?.rpe??'')),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 return <div className="exercise"><b>{s.exercise.name} · {label(s.day)} · Set {s.setNumber}</b><p>Prescribed {s.exercise.reps} · {guidance.weight??'Choose'} lb guidance</p><label>Weight (lb)<input type="number" value={weight} onChange={e=>setWeight(e.target.value)}/></label><label>{isFarmerCarry(s.exercise.id)?'Yards':'Actual count'}<input type="number" value={reps} onChange={e=>setReps(e.target.value)}/></label><RPEPicker value={rpe} onChange={setRpe} disabled={busy}/><button disabled={busy||weight===''||reps===''} onClick={async()=>{setBusy(true);try{await save(s,{weight:Number(weight),reps:Number(reps),rpe:rpe===''?null:Number(rpe),done:true})}catch(e){setError(String(e))}finally{setBusy(false)}}}>Complete original set</button><button disabled={busy} onClick={async()=>{setBusy(true);try{await save(s,{skipped:true,done:false})}catch(e){setError(String(e))}finally{setBusy(false)}}}>Skip intentionally</button>{error&&<p role="alert">{error}</p>}</div>;
}
export function WeeklyAdherence({userId,logs,choices}:{userId:string;logs:WorkoutLog[];choices:ExerciseSubstitution[]}){
 const latest=Math.max(0,...logs.filter(r=>r.user_id===userId&&(r.done||r.skipped)&&!r.deleted_at).map(r=>r.week));
 return <section className="exercise"><h3>Weekly training adherence</h3>{Array.from({length:latest},(_,i)=>{const s=weeklyCompletion(i+1,'Saturday',userId,logs,choices);return <div key={i}>Week {i+1}: {s.planned?s.percent+'%':'Excused / rest'} ({s.completed}/{s.planned}) {s.planned>0&&<progress max={100} value={s.percent}/>}</div>})}</section>;
}
