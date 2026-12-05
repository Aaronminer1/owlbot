const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../app/src/main/assets'),named=fs.readFileSync(path.join(root,'named-walk.js'),'utf8'),stream=fs.readFileSync(path.join(root,'walk-stream.js'),'utf8');
const tick=()=>new Promise(setImmediate);
(async()=>{
 const b={Promise};vm.createContext(b);vm.runInContext(named.slice(0,named.indexOf("$('#btnNamedWalkSave').onclick=")),b);
 let now=0,halts=0,checks=0,views=0,resolvePlan;
 const planner=b.createRangeSceneMonitor({clock:()=>now,guard(){},advisory:true,intervalMs:3000,halt:async()=>halts++,onView:()=>views++,check:()=>{checks++;return new Promise(r=>resolvePlan=r);}});
 now=3000;planner.tick();now=4000;planner.tick();assert.equal(checks,1);
 resolvePlan({capturedAt:3000});await planner.wait();assert.equal(views,1);assert.equal(halts,0);
 now=6000;planner.tick();assert.equal(checks,2,'schedule from dispatch, not response plus another interval');planner.close();resolvePlan({capturedAt:6000});await planner.wait();assert.equal(views,1,'closed plans cannot act');
 const route={target_visible:false,target_evidence:'The model car is outside this view',route_location:'unknown',direction:'none',floor_visible:true,sweep_clear:false,evidence:'Open floor but destination outside view'};
 assert.equal(b.parseWalkRoute(JSON.stringify(route)).steering,undefined,'unknown route must not halt clear forward travel');
 const turn={...route,target_visible:true,target_evidence:'White model car on the bottom shelf',route_location:'left',direction:'left',sweep_clear:true};
 const parsed=b.parseWalkRoute(JSON.stringify(turn));assert.equal(parsed.steering,'left');
 assert.equal(b.parseWalkRoute(JSON.stringify({...turn,sweep_clear:false})).steering,undefined);
 const frame={...parsed,capturedAt:1000,cameraFacing:'front',headGeneration:2};
 assert(b.freshWalkingRoutePlan(frame,{now:3499,facing:'front',headGeneration:2}));
 for(const patch of [{now:3500},{now:999},{facing:'back'},{headGeneration:3}])assert(!b.freshWalkingRoutePlan(frame,{now:1500,facing:'front',headGeneration:2,...patch}));
 let failures=0;
 const retry=b.createRangeSceneMonitor({clock:()=>now,guard(){},halt:async()=>halts++,intervalMs:3000,check:async()=>{failures++;throw Object.assign(Error('temporary provider outage'),{navigationKind:'vision_unavailable'});}});
 now+=3000;retry.tick();await retry.wait();assert.equal(halts,0);assert.equal(retry.error(),null);
 now+=3000;retry.tick();await retry.wait();assert.equal(failures,2);
 now+=30000;retry.tick();await tick();assert.equal(halts,1,'camera silence still has a finite bound');
 // End-to-end gait: both delayed cloud requests leave polling and leases running.
 let clock=0,cycles=0,started=false,clearance=0,plans=0;const calls=[],pending=[];
 const g={Date,Promise,AbortController,S:{cameraFacing:'front'},APP:{resting:false,settings:false},CHANNEL_SETUP:{generation:1,live:false,busy:false},SPATIAL:{cfg:{enabled:true,mount:'body',frontOffsetMm:60}},
 bodyControllerReady:()=>true,$:id=>({value:({'#walkMotionSupervisor':'ultrasonic','#walkRangeStopCm':'30'})[id]||'',textContent:''}),
 setTimeout:f=>{clock+=125;f();},startNamedMotionLease:()=>()=>{},channelCommand:async(name,args)=>{calls.push(name);
 if(name==='info')return {named_walk:{available:true,protocol:2,smooth_walk:true,moving_vision:true,visual_continuous:true,range_guard_protocol:1},named_turn:{partial_turn:true}};
 if(name==='walk_run'){started=true;return {named_walk:{run_id:7,cycles:1,continuous:true,supervision:'ultrasonic'}};}
 if(name==='walk_keepalive')return {named_walk:{run_id:7,running:true,continuous:true,completed_cycles:++cycles,waiting_for_vision:false}};
 if(name==='walk_halt')return {};throw Error(name);
 }};vm.createContext(g);vm.runInContext(named.slice(0,named.indexOf("$('#btnNamedWalkSave').onclick=")),g);g.walkVisionClock=()=>clock;
 g.checkNamedWalkPath=async(d,guard,signal,opts)=>{assert.equal(opts.target,'','destination must not bias range clearance');return {capturedAt:clock};};
 g.checkNamedWalkPathAligned=async(d,guard,signal,opts)=>{assert(started);if(opts.routePlan){plans++;assert.equal(opts.target,'car shelf');}else {clearance++;assert.equal(opts.target,'');}return new Promise(r=>pending.push(r));};
 await assert.rejects(g.runNamedForwardWalk({continuous:true,target:'car shelf',courseCorrection:true,sessionGuard:()=>{if(cycles>=100)throw Error('Owner Stop');}}),/Owner Stop/);
 assert.equal(cycles,100);assert.equal(plans,1);assert.equal(clearance,1);assert.equal(calls.filter(c=>c==='walk_run').length,1);
 const count=calls.length;for(const resolve of pending)resolve({...frame,capturedAt:clock});await tick();assert.equal(calls.length,count,'no late dispatch after Stop');
 // A precomputed valid turn transitions without another stationary model call.
 let runs=0,turns=0,rejectWalk,stationaryChecks=0;
 const h={Date,Promise,AbortController,Number,Set,Math,setTimeout,clearTimeout,queueMicrotask,APP:{resting:false,settings:false},S:{cameraFacing:'front'},MIND:{on:false},NW:{running:false},HEAD:{generation:2},CHANNEL_SETUP:{generation:1},bodyControllerReady:()=>true,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),walkVisionClock:()=>1200,rangeWalkingSelected:()=>true,
 freshWalkingRoutePlan:view=>b.freshWalkingRoutePlan(view,{now:1200,facing:'front',headGeneration:2}),assertWalkingHeadView(){},
 runNamedForwardWalk:async o=>{runs++;o.sessionGuard();if(runs===1)throw Object.assign(Error('planned heading'),{courseCorrection:'left',completedCycles:4,correctionView:frame});return new Promise((_,r)=>rejectWalk=r);},
 checkNamedWalkPath:async()=>{stationaryChecks++;throw Error('Unexpected stationary inference');},
 runDriveTurn:async(d,o)=>{assert.equal(d,'left');o.beforeStart();turns++;},channelCommand:async()=>{rejectWalk?.(Error('Owner Stop'));return {};}};
 vm.createContext(h);vm.runInContext(stream,h);h.startWalkingStream({target:'car shelf'});await tick();assert.equal(turns,1);assert.equal(runs,2);assert.equal(stationaryChecks,0);await h.stopWalkingStream('Owner Stop');
 // A real sensor stop is still returned to the gait owner, not mistaken for Wi-Fi loss.
 g.channelCommand=async name=>{if(name==='walk_keepalive')throw Error('no_matching_continuous_walk');return {named_walk:{run_id:7,running:false,error:'range_obstacle'}};};
 assert.equal((await g.pollNamedWalkingRun(7,true,()=>{})).error,'range_obstacle');
 console.log('PASS background route and clearance concurrency, target separation, advisory unknown/stale plans, immediate plan handoff, bounded service retries and Stop cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
