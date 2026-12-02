const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(require('node:path').join(__dirname,'../app/src/main/assets/named-walk.js'),'utf8');
const b={Promise};vm.createContext(b);vm.runInContext(source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick=")),b);
(async()=>{
 for(const latency of [100,800,1800]){
  let now=0,checks=0,resolve;const grants=[],telemetry=[];
  b.flightRecord=(kind,row)=>telemetry.push(row);
  const worker=b.createWalkPreviewWorker({clock:()=>now,guard(){},halt:async()=>{},check:()=>{checks++;return new Promise(r=>resolve=r);},grant:async(boundary,left,view)=>{assert.equal(left,2500-latency);now+=100;grants.push({boundary,capturedAt:view.capturedAt});return {approvedBoundary:boundary};}});
  worker.request(1);worker.request(1);assert.equal(checks,1,'one inference at a time');now=latency;resolve({capturedAt:0});await worker.wait();
  const delay=Math.min(750,Math.max(0,2500-2*(latency+100)-125));
  assert.equal(telemetry.at(-1).refreshDelayMs,delay);
  if(delay>0){now+=delay-1;worker.request(1);assert.equal(checks,1);now++;}
  worker.request(1);assert.equal(checks,2,'slow inference gets an earlier refresh, fast inference keeps the 750 ms ceiling');
  worker.request(2);assert.equal(checks,2,'new boundary cannot overlap pending inference');
  worker.close();resolve({capturedAt:now});await worker.wait();assert.equal(grants.length,1,'Stop discards late results');
 }
 let now=0,calls=0;
 const immediate=b.createWalkPreviewWorker({clock:()=>now,guard(){},halt:async()=>{},check:async()=>{calls++;return {capturedAt:now};},grant:async()=>({})});
 immediate.request(1);await immediate.wait();immediate.request(2);await immediate.wait();assert.equal(calls,2,'new cycle check remains immediate');
 console.log('PASS measured cadence: fast/medium/slow inference, unchanged freshness, one pending check, new-boundary priority and Stop.');
})().catch(e=>{console.error(e);process.exitCode=1;});
