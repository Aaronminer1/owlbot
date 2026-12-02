const assert=require('node:assert/strict'),{create}=require('../app/src/main/assets/flight-recorder.js');
let now=360000000,mono=0,writes=0,scheduled;
const saved=new Map(),storage={getItem:k=>saved.get(k),setItem:(k,v)=>{writes++;saved.set(k,v);}};
const options={storage,clock:()=>now,mono:()=>mono,schedule:fn=>{scheduled=fn;return 1;},cancel(){}};
let r=create(options);
for(let n=0;n<700;n++){mono++;r.record('vision',{route:'configured-provider',latencyMs:1200,prompt:'PRIVATE',key:'SECRET',url:'https://private.invalid',frame:'image',target:'bedroom',constructor:'UNKNOWN'});}
assert.equal(r.snapshot().count,600);assert.equal(writes,0,'metadata writes are debounced');scheduled();assert.equal(writes,1);
assert.doesNotMatch(JSON.stringify(r.snapshot()),/PRIVATE|SECRET|private.invalid|image|bedroom|UNKNOWN/);
r=create(options);assert.equal(r.snapshot().count,600);now+=4*86400000;assert.equal(r.snapshot().count,0);
r.observeController({controller:{uptime_ms:400,reset_cause:2,wifi_rssi_dbm:-65},named_walk:{run_id:3,running:true,completed_cycles:1}});
let count=r.snapshot().count;r.observeController({controller:{uptime_ms:500,reset_cause:2,wifi_rssi_dbm:-65},named_walk:{run_id:3,running:true,completed_cycles:1}});assert.equal(r.snapshot().count,count,'unchanged polls do not fill the ring');
r.observeController({controller:{uptime_ms:10,reset_cause:3},named_walk:{run_id:0,running:false}});
assert.equal(r.snapshot().rows.at(-1).uptimeRegressed,true,'records observed uptime regression, not a claimed brownout diagnosis');
assert.equal(r.snapshot().rows[0].rssiDbm,-65);
r.clear();assert.equal(r.snapshot().count,0);assert.equal(create(options).snapshot().count,0);
const broken=create({...options,storage:{getItem:()=>null,setItem(){throw Error('quota SECRET');}}});broken.record('stop',{ok:false});broken.flush();assert.match(broken.snapshot().error,/in memory only/);assert.doesNotMatch(broken.snapshot().error,/SECRET/);
console.log('PASS bounded metadata-only recorder: field allowlist, retention, restart, debounce, controller changes, clear and storage failure.');
