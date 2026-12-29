import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {CatalogPicker} from '../src/PB2App';
import {createCatalog} from '../src/catalog-client.mjs';
import {makeRecord,replaceMovement,movement} from '../src/pb2Model';
const base={id:'fixture-slot',name:'Fixture Press',sets:3,reps:'8-10',loadUnit:'lb',rpe:7};
const day={id:'fixture-day',day:'Monday',name:'Fixture',exercises:[base]};
function e(id,name,equipment,primary,status='ready',tracking='load_reps',basis='Displayed machine load; record machine and settings'){
 return {id,name,equipment,primary:[primary],secondary:[],family:'fixture',category:'strength',status,tracking,load_basis:basis,distance_unit:null,reason:'fixture'};
}
const exercises=[e('pb-fixture-source','Fixture Press','Machine','chest'),e('pb-fixture-dumbbell','Fixture Dumbbell Press','Dumbbell','chest','ready','load_reps','Per dumbbell / per hand'),e('pb-fixture-cable','Fixture Cable Press','Cable','chest','manual'),e('pb-fixture-row','Fixture Row','Machine','back'),e('pb-fixture-held','Fixture Held','Dumbbell','chest','held'),e('pb-fixture-band','Fixture Band','Band','chest','ready','resistance_reps','Band identifier')];
const bundle={release_id:'v0.4',contract_version:1,exercises,aliases:[...exercises.map(x=>({key:x.name.toLowerCase().replace(/[^a-z0-9]/g,''),catalog_id:x.id})),{key:'aliaspress',catalog_id:'pb-fixture-dumbbell'}],legacy_map:[],edges:[{from_id:'pb-fixture-source',to_id:'pb-fixture-dumbbell',decision:'suggested',reason:'fixture',requires_prescription:true},{from_id:'pb-fixture-source',to_id:'pb-fixture-cable',decision:'conditional',reason:'fixture',requires_prescription:true}]};
const catalog=createCatalog(bundle,{product:'original',capabilities:['reps','load_reps','duration','load_distance'],programIds:new Set()});
function App(){const [r,setR]=useState(()=>makeRecord('fixture',day)),[open,setOpen]=useState(true);const current=movement(day,r,0);return <main><h1>{current.name}</h1><p data-testid="prescription">{JSON.stringify(current)}</p><p data-testid="sets">{r.results[0].sets.length}</p>{open?<CatalogPicker catalog={catalog} base={base} current={current} close={()=>setOpen(false)} apply={async next=>{const copy=structuredClone(r);replaceMovement(day,copy,0,next);setR(copy);return true}}/>:<button onClick={()=>setOpen(true)}>Browse again</button>}</main>}
createRoot(document.getElementById('root')!).render(<App/>);
