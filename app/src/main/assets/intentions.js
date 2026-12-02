/* Durable attributed events and intention history. This stores context, never
 * executable commands. Inflight turns are NOT replayed after an app restart.
 * Personal text stays here, separately from the metadata-only flight recorder. */
(function(root){
'use strict';
const KEY='owlbot_intentions_v1',ORIGINS=['owner','self','system'];
function create({storage,clock=Date.now}={}){
 let data={schema:1,seq:0,events:[],intentions:[],evidence:[]},error='',generation=0;
 const clip=(s,n)=>String(s||'').trim().slice(0,n),copy=x=>JSON.parse(JSON.stringify(x));
 try{const x=JSON.parse(storage?.getItem(KEY)||'null');if(x?.schema===1&&['events','intentions','evidence'].every(k=>Array.isArray(x[k])))data=x;}catch(e){error='Saved intentions could not be read.';}
 data.seq=Number.isSafeInteger(data.seq)&&data.seq>=0?data.seq:0;
 data.events=data.events.filter(e=>e&&typeof e.id==='string'&&ORIGINS.includes(e.origin)&&typeof e.text==='string'&&['pending','inflight','handled','interrupted','cancelled'].includes(e.status)).slice(-96).map(e=>({...e,text:clip(e.text,4000),notBefore:Number(e.notBefore)||0,attempts:Number(e.attempts)||0}));
 data.intentions=data.intentions.filter(i=>i&&typeof i.id==='string'&&ORIGINS.includes(i.origin)&&typeof i.title==='string'&&Array.isArray(i.history)).slice(-128).map(i=>({...i,title:clip(i.title,240),reason:clip(i.reason,500),history:i.history.slice(-12)}));
 data.evidence=data.evidence.filter(e=>e&&typeof e.id==='string'&&typeof e.tool==='string').slice(-96);
 // Restore IDs monotonically even if a partial/corrupt save lost its counter.
 for(const item of [...data.events,...data.intentions,...data.evidence])data.seq=Math.max(data.seq,Number(/^(?:event|intent|evidence)-(\d+)$/.exec(item.id)?.[1])||0);
 for(const e of data.events)if(e.status==='inflight'){e.status='interrupted';e.note='App restarted during handling; inspect current state before further action.';}
 for(const i of data.intentions)if(i.status==='progress')i.status='needs_review';
 function save(){
  data.events=data.events.filter(e=>['pending','inflight'].includes(e.status)).concat(data.events.filter(e=>!['pending','inflight'].includes(e.status)).slice(-32));
  const live=data.intentions.filter(i=>!['reported_complete','declined','cancelled'].includes(i.status));
  data.intentions=live.concat(data.intentions.filter(i=>!live.includes(i)).slice(-64));data.evidence=data.evidence.slice(-96);
  try{if(!storage)throw Error();storage.setItem(KEY,JSON.stringify(data));error='';return true;}catch(e){error='Intention changes are in memory only: local storage could not be written.';return false;}
 }
 const id=prefix=>prefix+'-'+(++data.seq);
 function enqueue(text,{origin='system',kind='notice',key='',notBefore=0,expectedGeneration=generation}={}){
  if(expectedGeneration!==generation)return null;
  if(!ORIGINS.includes(origin))throw Error('Invalid event origin');text=clip(text,4000);if(!text)return null;
  const pending=data.events.filter(e=>['pending','inflight'].includes(e.status));
  key=clip(key,100);const duplicate=key&&pending.find(e=>e.key===key&&e.origin===origin&&e.status==='pending');if(duplicate)return duplicate.id;
  if(pending.length>=64){error='Event queue is full; new event was not queued. Existing events retained.';return null;}
  const event={id:id('event'),origin,kind:clip(kind,40),key:clip(key,100),text,status:'pending',created:clock(),notBefore:Number(notBefore)||0,attempts:0};data.events.push(event);save();return event.id;
 }
 function peek(allowSelf=true){return copy(data.events.find(e=>e.status==='pending'&&e.notBefore<=clock()&&(allowSelf||e.origin!=='self'))||null);}
 function take(eventId){const e=data.events.find(e=>e.id===eventId&&e.status==='pending'&&e.notBefore<=clock());if(!e)return null;e.status='inflight';e.attempts++;if(!save()){e.status='pending';return null;}return copy(e);}
 function finish(eventId,status='handled',note=''){const e=data.events.find(e=>e.id===eventId&&e.status==='inflight');if(!e)return false;if(!['handled','interrupted','cancelled'].includes(status))throw Error('Invalid event result');e.status=status;e.note=clip(note,180);e.finished=clock();save();return true;}
 function retry(eventId,delay=1000){const e=data.events.find(e=>e.id===eventId&&e.status==='inflight');if(!e)return false;e.status='pending';e.notBefore=clock()+Math.max(1000,Number(delay)||0);save();return true;}
 function cancelEvents(reason,predicate){if(!predicate)generation++;for(const e of data.events)if(['pending','inflight'].includes(e.status)&&(!predicate||predicate(e))){e.status='cancelled';e.note=clip(reason,180);e.finished=clock();}if(!save()){try{storage?.removeItem(KEY);}catch(e){}}}
 function intention({id:knownId,origin='self',title,status='considering',reason='',dueAt=null,evidenceIds=[]}={}){
  if(!ORIGINS.includes(origin)||!['considering','accepted','deferred','declined','progress','reported_complete','cancelled','needs_review'].includes(status))throw Error('Invalid intention');
  let item=knownId&&data.intentions.find(i=>i.id===knownId);
  if(!Array.isArray(evidenceIds)||evidenceIds.length>8)throw Error('Use up to eight recorded evidence IDs.');
  const evidence=evidenceIds.map(eid=>data.evidence.find(e=>e.id===eid)).filter(Boolean);
  if(status==='reported_complete'&&(!evidence.length||evidence.length!==evidenceIds.length||evidence.some(e=>!e.ok)))throw Error('Completion needs successful recorded evidence IDs; intention alone is not completion.');
  if(status==='deferred'&&(!Number.isFinite(dueAt)||dueAt<=clock()))throw Error('Deferred intentions need a future review time.');
  if(['declined','deferred'].includes(status)&&!clip(reason,500))throw Error('Give a concrete reason.');
  if(!item){if(data.intentions.filter(i=>!['reported_complete','declined','cancelled'].includes(i.status)).length>=64)throw Error('Intention list is full; resolve an existing item first.');item={id:knownId||id('intent'),origin,title:clip(title,240),created:clock(),history:[]};if(!item.title)throw Error('Name the intention');data.intentions.push(item);}
  if(item.origin!==origin)throw Error('Intention origin cannot change');
  Object.assign(item,{status,reason:clip(reason,500),dueAt:status==='deferred'?dueAt:null,updated:clock(),evidenceIds:evidence.map(e=>e.id),physicalArrivalVerified:false});
  item.history.push({at:clock(),status,reason:item.reason,evidenceIds:item.evidenceIds});item.history=item.history.slice(-12);save();return {...copy(item),durable:!error,storageError:error||undefined};
 }
 function evidence(tool,result,{ok=false,source='tool_report'}={}){try{const report=JSON.parse(String(result));if(report?.error||report?.ok===false||report?.accepted===false||report?.active===true||report?.accepted===true)ok=false;}catch(e){}const e={id:id('evidence'),tool:clip(tool,60),summary:clip(result,700),ok:ok===true,source:clip(source,40),at:clock(),physicalArrivalVerified:false};data.evidence.push(e);save();return copy(e);}
 function syncTask(task){if(!task?.id||!['owner','self'].includes(task.source))return;const key='task:'+task.id;const old=data.intentions.find(i=>i.id===key);
  const signature=JSON.stringify([task.status,task.updated,task.title]);if(old?.taskSignature===signature)return;
  const status=task.status==='complete'?'reported_complete':task.status==='blocked'||task.status==='paused_improvement'?'needs_review':['cancelled','revised'].includes(task.status)?'cancelled':'accepted';
  const reason=clip(task.evidence?.at(-1)?.text||task.why,500);
  try{const report=status==='reported_complete'?evidence('update_task',reason,{ok:true,source:'task_report_not_independently_verified'}):null;
   intention({id:key,origin:task.source,title:task.title,status,reason,evidenceIds:report?[report.id]:[]});const item=data.intentions.find(i=>i.id===key);item.taskSignature=signature;item.source='task_record';item.title=clip(task.title,240);save();}catch(e){error=e.message;}
 }
 function snapshot(){return {...copy(data),error,durable:!error};}
 const brief=i=>({id:i.id,origin:i.origin,title:clip(i.title,160),status:i.status,reason:clip(i.reason,180),dueAt:i.dueAt,evidenceIds:i.evidenceIds,physicalArrivalVerified:false});
 function inspect({offset=0,limit=8,id:requestedId}={}){
  if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>16)return {ok:false,error:'Use a nonnegative offset and limit 1 to 16.'};
  const items=[...data.intentions].sort((a,b)=>b.updated-a.updated),selected=requestedId?items.filter(i=>i.id===requestedId):items.slice(offset,offset+limit);
  return {total:items.length,nextOffset:!requestedId&&offset+limit<items.length?offset+limit:null,intentions:copy(selected.map(brief)),
   ...(requestedId?{evidence:copy(data.evidence.filter(e=>selected.some(i=>i.evidenceIds?.includes(e.id))))}:{}),storageError:error||undefined};
 }
 function context(){return {pendingEvents:data.events.filter(e=>e.status==='pending').length,
  intentions:copy(data.intentions.filter(i=>!['reported_complete','declined','cancelled'].includes(i.status)).slice(-6).map(brief)),
  recentDecisions:copy(data.intentions.filter(i=>['reported_complete','declined'].includes(i.status)).slice(-2).map(brief)),
  interruptedEvents:copy(data.events.filter(e=>e.status==='interrupted').slice(-2).map(e=>({id:e.id,origin:e.origin,kind:e.kind,text:clip(e.text,200),note:e.note}))),storageError:error||undefined};}
 save();return {enqueue,peek,take,finish,retry,cancelEvents,intention,evidence,syncTask,snapshot,context,inspect,generation:()=>generation};
}
root.OwlIntentions={create};
if(typeof module!=='undefined'&&module.exports)module.exports=root.OwlIntentions;
else{
 let storage;try{storage=root.localStorage;}catch(e){}
 root.INTENTIONS=create({storage});
 root.queueAgentEvent=(text,options)=>{const id=root.INTENTIONS.enqueue(text,options);root.flightRecord?.('event',{origin:options?.origin||'system',status:'pending',ok:Boolean(id)});return id;};
 root.pendingAgentEvent=()=>root.INTENTIONS.peek(typeof AUTONOMY==='undefined'||AUTONOMY.enabled);
 root.cancelAgentEvents=(reason,predicate)=>root.INTENTIONS.cancelEvents(reason,predicate);
}
})(typeof window==='undefined'?globalThis:window);
