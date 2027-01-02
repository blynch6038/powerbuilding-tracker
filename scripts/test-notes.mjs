import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
// Exercise actual Dexie schema and synchronizer, replacing only remote HTTP with an account-filtered fixture.
let fail=false,failHistory=false,failSetSync=true,activeUser='alice';
const remote=new Map(),remoteLogs=new Map(),remoteChoices=new Map();
const listeners=new Set();
function switchUser(user){activeUser=user;for(const listener of listeners)listener(user?'SIGNED_IN':'SIGNED_OUT',user?{user:{id:user},access_token:user}:null);}
let readHook, rpcHook;
const auth={getSession:async()=>({data:{session:activeUser?{user:{id:activeUser},access_token:activeUser}:null},error:null}),onAuthStateChange(fn){listeners.add(fn);fn('INITIAL_SESSION',activeUser?{user:{id:activeUser},access_token:activeUser}:null);return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}}};
const tableMap=table=>table==='exercise_notes'?remote:table==='set_logs'?remoteLogs:remoteChoices;
globalThis.__notesTestClient=(options)=>({auth,
 from(table){let user,id,cursor,limit=500;const map=tableMap(table);return {
  select(){return this},eq(column,value){if(column==='user_id')user=value;else if(column==='id')id=value;return this},order(){return this},limit(value){limit=value;return this},gt(column,value){assert.equal(column,'id');cursor=value;return this},
  then(resolve,reject){return (async()=>{
   if(options?.accessToken)assert.equal(await options.accessToken(),user);
   if(failHistory&&table==='set_logs')return {error:Error('History pull failed')};
   if(fail&&table==='exercise_notes')return {error:Error('offline')};
   const rows=[...map.values()].filter(r=>r.user_id===user&&(id===undefined||r.id===id)&&(cursor===undefined||r.id>cursor)).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0).slice(0,limit);
   if(readHook)await readHook({table,user,id,cursor,rows});
   return {data:rows};
  })().then(resolve,reject)},
  async upsert(row){if(options?.accessToken)assert.equal(await options.accessToken(),row.user_id);if(fail)return {error:Error('offline')};if(!map.has(row.id))map.set(row.id,row);return {error:null}}
 }},
 async rpc(name,payload){if(options?.accessToken)assert.equal(await options.accessToken(),activeUser);if(rpcHook)return rpcHook(name,payload);if(failSetSync)return {data:null,error:Error('offline')};return {data:'conflict',error:null};}
});
Object.defineProperty(globalThis,'navigator',{value:{onLine:true},configurable:true});
const built=await build({entryPoints:['src/client.ts'],bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'mock-transport',setup(b){b.onResolve({filter:/^@supabase\/supabase-js$/},()=>({path:'mock',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const createClient=(_url,_key,opts)=>globalThis.__notesTestClient(opts);'}))}}]});
const {db,synchronize,syncStatus,resolveReviewedSet,resolveReviewedChoice}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
await db.delete();
const legacy=new Dexie('powerbuilding-workouts-v1');legacy.version(2).stores({logs:'id,user_id,dirty,[user_id+week+day]',substitutions:'id,user_id,dirty'});await legacy.open();
await legacy.table('logs').put({id:'preserved-set',user_id:'history-owner',week:1,day:'Monday',dirty:0,weight:155});legacy.close();
await db.open();assert.equal((await db.logs.get('preserved-set')).weight,155);
const uid='alice',row={id:crypto.randomUUID(),user_id:uid,week:2,day:'Thursday',exercise_id:'conventional-deadlift--sub--trap-bar-deadlift',body:'Raised handles; changed stance.',created_at:new Date().toISOString(),dirty:1};
await db.notes.add(row);db.close();await db.open();assert.equal((await db.notes.get(row.id)).body,row.body);
fail=true;await assert.rejects(synchronize(uid));assert.equal((await db.notes.get(row.id)).dirty,1);
fail=false;await synchronize(uid);await synchronize(uid);assert.equal(remote.size,1);assert.equal((await db.notes.get(row.id)).dirty,0);
// A complete authoritative history pull clears removed, synced copies for this account only.
await db.logs.bulkPut([{id:'removed-cloud-set',user_id:uid,dirty:0,weight:999},{id:'other-account-set',user_id:'bob',dirty:0,weight:200}]);
failHistory=true;await assert.rejects(synchronize(uid));
assert.equal((await db.logs.get('removed-cloud-set')).weight,999);
failHistory=false;await synchronize(uid);
assert.equal(await db.logs.get('removed-cloud-set'),undefined);
assert.equal((await db.logs.get('other-account-set')).weight,200);
assert.equal((await db.logs.get('preserved-set')).weight,155);
await db.logs.put({id:'pending-offline-set',user_id:uid,dirty:1,weight:155});
await assert.rejects(synchronize(uid));
assert.equal((await db.logs.get('pending-offline-set')).dirty,1);
await db.logs.delete('pending-offline-set');
const other={...row,id:crypto.randomUUID(),user_id:'bob',body:'Other account',dirty:1};await db.notes.add(other);await synchronize(uid);assert.equal(remote.size,1);assert.equal((await db.notes.get(other.id)).dirty,1);
// Another device's append is pulled without overwriting or collapsing either entry.
const second={...row,id:crypto.randomUUID(),body:'Second-device detail'};delete second.dirty;remote.set(second.id,second);await synchronize(uid);assert.equal(await db.notes.where('user_id').equals(uid).count(),2);
assert.equal((await db.notes.get(row.id)).body,row.body);
// A remote deletion conflicts with a local unsynced edit; preserve the complete local version.
const pendingEdit={id:'pending-edit-vs-delete',user_id:uid,week:4,day:'Wednesday',exercise_id:'barbell-bench-press',set_number:1,weight:155,reps:8,rpe:7,done:true,updated_at:'2026-11-28T12:00:00.000Z',deleted_at:null,completed_at:'2026-11-28T12:00:00.000Z',skipped:false,dirty:1};
await db.logs.put(pendingEdit);
remoteLogs.set(pendingEdit.id,{...pendingEdit,weight:140,done:false,updated_at:'2026-11-28T13:00:00.000Z',deleted_at:'2026-11-28T13:00:00.000Z',dirty:0});
failSetSync=false;
await synchronize(uid);
const preservedEdit=await db.logs.get(pendingEdit.id);
assert.equal(preservedEdit.weight,155);assert.equal(preservedEdit.done,true);assert.equal(preservedEdit.dirty,1);
// Switch accounts mid-response: reject stale results without pruning clean history.
await db.logs.put({id:'account-switch-clean',user_id:uid,dirty:0,weight:123});
readHook=async({table})=>{if(table==='set_logs'){readHook=undefined;switchUser('bob');}};
await assert.rejects(synchronize(uid),/Account changed/);
assert.equal((await db.logs.get('account-switch-clean')).weight,123);
switchUser(uid);
// Keyset pagination must not skip a row when an earlier row disappears between pages.
for(let n=0;n<501;n++){const id='page-'+String(n).padStart(4,'0');remoteLogs.set(id,{id,user_id:uid,dirty:0,weight:n,version:1,updated_at:'2027-01-01'});}
readHook=async({table,cursor,rows})=>{if(table==='set_logs'&&cursor===undefined&&rows.length===500){remoteLogs.delete('page-0000');readHook=undefined;}};
await synchronize(uid);
assert.equal((await db.logs.get('page-0500')).weight,500);
// ACK of an older edit must advance its base version but retain the newer edit and values.
const race={...pendingEdit,id:'ack-race',weight:155,version:1,updated_at:'same-ms',deleted_at:null};
remoteLogs.set(race.id,{...race,dirty:0});await db.logs.put(race);
let release,started;const entered=new Promise(r=>started=r),gate=new Promise(r=>release=r);
rpcHook=async(name,p)=>{if(p.p_id!==race.id)return {data:'conflict',error:null};assert.equal(p.p_expected_version,1);started();await gate;remoteLogs.set(race.id,{...race,dirty:0,version:2});return {data:'ok',error:null};};
const inflight=synchronize(uid);await entered;await db.logs.put({...race,weight:160});release();await inflight;
let latest=await db.logs.get(race.id);assert.equal(latest.version,2);assert.equal(latest.dirty,1);assert.equal(latest.weight,160);
rpcHook=async(name,p)=>{if(p.p_id!==race.id)return {data:'conflict',error:null};assert.equal(p.p_expected_version,2);remoteLogs.set(race.id,{...latest,dirty:0,version:3});return {data:'ok',error:null};};
await synchronize(uid);latest=await db.logs.get(race.id);assert.equal(latest.version,3);assert.equal(latest.dirty,0);assert.equal(latest.weight,160);
// A failed set upload must not stall a separate append-only note.
let independent={...race,id:'retry-set',dirty:1,version:undefined};await db.logs.put(independent);
const independentNote={...row,id:crypto.randomUUID(),body:'Independent note',dirty:1};await db.notes.put(independentNote);
rpcHook=async()=>({error:Error('simulated failure')});
await assert.rejects(synchronize(uid));assert.equal((await db.logs.get(independent.id)).dirty,1);assert.equal((await db.notes.get(independentNote.id)).dirty,0);
const summary=await syncStatus(uid);assert(summary.pending>=1&&summary.conflicts>=1);
console.log('Phase 2A tests passed: stale account fencing, keyset pagination, newer-edit ACK, independent failure, pending/conflict counts.');
// A late v4 response must not overwrite v5 cached by another tab.
await db.logs.delete(independent.id);
const oldSet={...race,id:'stale-pull',version:4,dirty:0,weight:155,updated_at:'2026-12-30'};
const newSet={...oldSet,version:5,weight:160,updated_at:'2026-12-31'};
remoteLogs.set(oldSet.id,oldSet);await db.logs.put(newSet);await synchronize(uid);
assert.equal((await db.logs.get(oldSet.id)).version,5);assert.equal((await db.logs.get(oldSet.id)).weight,160);
// RPE-only edits must be kept, and stale review must not discard the newer conflict.
const effort={...race,id:'rpe-only',weight:null,reps:null,rpe:9,done:false,version:undefined,completed_at:null,dirty:1};
const cloudEffort={...race,id:effort.id,version:2,dirty:0,rpe:7};
remoteLogs.set(effort.id,cloudEffort);await db.logs.put(effort);await synchronize(uid);
let review=await db.logs.get(effort.id);assert.equal(review.rpe,9);assert.equal(review.dirty,1);assert.equal(review.conflictRemote.version,2);
remoteLogs.set(effort.id,{...cloudEffort,version:3,rpe:8});await synchronize(uid);
await assert.rejects(resolveReviewedSet(uid,review,true),/changed/);
let latestReview=await db.logs.get(effort.id);assert.equal(latestReview.rpe,9);assert.equal(latestReview.conflictRemote.version,3);
await resolveReviewedSet(uid,latestReview,true);assert.equal((await db.logs.get(effort.id)).rpe,8);
// Exercise choice review also requires the exact local/cloud versions.
const sub={id:'choice-review',user_id:uid,week:1,day:'Monday',exercise_id:'bench',replacement:'A',updated_at:'2027-01-01',version:1,dirty:1};
remoteChoices.set(sub.id,{...sub,replacement:'B',version:2,dirty:0});await db.substitutions.put(sub);await synchronize(uid);
const cReview=await db.substitutions.get(sub.id);
remoteChoices.set(sub.id,{...sub,replacement:'C',version:3,dirty:0});await synchronize(uid);
await assert.rejects(resolveReviewedChoice(uid,cReview,false),/changed/);
await resolveReviewedChoice(uid,await db.substitutions.get(sub.id),true);
assert.equal((await db.substitutions.get(sub.id)).replacement,'C');
console.log('Phase 2A hardening passed: stale numeric versions, RPE-only edits, exact reviewed conflicts.');
await db.delete();
console.log('Sync tests passed: note durability/account scoping and tombstone conflict preservation.');

