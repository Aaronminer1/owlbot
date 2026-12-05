const assert=require('node:assert/strict'),nav=require('../app/src/main/assets/navigation-vision.js');
function snapshot(t,rate,axis=[0,1,0]){return {sensorMode:'full',motion:{gyroscopeRadS:axis.map(x=>-x*rate*Math.PI/180),gravityMps2:axis.map(x=>x*9.81)},samples:{gyroscopeRadS:{active:true,sampleAt:t},gravityMps2:{active:true,sampleAt:t}}};}
for(const axis of [[0,1,0],[0,0,1],[.6,0,.8]])assert(Math.abs(nav.gyroYaw(snapshot(1000,10,axis),1000).rightRate-10)<1e-9);
for(const sign of [-1,1]){
 const c=nav.createGyroHeading({baseline:.3});let cmd;
 for(let t=0;t<=2000;t+=100){c.sample(snapshot(1000+t,sign*10),1000+t,t);cmd=c.command('right',t);}
 assert(Math.abs(c.status().headingDeg-sign*20)<.01);assert.equal(cmd.pattern,sign>0?'b':'a');
 if(sign>0)assert(cmd.fraction>0,'right drift can cross zero and command an actual left stroke');else assert.equal(cmd.fraction,.32);
 const before=c.status().targetDeg;c.plan({target_visible:false,route_location:'center'},2000);assert.equal(c.status().targetDeg,before,'lost target preserves heading');
 assert.throws(()=>c.sample(snapshot(4000,0),4000,3000),/interrupted/);
}
const c=nav.createGyroHeading({baseline:.3,bias:.2});
for(let t=0;t<=1000;t+=100)c.sample(snapshot(1000+t,.2),1000+t,t);
assert(Math.abs(c.status().headingDeg)<1e-8,'stationary bias removed');
assert(c.plan({target_visible:true,floor_visible:true,sweep_clear:true,route_location:'left',capturedAt:800},1000));assert.equal(c.status().targetDeg,-10);
assert(!c.plan({target_visible:true,floor_visible:true,sweep_clear:true,route_location:'right',capturedAt:-5000},1000));
for(const bad of [{sensorMode:'paused'},{motion:{gyroscopeRadS:[NaN,0,0],gravityMps2:[0,9.81,0]}},{samples:{}}])assert.throws(()=>nav.gyroYaw({...snapshot(1000,0),...bad},1000),/unavailable/);
assert.throws(()=>nav.gyroYaw(snapshot(1000,0),1401),/unavailable/);
// Closed-loop simulation: the body has a constant rightward bias at saved .3.
// Updates apply only every 1.4 s stride, independent of the 100 ms gyro loop.
let yaw=0,rate=4,applied=.3,pending=.3;const controller=nav.createGyroHeading({baseline:.3});
for(let t=0;t<=30000;t+=100){
 controller.sample(snapshot(1000+t,rate),1000+t,t);
 if(t%300===0){const u=controller.command('right',t);pending=(u.pattern==='a'?1:-1)*u.fraction;}
 if(t%1400===0)applied=pending;
 rate=4+30*(applied-.3);yaw+=rate*.1;
}
assert(Math.abs(yaw)<15,'feedback corrects accumulated heading despite boundary delay');
assert(Math.abs(rate)<1,'feedback settles instead of continuing to drift');
console.log('PASS gravity-axis/sign, bias removal, left/right feedback, bounds, lost target retention, stale/gapped readings, and delayed-stride closed-loop simulation.');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/named-walk.js'),'utf8'),b={};vm.createContext(b);vm.runInContext(src.slice(0,src.indexOf("$('#btnNamedWalkSave').onclick=")),b);
let time=1000,callback,reads=0,updates=0,cancelled=0;const abort=new AbortController();
const sampler=b.startWalkingGyroSampler(nav.createGyroHeading(),{read:()=>{reads++;return snapshot(time,5);},guard(){},signal:abort.signal,onSample:()=>updates++,clock:()=>time,wallClock:()=>time,schedule:f=>{callback=f;return 1;},cancel:()=>cancelled++});
for(let i=0;i<20;i++){time+=50;callback();}
assert.equal(reads,21,'gyro sampling continues independently of network poll');assert.equal(updates,21);assert.equal(sampler.error(),null);
abort.abort();time+=50;callback();assert.equal(reads,21);assert.equal(cancelled,1);sampler.close();assert.equal(cancelled,1);
console.log('PASS independent 50 ms sampler, deterministic cancellation and no updates after Stop.');
