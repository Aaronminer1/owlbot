const {create}=require('../../app/src/main/assets/intentions.js');
module.exports=box=>{
 const saved=new Map();
 box.INTENTIONS=create({storage:box.localStorage||{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)}});
 box.queueAgentEvent=(text,options)=>box.INTENTIONS.enqueue(text,options);
 box.pendingAgentEvent=()=>box.INTENTIONS.peek(box.AUTONOMY?.enabled!==false);
 box.cancelAgentEvents=(reason,predicate)=>box.INTENTIONS.cancelEvents(reason,predicate);
 return box.INTENTIONS;
};
