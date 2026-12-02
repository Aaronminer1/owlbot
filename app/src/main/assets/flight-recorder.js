/* Local diagnostic metadata only. Never pass free-form prompts, frames, URLs,
 * credentials, locations or transcripts here. Unknown fields are discarded. */
(function(root){
'use strict';
const KEY='owlbot_flight_recorder_v1',LIMIT=600,RETENTION=3*86400000;
const enums={model:['gpt-6.2-sol','gpt-6.2-astra','gpt-6.1-terra','gpt-6.1-sol','gpt-6-astra','gpt-6-sol','gpt-6-luna','gpt-5.6-sol','gpt-5.6-terra','gpt-5.6-luna'],motion:['walk','turn'],phase:['starting','walking','correcting','waiting_for_connection','waiting_for_camera','waiting_for_path','waiting_for_vision','looking_for_route','rechecking','stopped'],
 reason:['halted','completed','link_lost','manual_control_timed_out','walking_supervisor_timed_out','turn_control_timed_out','vision_check_timed_out','walk_timed_out','stale_cycle_preview','other'],
 route:['openai-navigation','fast-openai-terra','phone-local','configured-provider'],origin:['owner','self','system'],status:['pending','inflight','handled','interrupted','cancelled','accepted','deferred','declined','progress','reported_complete','needs_review'],direction:['forward','backward','a','b','left','right']};
const numbers=new Set(['run','cycle','step','latencyMs','ageMs','waitMs','remainingMs','refreshDelayMs','uptimeMs','recovery','fraction','count','durationMs','ackMs','resetCause','rssiDbm','freeMemoryBytes']);
const bools=new Set(['running','waiting','holding','uptimeRegressed','ok','moving']);
const kinds=new Set(['session','phase','vision','preview','controller','connection','stop','event','intention','command']);
function create({storage,clock=Date.now,mono=()=>typeof performance==='undefined'?clock():performance.now(),schedule=setTimeout,cancel=clearTimeout}={}){
 let rows=[],error=storage?'':'Local storage unavailable.',timer=null,seq=0,lastController=new Map(),lastUptime=null;
 const session=Math.random().toString(36).slice(2,10),start=mono();
 function prune(){const oldest=clock()-RETENTION;rows=rows.filter(r=>r.hour>=oldest).slice(-LIMIT);}
 try{const saved=JSON.parse(storage?.getItem(KEY)||'null');if(saved?.schema===1&&Array.isArray(saved.rows))rows=saved.rows.filter(r=>r&&kinds.has(r.kind)&&Number.isFinite(r.hour)).map(r=>({session:/^[a-z0-9]{1,12}$/.test(r.session)?r.session:'unknown',id:Number(r.id)||0,hour:r.hour,ms:Number(r.ms)||0,kind:r.kind,...clean(r)}));prune();}catch(e){error='Saved diagnostics could not be read.';}
 function clean(fields){const out={};for(const [k,v] of Object.entries(fields||{})){
  if(numbers.has(k)&&typeof v==='number'&&Number.isFinite(v))out[k]=Math.round(Math.max(k==='rssiDbm'?-150:-1,Math.min(1e10,v))*100)/100;
  else if(bools.has(k)&&typeof v==='boolean')out[k]=v;
  else if(Object.hasOwn(enums,k)&&enums[k].includes(v))out[k]=v;
 }return out;}
 function flush(){if(timer!==null){cancel(timer);timer=null;}prune();try{storage?.setItem(KEY,JSON.stringify({schema:1,rows}));error=storage?'':'Local storage unavailable.';}catch(e){error='Diagnostics are in memory only: local storage could not be written.';}return !error;}
 function record(kind,fields){if(!kinds.has(kind))return null;prune();const row={session,id:++seq,hour:Math.floor(clock()/3600000)*3600000,ms:Math.round(Math.max(0,mono()-start)),kind,...clean(fields)};rows.push(row);if(rows.length>LIMIT)rows.shift();if(timer===null)timer=schedule(()=>{timer=null;flush();},1000);return session+':'+row.id;}
 function observeController(m){
  const c=m?.controller||m?.diagnostics||{},uptime=c.uptime_ms??m?.uptime_ms;
  const uptimeRegressed=Number.isFinite(uptime)&&lastUptime!==null&&uptime<lastUptime;
  if(Number.isFinite(uptime))lastUptime=uptime;
  const diagnosticsSignature=JSON.stringify([Math.floor((uptime||0)/10000),c.reset_cause,Math.round((c.wifi_rssi_dbm||0)/5)]);
  const fields=clean({uptimeMs:uptime,uptimeRegressed,resetCause:c.reset_cause,rssiDbm:c.wifi_rssi_dbm,freeMemoryBytes:c.memory_free_bytes});
  if(Number.isFinite(uptime)&&(lastController.get('diagnostics')!==diagnosticsSignature||uptimeRegressed)){
   record('controller',fields);lastController.set('diagnostics',diagnosticsSignature);
  }
  for(const [motion,state] of [['walk',m?.named_walk],['turn',m?.named_turn]]){
   if(!state)continue;
   const detail=clean({motion,run:state.run_id,cycle:state.completed_cycles,step:state.completed_steps,running:state.running,waiting:state.waiting_for_vision,holding:state.holding_after_fault,reason:enums.reason.includes(state.hold_reason)?state.hold_reason:state.hold_reason?'other':undefined});
   const signature=JSON.stringify(detail);if(signature===lastController.get(motion)&&!uptimeRegressed)continue;
   lastController.set(motion,signature);record('controller',{...fields,...detail});
  }
 }
 function snapshot(){prune();return {schema:1,localOnly:true,retentionDays:3,limit:LIMIT,count:rows.length,error,rows:rows.map(r=>({...r}))};}
 function clear(){rows=[];lastController.clear();lastUptime=null;flush();}
 return {record,flush,snapshot,clear,observeController};
}
root.OwlFlightRecorder={create};
if(typeof module!=='undefined'&&module.exports)module.exports=root.OwlFlightRecorder;
else{
 let storage;try{storage=root.localStorage;}catch(e){}
 root.FLIGHT_RECORDER=create({storage});root.flightRecord=(kind,fields)=>root.FLIGHT_RECORDER.record(kind,fields);
 root.addEventListener?.('pagehide',()=>root.FLIGHT_RECORDER.flush());
}
})(typeof window==='undefined'?globalThis:window);
