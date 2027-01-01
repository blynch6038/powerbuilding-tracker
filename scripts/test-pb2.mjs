import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const model=process.env.PB2_LOCAL?await import('../src/pb2Model.ts'):await (async()=>{
 const {build}=await import('esbuild');
 const output=await build({entryPoints:['src/pb2Model.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
})();
const {makeRecord,validateRow,receive,receiveIfCurrent,acknowledge,resolve,resolveReviewed,canComplete,emptyEntry,untouched,suggest,orderOf,allSets}=model;
const plan=JSON.parse(readFileSync(new URL('../src/EightWeekPlan.json',import.meta.url)));
const days=plan.weeks.flatMap(w=>w.workouts);
assert.deepEqual(plan.weeks.map(w=>w.week),[1,2,3,4,5,6,7,8]);
assert.equal(days.length,40);assert.equal(new Set(days.map(d=>d.id)).size,40);
for(const w of plan.weeks)assert.deepEqual(w.workouts.map(d=>d.day),['Monday','Tuesday','Wednesday','Thursday','Saturday']);
for(const day of days)for(const m of day.exercises)for(const alt of m.options??[])assert.equal(alt.sets,m.sets);
const user='abc',day=days[0],r=makeRecord(user,day);
const base='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',revision='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const row={user_id:user,day_id:day.id,revision:base.toUpperCase(),payload:r};
validateRow(row,user,day);
assert.throws(()=>validateRow(row,'other',day));
assert.throws(()=>validateRow({...row,payload:{...r,results:[]}},user,day));
let local=receive(undefined,row);assert.equal(local.base,base);
assert.equal(local.payload,r);
local={...local,dirty:revision,payload:{...r,notes:'local'}};
assert.equal(receive(local,row).dirty,revision);
const conflict=receive(local,{...row,revision:'cccccccc-cccc-cccc-cccc-cccccccccccc'});
assert.ok(conflict.conflict);assert.equal(conflict.payload.notes,'local');
assert.equal(resolve(conflict,true).payload.notes,'');
assert.equal(resolve(conflict,false).payload.notes,'local');
assert.ok(resolve(conflict,false).dirty);
assert.equal(acknowledge(local,base,base).dirty,revision);
assert.equal(acknowledge(local,revision.toUpperCase(),base).dirty,undefined);
assert.equal(receive(local,{...row,revision:revision.toUpperCase()}).dirty,undefined);
// A delayed pull/ACK from another tab must not regress a newer base or conflict.
const cleanBefore=receive(undefined,row);
const cleanAfter={...cleanBefore,base:revision,payload:{...r,notes:'newer'}};
assert.deepEqual(receiveIfCurrent(cleanAfter,row,cleanBefore),cleanAfter);
assert.deepEqual(acknowledge(cleanAfter,base,base),cleanAfter);
assert.deepEqual(acknowledge(conflict,revision,base),conflict);
const changedConflict={...conflict,conflict:{...conflict.conflict,revision:'dddddddd-dddd-dddd-dddd-dddddddddddd'}};
assert.throws(()=>resolveReviewed(changedConflict,conflict,true),/changed/);
assert.throws(()=>resolveReviewed({...conflict,dirty:crypto.randomUUID()},conflict,false),/changed/);
assert.equal(resolveReviewed(conflict,conflict,false).payload.notes,'local');
console.log('Phase 2A PB2 hardening passed: stale pulls, ACKs, and stale review rejection.');
assert.equal(untouched(emptyEntry()),true);
const m=day.exercises[0];assert.equal(canComplete({...emptyEntry(),reps:'8'},m),false);
assert.equal(canComplete({...emptyEntry(),load:'155',reps:'8',rpe:'7.5'},m),true);
assert.equal(canComplete({...emptyEntry(),load:'155',reps:'8',skipped:true},m),false);
assert.equal(canComplete({...emptyEntry(),load:'155',reps:'8.5'},m),false);
assert.deepEqual(orderOf({...r,exerciseOrder:[0,0]}),r.results.map((_,i)=>i));
assert.equal(allSets(r).length,day.exercises.reduce((n,m)=>n+m.sets,0));
const prior={id:'a',user_id:user,week:10,day:'Monday',exercise_id:'barbell-bench-press',set_number:3,weight:155,reps:8,rpe:8,done:true,updated_at:'2026-12-20',deleted_at:null,dirty:0};
const name=()=>m.name,hand=()=>false;
assert.equal(suggest(m,1,'Monday',plan,{},user,[prior],name,hand).pounds,140);
assert.equal(suggest(m,1,'Monday',plan,{},'other',[prior],name,hand).pounds,undefined);
assert.equal(suggest(m,5,'Monday',plan,{},user,[prior],name,hand).pounds,undefined);
r.completed_at='2026-12-22';r.results[0].sets[0]={...emptyEntry(),load:'155',reps:'8',rpe:'7',completed:true};
r.results[0].sets[2]={...emptyEntry(),load:'155',reps:'10',rpe:'8',completed:true};
assert.equal(suggest(m,2,'Monday',plan,{[day.id]:r},user,[],name,hand).pounds,155);
r.results[0].sets[2].rpe='10';assert.equal(suggest(m,2,'Monday',plan,{[day.id]:r},user,[],name,hand).pounds,undefined);
console.log('PB2 plan, payload, account isolation, revision conflicts, actual sets and guidance contracts passed.');

for(const f of JSON.parse(readFileSync(new URL('./pb2-recovery-fixtures.json',import.meta.url),'utf8'))){
 const dayName=f.day??'Monday';
 const findDay=week=>plan.weeks[week-1].workouts.find(d=>d.day===dayName);
 const currentDay=findDay(f.week);
 const movementName=f.movement??currentDay.exercises[0].name;
 const current=currentDay.exercises.flatMap(m=>[m,...(m.options??[])]).find(m=>m.name===movementName);
 const records={};
 for(const history of [{week:f.priorWeek,finished:f.finished,sets:f.sets,owner:f.owner},...(f.additional??[])]){
  const priorDay=findDay(history.week);
  const idx=priorDay.exercises.findIndex(m=>[m,...(m.options??[])].some(x=>x.name===movementName));
  const record=makeRecord(history.owner??user,priorDay);record.results[idx].exercise=movementName;record.results[idx].sets=history.sets;
  if(history.finished)record.completed_at='2026-12-22';records[priorDay.id]=record;
 }
 const result=suggest(current,f.week,dayName,plan,records,user,[],name,hand);
 assert.equal(result.pounds??null,f.expected,f.name);assert.equal(result.reason,f.reason,f.name);
}
assert.equal(suggest(m,1,'Monday',plan,{},'', [{...prior,user_id:''}],name,hand).pounds,undefined);
console.log('Shared PB2 recovery fixtures passed.');

// Ten-week carry history must also honor maximal effort and changed distance, not select a stale exact-distance row.
const carry=plan.weeks[0].workouts.find(d=>d.day==='Thursday').exercises.find(m=>m.name==='Suitcase Carry').options.find(m=>m.name==='Farmers Carry');
const carryRow={...prior,exercise_id:'farmer-carry',weight:50,reps:50,rpe:7};
const carryAdvice=rows=>suggest(carry,1,'Thursday',plan,{},user,rows,()=>'Farmer Carry',()=>true);
assert.equal(carryAdvice([carryRow]).pounds,50);
assert.equal(carryAdvice([{...carryRow,rpe:10}]).pounds,undefined);
assert.equal(carryAdvice([carryRow,{...carryRow,id:'latest',updated_at:'2026-12-21',reps:25}]).pounds,undefined);
assert.equal(carryAdvice([{...carryRow,reps:75}]).pounds,undefined);
console.log('Legacy carry distance and RPE fallback safeguards passed.');
