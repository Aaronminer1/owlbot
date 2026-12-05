const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'../app/src/main/assets');
const source=fs.readFileSync(path.join(root,'named-walk.js'),'utf8');
const code=source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick="));
(async()=>{
 let now=4000,cycles=0,running=false,checks=0,resolveView,calls=[];
 const box={Date,Promise,AbortController,APP:{resting:false,settings:false},CHANNEL_SETUP:{generation:1,live:false,busy:false},SPATIAL:{cfg:{enabled:true,mount:'body',frontOffsetMm:50}},
  bodyControllerReady:()=>true,$:id=>({value:({'#walkMotionSupervisor':'ultrasonic','#walkRangeStopCm':'30'})[id]||'',textContent:''}),
  setTimeout:f=>{now+=125;f();},startNamedMotionLease:()=>()=>{},
  channelCommand:async(name,args)=>{calls.push(name);
   if(name==='info'&&!running)return {named_walk:{available:true,protocol:2,smooth_walk:true,moving_vision:true,visual_continuous:true,range_guard_protocol:1}};
   if(name==='walk_run'){running=true;assert.equal(args.bench,false);assert.equal(args.range_guard.stop_mm,300);assert.equal(args.range_guard.front_offset_mm,50);return {named_walk:{run_id:8,cycles:1,continuous:true,supervision:'ultrasonic'}};}
   if(name==='walk_keepalive')return {named_walk:{run_id:8,running:true,continuous:true,completed_cycles:++cycles,waiting_for_vision:false}};
   if(name==='walk_halt')return {};
   throw Error('Unexpected command '+name);
  }};
 vm.createContext(box);vm.runInContext(code,box);box.walkVisionClock=()=>now;
 box.checkNamedWalkPath=async()=>({capturedAt:now-3500});
 box.checkNamedWalkPathAligned=async()=>{checks++;return new Promise(r=>resolveView=r);};
 await assert.rejects(box.runNamedForwardWalk({continuous:true,sessionGuard:()=>{if(cycles>=100)throw Error('Owner Stop');}}),/Owner Stop/);
 assert.equal(calls.filter(x=>x==='walk_run').length,1);assert.equal(cycles,100);
 assert.equal(checks,1,'one nonblocking background scene request, not a call each stride');
 assert(!calls.includes('walk_preview'));assert(!calls.includes('walk_continue'));
 const haltCount=calls.filter(x=>x==='walk_halt').length;
 resolveView({capturedAt:now});await new Promise(setImmediate);
 assert.equal(calls.filter(x=>x==='walk_halt').length,haltCount,'late photo after Stop cannot act');
 assert.throws(()=>box.rangeWalkingConfig({named_walk:{range_guard_protocol:0}}),/Update the Pico/);
 box.SPATIAL.cfg.mount='head';assert.throws(()=>box.rangeWalkingConfig({named_walk:{range_guard_protocol:1}}),/fixed to the body/);
 assert.equal(box.rangeWalkingFailure({error:'range_obstacle'}).navigationKind,'blocked');
 assert.equal(box.rangeWalkingFailure({error:'range_unavailable'}).navigationKind,'range_unavailable');
 // A scene hazard is a stop request; a pending cloud call never prevents the
 // independent controller poll/lease loop above from progressing.
 let t=0,halts=0;
 const monitor=box.createRangeSceneMonitor({clock:()=>t,guard(){},halt:async()=>halts++,check:async()=>{throw Object.assign(Error('visible obstacle'),{navigationKind:'blocked'});}});
 t=6000;monitor.tick();await monitor.wait();assert.equal(halts,1);assert.equal(monitor.error().navigationKind,'blocked');
 let finish;
 const late=box.createRangeSceneMonitor({clock:()=>t,guard(){},halt:async()=>halts++,check:()=>new Promise(r=>finish=r)});
 t=12000;late.tick();late.close();finish({capturedAt:t});await late.wait();assert.equal(halts,1);
 const silent=box.createRangeSceneMonitor({clock:()=>t,guard(){},halt:async()=>halts++,check:async()=>({capturedAt:t})});
 t+=30000;silent.tick();await new Promise(setImmediate);assert.equal(silent.error().navigationKind,'vision_unavailable');assert.equal(halts,2);
 console.log('PASS sensor-mode dispatch, 100 continuous cycles with pending cloud view, no per-cycle grants, legacy/mount refusal, local stop causes, scene hazards and owner cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
