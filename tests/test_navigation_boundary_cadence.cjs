const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/named-walk.js'),'utf8');
const b={Promise};vm.createContext(b);vm.runInContext(source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick=")),b);
// Deterministic replay of the observed 2.2 s gait and cloud latencies. This
// models approval expiry at the physical boundary, not just receipt of a grant.
(async()=>{
 let now=0,cycle=0,waiting=false,nextBoundary=2200,grantCycle=-1,expiry=0,task=null,checks=0,waitMs=0,lastPoll=-1000,halts=0;
 const latencies=[1524,2010,1795,1716,1902,1789,1578,2103,1802,2010,1976,1683];
 const worker=b.createWalkPreviewWorker({clock:()=>now,guard(){},halt:async()=>halts++,
  check:()=>new Promise(resolve=>{assert.equal(task,null,'never overlap cloud requests');task={at:now+latencies[checks++%latencies.length],resolve,capturedAt:now};}),
  grant:async(boundary,left,view)=>{assert(now-view.capturedAt<2500,'only fresh frames may grant');grantCycle=cycle+(waiting?0:1);expiry=view.capturedAt+2500;return {approvedBoundary:grantCycle};}});
 worker.request(1);
 for(now=0;now<60000&&cycle<10;now+=20){
  if(task&&now>=task.at){const t=task;task=null;t.resolve({capturedAt:t.capturedAt});for(let i=0;i<8;i++)await Promise.resolve();}
  if(!waiting&&now>=nextBoundary){cycle++;if(cycle>=10)break;if(grantCycle===cycle&&now<expiry)nextBoundary=now+2200;else waiting=true;}
  if(waiting){waitMs+=20;if(grantCycle===cycle&&now<expiry){waiting=false;nextBoundary=now+2200;}}
  if(now-lastPoll>=140){lastPoll=now;worker.request(cycle+(waiting?0:1),waiting);for(let i=0;i<8;i++)await Promise.resolve();}
 }
 worker.close();assert.equal(cycle,10);assert.equal(halts,0);assert.equal(waitMs,0,'capturing before consumption must not create full-inference stalls in this recorded cadence');assert(checks<=11,'avoid redundant cloud calls for already granted strides');
 console.log('PASS measured-latency replay: ten strides, unchanged approval expiry, no avoidable waits or overlapping requests.');
})().catch(e=>{console.error(e);process.exitCode=1;});
