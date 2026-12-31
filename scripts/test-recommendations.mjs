import {build} from 'esbuild';
import assert from 'node:assert/strict';
const output=await build({entryPoints:['src/recommendations.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
const {recommendWeight:recommendWeightForAccount}=await import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
const uid='test-user';
const recommendWeight=(week,day,exercise,logs,activeUserId=uid)=>recommendWeightForAccount(week,day,exercise,logs,activeUserId);
function sets(day,id,count,weight,reps,rpe,done=true){return Array.from({length:count},(_,i)=>({id:uid+':1:'+day+':'+id+':'+(i+1),user_id:uid,week:1,day,exercise_id:id,set_number:i+1,weight,reps,rpe,done,updated_at:'2026-10-24T00:00:00Z',deleted_at:null,dirty:0}));}
const logs=[
 ...sets('Monday','barbell-bench-press',5,155,5,5),
 ...sets('Monday','close-grip-bench-press',3,95,6,10),
 ...sets('Monday','incline-dumbbell-press',3,70,8,8),
 ...sets('Monday','rope-triceps-pushdown',3,100,12,5),
 ...sets('Friday','barbell-bench-press-volume',4,135,8,3),
 ...sets('Friday','pallof-press',3,0,0,null,false)
];
const ex=(id,name,sets,reps,target=null)=>({id,name,sets,reps,target});
assert.equal(recommendWeight(2,'Monday',ex('barbell-bench-press','Barbell Bench Press',5,'5',160),logs).weight,160);
assert.equal(recommendWeight(2,'Friday',ex('barbell-bench-press-volume','Barbell Bench Press (Volume)',4,'8',140),logs).weight,140);
assert.equal(recommendWeight(2,'Monday',ex('close-grip-bench-press','Close-Grip Bench Press',3,'6'),logs).weight,95);
assert.equal(recommendWeight(2,'Monday',ex('incline-dumbbell-press','Incline Dumbbell Press',3,'8'),logs).weight,70);
assert.equal(recommendWeight(2,'Monday',ex('rope-triceps-pushdown','Rope Triceps Pushdown',3,'12'),logs).weight,105);
assert.equal(recommendWeight(2,'Friday',ex('pallof-press','Pallof Press',3,'12/side'),logs).weight,null);
assert.equal(recommendWeight(10,'Monday',ex('barbell-bench-press','Barbell Bench Press',3,'3',135),logs).weight,135);
console.log('Adaptive recommendation regression tests passed.');


const forgexID='machine-chest-press--sub--forgex-wide-chest-press';
const oldMachine=sets('Wednesday','machine-chest-press',3,90,10,5);
const forgex=ex(forgexID,'FORGEX WIDE CHEST PRESS',3,'10');
assert.equal(recommendWeight(2,'Wednesday',forgex,oldMachine).previous,null);
const newMachine=sets('Wednesday',forgexID,3,140,10,6).map(r=>({...r,week:2}));
assert.match(recommendWeight(3,'Wednesday',forgex,[...oldMachine,...newMachine]).previous,/Week 2: 140/);

// Progress from the last completed working set, independent of row order or editing time.
const squat=ex('barbell-back-squat','Barbell Back Squat',4,'5');
const ramped=sets('Tuesday',squat.id,4,140,5,7).map((row,i)=>({...row,week:2,weight:[140,140,155,175][i]}));
const lastAdvice=recommendWeight(3,'Tuesday',squat,ramped);
assert.equal(lastAdvice.weight,180);
assert.match(lastAdvice.previous,/175 lb × 5 reps \(last completed set 4\)/);
assert.match(lastAdvice.reason,/last completed set \(175 lb\)/);
assert.equal(recommendWeight(3,'Tuesday',squat,[...ramped].reverse()).weight,180);
const editedEarlier=ramped.map(r=>({...r,updated_at:r.set_number===1?'2099-01-01':'2026-01-01'}));
assert.equal(recommendWeight(3,'Tuesday',squat,editedEarlier).weight,180);
const backoff=ramped.map(r=>({...r,weight:r.set_number===4?140:r.weight}));
assert.equal(recommendWeight(3,'Tuesday',squat,backoff).weight,145);
const ignored=[...ramped,{...ramped[3],id:'draft',set_number:5,weight:500,done:false},{...ramped[3],id:'deleted',set_number:6,weight:600,deleted_at:'deleted'},{...ramped[3],id:'warmup',exercise_id:squat.id+'-warmup',set_number:7,weight:700}];
assert.equal(recommendWeight(3,'Tuesday',squat,ignored).weight,180);
assert.equal(recommendWeight(3,'Tuesday',squat,ramped.map(r=>({...r,rpe:null}))).weight,175);
assert.equal(recommendWeight(3,'Tuesday',squat,ramped.map(r=>({...r,rpe:8}))).weight,175);
assert.equal(recommendWeight(3,'Tuesday',squat,ramped.map(r=>({...r,rpe:r.set_number===1?10:7}))).weight,175);
const partial=recommendWeight(3,'Tuesday',squat,ramped.slice(0,3));
assert.equal(partial.status,'caution');assert.equal(partial.weight,155);
const dbPress=ex('incline-dumbbell-press','Incline Dumbbell Press',3,'8');
const dbRamped=sets('Monday',dbPress.id,3,35,8,7).map((r,i)=>({...r,weight:[35,40,45][i]}));
assert.equal(recommendWeight(2,'Monday',dbPress,dbRamped).weight,50);
const varyingReps=ramped.map(r=>({...r,reps:r.set_number===4?6:5}));
assert.match(recommendWeight(3,'Tuesday',squat,varyingReps).previous,/175 lb × 6 reps/);
const benchRamp=sets('Monday','barbell-bench-press',5,135,5,9).map((r,i)=>({...r,weight:[135,145,155,165,175][i]}));
const bench=ex('barbell-bench-press','Barbell Bench Press',5,'5',180);
assert.equal(recommendWeight(2,'Monday',bench,benchRamp).weight,175);
assert.equal(recommendWeight(2,'Monday',bench,benchRamp.map(r=>({...r,rpe:7}))).weight,180);
assert.equal(recommendWeight(10,'Monday',{...bench,target:135},benchRamp).weight,135);
console.log('Last-set baselines passed: squat ramp 175→180, backoff order, edits, exclusions, RPE/completion checks, dumbbell increments, reps and bench plan protections.');

// Dumbbell equipment uses 5 lb per-dumbbell increments, including substituted movements and rows.
for (const [id,day,count,reps] of [
 ['incline-dumbbell-press','Monday',3,8],
 ['seated-dumbbell-shoulder-press','Wednesday',3,10],
 ['chest-supported-row','Thursday',3,10],
 ['dumbbell-floor-press--sub--dumbbell-chest-press','Wednesday',3,8],
 ['seated-cable-row--sub--single-arm-dumbbell-row','Monday',3,10]
]) {
 for(const weight of [10,35,40,45,50,55]) {
  const exercise=ex(id,id,count,String(reps));
  const rows=sets(day,id,count,weight,reps,7);
  const advice=recommendWeight(2,day,exercise,rows);
  assert.equal(advice.weight,weight+5);
  assert.match(advice.reason,/5 lb per dumbbell increase/);
  assert.equal(recommendWeight(2,day,exercise,rows.map(r=>({...r,rpe:8}))).weight,weight);
 }
}
const barbellSub='incline-dumbbell-press--sub--incline-barbell-press';
assert.equal(recommendWeight(2,'Monday',ex(barbellSub,'Incline Barbell Press',3,'8'),sets('Monday',barbellSub,3,40,8,7)).weight,42.5);

const mondayRows=sets('Monday','seated-cable-row',3,100,10,7).map(r=>({...r,week:5}));
const thursdayRow=ex('chest-supported-row--sub--seated-cable-row','Seated Cable Row',3,'10');
assert.equal(recommendWeight(5,'Thursday',thursdayRow,mondayRows).weight,105);
assert.equal(recommendWeight(5,'Thursday',thursdayRow,mondayRows.map(r=>({...r,rpe:8}))).weight,100);
assert.equal(recommendWeight(5,'Monday',thursdayRow,mondayRows).weight,null);

// Fractional historical dumbbell loads stay unchanged on hold and progress by exactly 5 lb.
const fractionalDB=sets('Monday',dbPress.id,3,32.5,8,7);
assert.equal(recommendWeight(2,'Monday',dbPress,fractionalDB).weight,37.5);
assert.match(recommendWeight(2,'Monday',dbPress,fractionalDB).reason,/5 lb per dumbbell increase/);
assert.equal(recommendWeight(2,'Monday',dbPress,fractionalDB.map(r=>({...r,rpe:8}))).weight,32.5);
assert.equal(recommendWeight(2,'Monday',dbPress,fractionalDB.map(r=>({...r,rpe:null}))).weight,32.5);

// Refuse mixed-account history and explicit active-user mismatches.
const mixedHistory=[...logs,...sets('Monday','barbell-bench-press',1,999,5,1).map(row=>({...row,user_id:'other-user'}))];
assert.equal(recommendWeight(2,'Monday',ex('barbell-bench-press','Barbell Bench Press',5,'5',160),mixedHistory,uid).status,'caution');
assert.equal(recommendWeight(2,'Monday',ex('barbell-bench-press','Barbell Bench Press',5,'5',160),mixedHistory,uid).weight,null);
assert.equal(recommendWeight(2,'Monday',ex('barbell-bench-press','Barbell Bench Press',5,'5',160),logs,'other-user').status,'caution');

// Lat pulldown: historical display and recommendation must describe the same baseline.
const pulldown=ex('lat-pulldown','Lat Pulldown',3,'10');
const cole=sets('Friday',pulldown.id,3,150,10,10).map((r,i)=>({...r,week:6,weight:[150,165,175][i]}));
const coleAdvice=recommendWeight(7,'Friday',pulldown,cole,uid);
assert.equal(coleAdvice.weight,175);assert.equal(coleAdvice.status,'caution');
assert.equal(coleAdvice.previous,'Week 6: 175 lb × 10 reps (last completed set 3), max RPE 10');
const owner=sets('Friday',pulldown.id,3,145,10,6).map((r,i)=>({...r,week:5,weight:[145,155,160][i]}));
const ownerAdvice=recommendWeight(7,'Friday',pulldown,owner,uid);
assert.equal(ownerAdvice.weight,160);assert.match(ownerAdvice.previous,/160 lb × 10 reps/);
assert.equal(recommendWeight(7,'Friday',pulldown,cole.map(r=>({...r,weight:150})),uid).weight,150);
assert.equal(recommendWeight(7,'Friday',pulldown,owner.map(r=>({...r,weight:145})),uid).weight,145);

const excusedPulldown=cole.map((r,i)=>({...r,weight:150,rpe:7,done:i<2,skipped:i===2}));
assert.equal(recommendWeight(7,'Friday',pulldown,excusedPulldown,uid).weight,155);
const skippedNext=cole.map(r=>({...r,week:7,done:false,skipped:true,weight:null,reps:null,rpe:null}));
assert.equal(recommendWeight(8,'Friday',pulldown,[...excusedPulldown,...skippedNext],uid).status,'hold');
assert.equal(recommendWeight(8,'Friday',pulldown,[...excusedPulldown,...skippedNext],uid).weight,150);

// An explicit active account is required, even when history is empty or Week 10 is fixed.
for(const owner of [undefined,'','   ','other']){
 for(const week of [2,10]){
  const advice=recommendWeightForAccount(week,'Monday',bench,logs,owner);
  assert.equal(advice.weight,null);assert.equal(advice.status,'caution');
 }
}
for(const bad of [{...logs[0],user_id:''},{...logs[0],user_id:'other'}]){
 const advice=recommendWeightForAccount(2,'Monday',bench,[...logs,bad],uid);assert.equal(advice.weight,null);assert.equal(advice.status,'caution');
}
assert.equal(recommendWeightForAccount(10,'Monday',{...bench,target:135},[],uid).weight,135);
assert.equal(recommendWeightForAccount(10,'Monday',bench,[],undefined).weight,null);
console.log('Explicit account and fixed taper isolation passed.');
