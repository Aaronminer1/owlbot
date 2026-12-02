const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/walk-stream.js'),'utf8');
const tick=()=>new Promise(setImmediate),clone=x=>JSON.parse(JSON.stringify(x));
function fixture({warm=true,blocked=false,unconfirmed=false}={}){
 let clock=1000,level=warm?2:0,runs=0,frames=0,moves=0,opens=0,pending,ready=true,openResult=true,afterPause=()=>{};
 const info={channel_state:{channels:[{channel:0,name:'leg',enabled:true,calibrated:true,a_us:1200,b_us:1800}],active:null,queued:0},walk_plan:{steps:[{channel:0,position:'Up'}]},named_walk:{protocol:2,inline_steering:1,running:false}};
 const b={Date:class extends Date{static now(){return clock;}},Promise,AbortController,setTimeout,clearTimeout,queueMicrotask,
 APP:{resting:false,settings:false},MIND:{on:true},NW:{running:false},S:{manualDisconnect:false},CHANNEL_SETUP:{generation:1,saved:clone(info.channel_state.channels)},
 thermalModerate:()=>level>=2,bodyControllerReady:()=>ready,motorControlAvailable:()=>true,ownerBodyMotionProblem:()=>'',ensureMotorControlForAction:()=>({ok:true}),
 navigationCameraFacing:()=> 'front',enableCamera:async facing=>{assert.equal(facing,'front');opens++;return typeof openResult==='function'?openResult():openResult;},
 channelCommand:async name=>{if(name==='info')return clone(info);return {};},repairBodyRuntime:async()=>{ready=true;b.CHANNEL_SETUP.generation++;},
 queueAgentEvent:()=>b.events++,events:0,mindTick(){},
 runNamedForwardWalk:async opts=>{runs++;opts.sessionGuard();opts.onController(info);frames++;
  if(runs===1){moves++;opts.onProgress({completed_cycles:9});throw Object.assign(Error('I cannot proceed: the direction-facing camera is unavailable.'),{navigationKind:warm?'camera_cooling':'camera_unavailable',stopUnconfirmed:unconfirmed});}
  if(blocked)throw Object.assign(Error('bag on new path'),{navigationKind:'blocked'});
  moves++;opts.onProgress({completed_cycles:2});return new Promise(resolve=>pending=resolve);
 }};
 vm.createContext(b);vm.runInContext(source,b);
 b.walkRecoveryPause=async(ms,guard,signal)=>{clock+=ms;await tick();afterPause();guard();if(signal.aborted)throw Error('cancelled');};
 const start=()=>b.startWalkingStream({target:'shelf object',max_seconds:10,allow_detour:false,onRecovery:()=>b.notices++});b.notices=0;
 return {b,start,info,counts:()=>({runs,frames,moves,opens}),cool:()=>level=0,warm:()=>level=2,finish:()=>pending?.('target nearby'),pause:fn=>afterPause=fn,open:fn=>openResult=fn,drop:()=>ready=false};
}
(async()=>{
 const f=fixture();f.start();await tick();assert.equal(f.b.walkingStreamStatus().phase,'waiting_for_camera');
 // Long cooling does not spend the active movement budget, execute tools or
 // repeatedly speak. Recovery remains in the SAME session with the same goal.
 for(let n=0;n<180;n++)await tick();assert.equal(f.counts().moves,1);assert.equal(f.counts().opens,0);assert.equal(f.b.events,0);assert.equal(f.b.notices,1);
 f.cool();for(let n=0;n<10&&f.counts().runs<2;n++)await tick();
 assert.equal(f.counts().runs,2);assert.equal(f.counts().frames,2);assert.equal(f.b.walkingStreamStatus().completedCycles,11);assert.equal(f.b.walkingStreamStatus().id,1);assert.equal(f.b.walkingStreamStatus().target,'shelf object');assert(f.b.walkingStreamStatus().cameraWaitMs>300000);assert.equal(f.b.walkingStreamStatus().cameraRecoveries,1);f.finish();await tick();
 for(const cause of ['stop','sleep','settings','motor','hold','disconnect']){
  const f=fixture();f.start();await tick();
  if(cause==='stop')f.b.cancelWalkingSession('Owner Stop');if(cause==='sleep')f.b.APP.resting=true;if(cause==='settings')f.b.APP.settings=true;if(cause==='motor')f.b.motorControlAvailable=()=>false;if(cause==='hold')f.b.ownerBodyMotionProblem=()=> 'feet still';if(cause==='disconnect')f.b.S.manualDisconnect=true;
  f.cool();await tick();await tick();assert.equal(f.counts().runs,1,cause);assert.equal(f.b.walkingStreamStatus().active,false,cause);
 }
 const late=fixture({warm:false});let resolveOpen;late.open(()=>new Promise(r=>resolveOpen=r));late.start();await tick();late.b.cancelWalkingSession('Owner Stop');resolveOpen(true);await tick();assert.equal(late.counts().runs,1);
 const veto=fixture({blocked:true});veto.start();await tick();veto.cool();for(let n=0;n<10&&veto.counts().runs<2;n++)await tick();assert.equal(veto.counts().moves,1);veto.b.cancelWalkingSession();await tick();
 const changed=fixture();changed.start();await tick();changed.info.walk_plan.steps[0].position='Down';changed.cool();for(let n=0;n<10&&changed.b.walkingStreamStatus().active;n++)await tick();assert.equal(changed.counts().moves,1);assert.match(changed.b.walkingStreamStatus().outcome,/calibration or gait changed/);
 const lost=fixture();lost.start();await tick();lost.drop();await tick();await tick();lost.cool();for(let n=0;n<10&&lost.counts().runs<3;n++)await tick();assert.equal(lost.b.walkingStreamStatus().connectionRecoveries,1);lost.finish();await tick();
 // Camera loss in a stopped steering recheck must use the same recovery.
 const correction=fixture();let correctionRuns=0,finishCorrection;
 correction.b.runNamedForwardWalk=async opts=>{correctionRuns++;opts.sessionGuard();opts.onController(correction.info);if(correctionRuns===1)throw Object.assign(Error('realign'),{courseCorrection:'right',completedCycles:3});return new Promise(r=>finishCorrection=r);};
 correction.b.checkNamedWalkPath=async()=>{throw Object.assign(Error('camera cooling during correction'),{navigationKind:'camera_cooling'});};
 correction.start();await tick();assert.equal(correction.b.walkingStreamStatus().phase,'waiting_for_camera');correction.cool();
 for(let n=0;n<10&&correctionRuns<2;n++)await tick();assert.equal(correctionRuns,2);assert.equal(correction.b.walkingStreamStatus().completedCycles,3);finishCorrection('target nearby');await tick();
 // A fluctuating thermal level cannot reopen the camera on the first dip.
 const flapping=fixture();flapping.start();await tick();flapping.cool();await tick();flapping.warm();await tick();flapping.cool();await tick();assert.equal(flapping.counts().opens,0);
 for(let n=0;n<10&&flapping.counts().runs<2;n++)await tick();assert.equal(flapping.counts().runs,2);flapping.finish();await tick();
 const badStop=fixture({unconfirmed:true});badStop.start();await tick();assert.equal(badStop.b.walkingStreamStatus().active,false);assert.equal(badStop.counts().opens,0);
 assert.equal(f.b.walkNavigationFailure(Error('I cannot proceed: the direction-facing camera is unavailable.')).kind,'camera_unavailable');
 console.log('PASS: retained camera recovery, long cooling, one notification/no model event, fresh path veto, calibration continuity, cancellation and late reopen, connection handoff, unconfirmed halt refusal.');
})().catch(e=>{console.error(e);process.exitCode=1;});
