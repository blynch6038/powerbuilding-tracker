import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const model=process.env.PB2_LOCAL?await import('../src/pb2Model.ts'):await (async()=>{
 const {build}=await import('esbuild');
 const output=await build({entryPoints:['src/pb2Model.ts'],bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent'});
 return import('data:text/javascript;base64,'+Buffer.from(output.outputFiles[0].text).toString('base64'));
})();
const {makeRecord,validateRow,receive,acknowledge,resolve,canComplete,emptyEntry,untouched,suggest,orderOf,allSets}=model;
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
assert.equal(acknowledge(local,base).dirty,revision);
assert.equal(acknowledge(local,revision.toUpperCase()).dirty,undefined);
assert.equal(receive(local,{...row,revision:revision.toUpperCase()}).dirty,undefined);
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
assert.equal(suggest(m,2,'Monday',plan,{[day.id]:r},user,[],name,hand).pounds,160);
r.results[0].sets[2].rpe='10';assert.equal(suggest(m,2,'Monday',plan,{[day.id]:r},user,[],name,hand).pounds,undefined);
console.log('PB2 plan, payload, account isolation, revision conflicts, actual sets and guidance contracts passed.');

const {catalogEligible,makeCatalogMovement,replaceMovement,movement,validCatalogMovement}=model;
const candidate={id:'pb-fixture-synthetic',name:'Fixture pressing movement',family:'press',category:'strength',equipment:'Dumbbell',primary:['chest'],secondary:['triceps'],status:'ready',tracking:'load_reps',load_basis:'Per dumbbell / per hand',distance_unit:null,reason:'fixture'};
assert.equal(catalogEligible(m,candidate),true);
assert.equal(catalogEligible(m,{...candidate,status:'held'}),false);
assert.equal(catalogEligible(m,{...candidate,tracking:'resistance_reps'}),false);
assert.equal(catalogEligible(m,{...candidate,load_basis:'Verify before progression'}),false);
assert.throws(()=>makeCatalogMovement(m,candidate,'v0.4',{reps:'10-8',rpe:7}));
assert.throws(()=>makeCatalogMovement(m,candidate,'v0.4',{reps:'10',rpe:11}));
const custom=makeCatalogMovement(m,candidate,'v0.4',{reps:'10-12',rpe:7,side:'each'});
assert.equal(custom.load,undefined);assert.equal(custom.loadUnit,'lb / hand');assert.equal(custom.sets,m.sets);
const fresh=makeRecord(user,day);replaceMovement(day,fresh,0,custom);assert.equal(movement(day,fresh,0).id,candidate.id);assert.equal(fresh.results[0].sets.length,m.sets);assert.ok(fresh.results[0].sets.every(untouched));
const roundTrip=JSON.parse(JSON.stringify(fresh));validateRow({...row,payload:roundTrip},user,day);assert.equal(movement(day,roundTrip,0).catalogRelease,'v0.4');
assert.throws(()=>validateRow({...row,payload:{...roundTrip,results:[{...roundTrip.results[0],catalogMovement:{...custom,loadUnit:'lb'}},...roundTrip.results.slice(1)]}},user,day));
assert.equal(validCatalogMovement(m,{...custom,sets:m.sets+1}),false);
assert.equal(suggest(custom,1,'Monday',plan,{},user,[prior],()=>custom.name,()=>true).pounds,undefined);
fresh.results[0].sets[0].load='20';assert.throws(()=>replaceMovement(day,fresh,0,m));
fresh.results[0].sets[0].load='';replaceMovement(day,fresh,0,m);assert.equal(fresh.results[0].catalogMovement,undefined);
const carry=days.flatMap(d=>d.exercises).find(x=>x.distance!=null);const distanceCandidate={...candidate,tracking:'load_distance',distance_unit:'yd',load_basis:'Per hand / implement; record count and distance',category:'loaded carry'};
assert.equal(catalogEligible(carry,candidate),false);assert.equal(catalogEligible(carry,distanceCandidate),true);
assert.throws(()=>makeCatalogMovement(carry,distanceCandidate,'v0.4',{distance:1.5,rpe:7}));
const cardio=days.flatMap(d=>d.exercises).find(x=>x.name==='Stair Stepper');
const cardioCandidate={...candidate,tracking:'duration',category:'cardio',load_basis:'No external load by default'};
assert.equal(catalogEligible(cardio,cardioCandidate),true);assert.equal(catalogEligible(cardio,{...cardioCandidate,category:'strength'}),false);
assert.equal(makeCatalogMovement(cardio,cardioCandidate,'v0.4',{durationSeconds:1200,rpe:6}).durationSeconds,1200);
console.log('PASS PB2 catalog prescription, same slot sets, pinned sync roundtrip, mode matching, held exclusion, no legacy weight transfer, locked set and restoration.');

const equipmentFixture=JSON.parse(readFileSync(new URL('./pb2-equipment-fixture.json',import.meta.url)));
const equipmentRows=equipmentFixture.rows.flatMap(([equipment,tracking,load_basis,category,distance_unit,status],i)=>[0,1].map(j=>({
 id:'pb-equip-fixture-'+i+'-'+j,name:'Equipment fixture '+i+'-'+j,equipment,tracking,load_basis,category,distance_unit:distance_unit||null,status,family:'fixture',primary:['chest'],secondary:['triceps'],reason:'Synthetic classification'
})));
const {createCatalog}=await import('../src/catalog-client.mjs');
const equipmentCatalog=createCatalog({release_id:'v0.4',contract_version:1,exercises:equipmentRows,aliases:[],edges:[],legacy_map:[]},{product:'original',capabilities:['reps','load_reps','duration','load_distance']});
const {catalogPickerResults}=model;
const allMovements=days.flatMap(d=>d.exercises);
const slots={reps:m,distance:allMovements.find(x=>x.name==='Suitcase Carry'),duration:allMovements.find(x=>x.name==='Forearm Plank'),cardio:allMovements.find(x=>x.name==='Stair Stepper')};
for(const [mode,baseMovement] of Object.entries(slots)){
 const full=catalogPickerResults(equipmentCatalog,baseMovement,baseMovement);
 assert.deepEqual(full.equipmentOptions,equipmentFixture.expected[mode],mode);
 for(const equipment of full.equipmentOptions){
  const matches=catalogPickerResults(equipmentCatalog,baseMovement,baseMovement,'',equipment,'triceps').matches;
  assert.ok(matches.length>0 && matches.every(e=>e.equipment===equipment));
  const source=matches[0],current=makeCatalogMovement(baseMovement,source,'v0.4',{reps:'10',distance:50,durationSeconds:60,rpe:7});
  const same=catalogPickerResults(equipmentCatalog,baseMovement,current,'',equipment).matches;
  assert.ok(same.length>0 && same.every(e=>e.equipment===equipment&&e.id!==source.id));
  assert.ok(catalogPickerResults(equipmentCatalog,baseMovement,current,source.name,equipment).matches.every(e=>e.id!==source.id));
 }
}
console.log('PASS all 76 catalog equipment classifications across four logging modes, same-equipment replacement and current-ID exclusion');
