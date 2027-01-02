import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const scratch=mkdtempSync(join(tmpdir(),'powerbuilder-recovery-'));
process.on('exit',()=>rmSync(scratch,{recursive:true,force:true}));
const plan=JSON.parse(readFileSync(new URL('../src/EightWeekPlan.json',import.meta.url),'utf8'));
const remote=new Map(), key=(u,d)=>JSON.stringify([u,d]), copy=x=>structuredClone(x);
const user='synthetic-account-a',other='synthetic-account-b';
let unavailableDay=null,offline=false,injectForeign=false;
function client(label){
 let cache=new Map(),account=user,epoch=0;
 const state={
  db:{pb2:{
   async get(k){return copy(cache.get(JSON.stringify(k)))},
   async put(r){cache.set(key(r.user_id,r.day_id),copy(r))},
   where(){return {equals(u){return {async toArray(){return [...cache.values()].filter(x=>x.user_id===u).map(copy)}}}}}
  },async transaction(_mode,_table,fn){const prev=copy(cache);try{return await fn()}catch(e){cache=prev;throw e}}},
  accountGeneration:()=>epoch,isCurrentAccount:(u,e)=>account===u&&epoch===e,
  async syncLease(u){
   const e=epoch,current=()=>{if(account!==u||epoch!==e)throw Error('Account changed')};
   current();
   return {current,check:async()=>{current()},client:{from(table){
    assert.equal(table,'pb2_workouts');
    let action='read',payload,filters={};
    const q={select(){return q},eq(k,v){filters[k]=v;return q},order(){return q},update(r){action='update';payload=copy(r);return q},insert(r){action='insert';payload=copy(r);return q},
     then(ok,err){return Promise.resolve().then(()=>{
      current();if(offline)return {error:Error('offline')};
      if(action==='read'){
       assert.equal(filters.user_id,u);
       const rows=[...remote.values()].filter(r=>r.user_id===u).map(copy);
       if(injectForeign)rows.push(...[...remote.values()].filter(r=>r.user_id!==u).map(copy));
       return {data:rows};
      }
      assert.equal(payload.user_id,u);
      const k=key(u,payload.day_id),old=remote.get(k);
      if(payload.day_id===unavailableDay)return {error:Error('injected failure')};
      if(action==='insert'&&old)return {error:Error('duplicate')};
      if(action==='update'&&(!old||old.revision!==filters.revision))return {data:[]};
      if(action==='update'){assert.equal(filters.user_id,u);assert.equal(filters.day_id,payload.day_id);}
      remote.set(k,copy(payload));return {data:[{revision:payload.revision}]}
     }).then(ok,err)}};
    return q;
   }}}
  },
  switch(u){account=u;epoch++},
  restart(){const file=join(scratch,label+'.json');writeFileSync(file,JSON.stringify([...cache]));cache=new Map(JSON.parse(readFileSync(file,'utf8')));epoch++},
  get(u,d){return copy(cache.get(key(u,d)))}
 };return state;
}
globalThis.mockClients={A:client('A'),B:client('B')};
globalThis.mockPlan=plan;
registerHooks({
 resolve(spec,ctx,next){
  if(spec==='./client'){
   const label=new URL(ctx.parentURL).searchParams.get('client');
   assert.ok(['A','B'].includes(label),'all backend imports must be mocked');
   return {url:'mock:client-'+label,shortCircuit:true};
  }
  if(spec==='./EightWeekPlan.json')return {url:'mock:plan',shortCircuit:true};
  if(spec==='./pb2Model')return next('./pb2Model.ts',ctx);
  return next(spec,ctx);
 },
 load(url,ctx,next){
  if(url==='mock:plan')return {format:'module',source:'export default globalThis.mockPlan;',shortCircuit:true};
  if(url.startsWith('mock:client-'))return {format:'module',source:'const u=globalThis.mockClients['+JSON.stringify(url.at(-1))+']; export const {db,syncLease,accountGeneration,isCurrentAccount}=u;',shortCircuit:true};
  return next(url,ctx);
 }
});
Object.defineProperty(globalThis,'navigator',{value:{get onLine(){return !offline}},configurable:true});
const [A,B]=await Promise.all([import('../src/pb2Sync.ts?client=A'),import('../src/pb2Sync.ts?client=B')]);
const ca=mockClients.A,cb=mockClients.B,d=A.days[0],d2=A.days[1],d3=A.days[2];
let count=0;function pass(s){count++;console.log('PASS',s)}
const entry=r=>r.results[0].sets[0];
const get=(c,d)=>c.get(user,d.id);
offline=true;
await A.editWorkout(user,d,r=>{Object.assign(entry(r),{load:'155',reps:'8',rpe:'7.5',completed:true});r.notes='synthetic offline';r.results[0].sets[1].skipped=true;r.exerciseOrder=r.results.map((_,i)=>i).reverse();});
const created=get(ca,d);ca.restart();await A.syncPB2(user);assert.equal(remote.size,0);assert.deepEqual(get(ca,d),created);pass('Offline save, cache serialization/restart, zero remote writes');
offline=false;await A.syncPB2(user);await B.syncPB2(user);assert.deepEqual(get(cb,d).payload,created.payload);assert.equal(get(ca,d).dirty,undefined);pass('A to B exact payload, RPE half point, skip, notes, order, acknowledgement');
await B.editWorkout(user,d,r=>{entry(r).rpe='';r.results[0].notes='updated from B'});await B.syncPB2(user);await A.syncPB2(user);assert.equal(entry(get(ca,d).payload).rpe,'');assert.equal(get(ca,d).payload.results[0].notes,'updated from B');assert.equal(get(ca,d).payload.id,created.payload.id);pass('B to A RPE clear, exercise notes, stable workout identity');
await A.syncPB2(user);await B.syncPB2(user);assert.equal(remote.size,1);pass('Repeated synchronization does not duplicate workout');
await A.editWorkout(user,d,r=>r.notes='A competing');await B.editWorkout(user,d,r=>r.notes='B competing');await B.syncPB2(user);await A.syncPB2(user);let conflict=get(ca,d);assert.equal(conflict.payload.notes,'A competing');assert.equal(conflict.conflict.payload.notes,'B competing');await A.resolveWorkout(user,conflict,false);await A.syncPB2(user);await B.syncPB2(user);assert.equal(get(cb,d).payload.notes,'A competing');pass('Concurrent edit retains both versions; keep local and resync');
await A.editWorkout(user,d,r=>r.notes='discard this');await B.editWorkout(user,d,r=>r.notes='keep cloud');await B.syncPB2(user);await A.syncPB2(user);conflict=get(ca,d);await B.editWorkout(user,d,r=>r.notes='newer cloud');await B.syncPB2(user);await A.syncPB2(user);await assert.rejects(A.resolveWorkout(user,conflict,true),/changed/);await A.resolveWorkout(user,get(ca,d),true);assert.equal(get(ca,d).payload.notes,'newer cloud');pass('Stale conflict review rejected; explicit keep cloud succeeds');
await A.editWorkout(user,d2,r=>r.notes='failure test');await A.editWorkout(user,d3,r=>r.notes='independent day');unavailableDay=d2.id;await assert.rejects(A.syncPB2(user),/retry/);assert.ok(get(ca,d2).dirty);assert.equal(get(ca,d3).dirty,undefined);assert.ok(remote.has(key(user,d3.id)));unavailableDay=null;await A.syncPB2(user);assert.equal(get(ca,d2).dirty,undefined);pass('Independent workout sync continues after failed write; retry clears pending');
cb.switch(other);await B.editWorkout(other,d,r=>r.notes='other account');await B.syncPB2(other);assert.equal(remote.get(key(user,d.id)).payload.notes,'newer cloud');assert.equal(cb.get(other,d.id).payload.notes,'other account');cb.switch(user);await B.syncPB2(user);assert.equal(get(cb,d).payload.notes,'newer cloud');injectForeign=true;const before=get(ca,d);await assert.rejects(A.syncPB2(user),/Unexpected/);assert.deepEqual(get(ca,d),before);injectForeign=false;pass('Independent account caches; foreign response rejected without local overwrite');
const d4=A.days[3],d5=A.days[4];
const unmodifiedRemote=remote.size;
await assert.rejects(A.setRecoveryDays(user,[d4.id,d5.id],true),/after all Power Builder clients/);
assert.equal(get(ca,d4),undefined);
assert.equal(get(ca,d5),undefined);
await A.syncPB2(user);assert.equal(remote.size,unmodifiedRemote);
pass('Compatibility build blocks new day excuses before creating or uploading rows');
offline=true;
await A.editWorkout(user,d4,r=>{Object.assign(entry(r),{load:'155',reps:'8',rpe:'7.5',completed:true});r.results[0].sets[1].skipped=true;r.notes='preserve'});
const initial4=get(ca,d4);
await A.setRecoveryDays(user,[d4.id,d5.id],true,true);
assert.equal(get(ca,d4).payload.status,'excused');
assert.equal(get(ca,d5).payload.status,'excused');
assert.equal(get(ca,d4).payload.completed_at,undefined);
assert.deepEqual(get(ca,d4).payload.results,initial4.payload.results);
assert.deepEqual(get(ca,d5).payload.results.flatMap(r=>r.sets).filter(s=>s.completed),[]);
ca.restart();
await assert.rejects(A.editWorkout(user,d4,r=>r.notes='not allowed'),/locked/);
assert.equal(get(ca,d4).payload.notes,'preserve');
offline=false;
await assert.rejects(A.syncPB2(user),/Pending recovery changes retained/);
assert.ok(get(ca,d4).dirty);assert.ok(get(ca,d5).dirty);
assert.equal(remote.has(key(user,d4.id)),false);assert.equal(remote.has(key(user,d5.id)),false);
pass('Compatibility build prevents upload of pending excused rows without losing them');
// Explicit test-only activation, not the shipped setting.
await A.syncPB2(user,true);await B.syncPB2(user);
assert.deepEqual(get(cb,d4).payload,get(ca,d4).payload);
assert.equal(get(cb,d5).payload.status,'excused');pass('Batch excuse offline, restart, sync and lock on second client');
await assert.rejects(B.editWorkout(user,d4,r=>r.notes='not allowed'),/locked/);
await B.setRecoveryDays(user,[d4.id],false);await B.syncPB2(user);await A.syncPB2(user);
assert.deepEqual(get(ca,d4).payload,initial4.payload);pass('Reopen on second client and sync exact original payload');
const old=get(ca,d4);
await assert.rejects(A.setRecoveryDays(user,[d4.id,d5.id],true,true),/eligible/);assert.deepEqual(get(ca,d4),old);
await assert.rejects(A.setRecoveryDays(user,[d4.id,A.days[5].id],true,true),/one week/);
ca.switch(other);await assert.rejects(A.setRecoveryDays(user,[d4.id],true,true),/current account/);ca.switch(user);
pass('Atomic batch rollback, cross-week and stale-account safeguards');
await A.setRecoveryDays(user,[d4.id],true,true);
await B.editWorkout(user,d4,r=>r.notes='new conflicting log');
await B.syncPB2(user,true);await A.syncPB2(user,true);
assert.equal(get(ca,d4).payload.status,'excused');assert.equal(get(ca,d4).conflict.payload.notes,'new conflicting log');
await assert.rejects(A.setRecoveryDays(user,[d4.id],false),/conflicts/);pass('Concurrent recovery vs edit retains both versions and blocks reopening until review');
console.log('RESULT '+count+'/14 simulated synchronization cases passed including Phase 2C.');
