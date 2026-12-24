import React,{useState} from 'react';
import HUDDialog from './HUDDialog';
type Props={value:string;onChange:(value:string)=>void|Promise<void>;label?:string;disabled?:boolean};
export function RPEPicker({value,onChange,label='Actual RPE',disabled=false}:Props){
 const selected=value===''?null:Number(value);
 return <div className="rpe-picker" role="group" aria-label={label}>
  <div className="rpe-heading"><strong>RPE</strong><span aria-live="polite">{selected===null?'Not logged':selected+' · '+(10-selected)+' reps in reserve'}</span></div>
  <div className="rpe-grid">{Array.from({length:10},(_,i)=>i+1).map(n=><button type="button" key={n} className={selected===n?'rpe-choice selected':'rpe-choice'} aria-label={'RPE '+n} aria-pressed={selected===n} disabled={disabled} onClick={()=>void onChange(String(n))}>{n}</button>)}</div>
  <div className="rpe-secondary"><label>Half points<select aria-label={label+' half points'} disabled={disabled} value={selected!==null&&!Number.isInteger(selected)?String(selected):''} onChange={e=>{if(e.target.value!=='')void onChange(e.target.value)}}><option value="" disabled>Choose</option>{Array.from({length:9},(_,i)=>i+1.5).map(n=><option key={n} value={n}>{n}</option>)}</select></label>{value!==''&&<button type="button" className="rpe-clear" disabled={disabled} onClick={()=>void onChange('')}>Clear RPE</button>}</div>
 </div>;
}
export function CompactRPEPicker({value,onChange,label='Actual RPE',disabled=false}:Props){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function choose(next:string){
  setBusy(true);setError('');
  try{await onChange(next);setOpen(false)}catch(e){setError(e instanceof Error?e.message:'Could not save RPE')}finally{setBusy(false)}
 }
 return <><button type="button" className="rpe-compact" aria-label={label+': '+(value||'Not logged')} aria-haspopup="dialog" disabled={disabled} onClick={()=>{setError('');setOpen(true)}}>{value||'—'}</button>{open&&<HUDDialog title={label} onClose={()=>{if(!busy)setOpen(false)}}><RPEPicker value={value} onChange={choose} label={label} disabled={busy}/>{error&&<p role="alert">{error}</p>}</HUDDialog>}</>;
}
