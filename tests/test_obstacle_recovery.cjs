const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path');
const root=path.join(__dirname,'../app/src/main/assets'),stream=fs.readFileSync(path.join(root,'walk-stream.js'),'utf8'),named=fs.readFileSync(path.join(root,'named-walk.js'),'utf8');
const tick=()=>new Promise(setImmediate),blocked=()=>Object.assign(Error('Close box'),{navigationKind:'blocked'});
(async()=>{
 for(const cancel of [false,true]){
  let forwards=0,backs=0,turns=0,pauses=0,rejectMove;const directions=[];
  const b={Date,Promise,AbortController,Number,Set,Math,setTimeout,clearTimeout,queueMicrotask,APP:{resting:false,settings:false},S:{manualDisconnect:false},MIND:{on:false},NW:{running:false},HEAD:{generation:1},CHANNEL_SETUP:{generation:1},bodyControllerReady:()=>true,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),walkVisionClock:()=>1000,rangeWalkingSelected:()=>true,walkCameraForDirection:d=>d==='backward'?'back':'front',
   runNamedForwardWalk:async o=>{o.sessionGuard();directions.push(o.direction);
    if(o.direction==='backward'){backs++;assert.equal(o.cycles,1);assert.equal(o.continuous,false);assert.equal(vm.runInContext('WALK_STREAM.session.cameraFacing',b),'back');if(cancel)await new Promise((_,r)=>rejectMove=r);o.sessionGuard();return 'checked rear step';}
    vm.runInContext("WALK_STREAM.session.cameraFacing='front'",b);forwards++;if(backs<2)throw blocked();return new Promise((_,r)=>rejectMove=r);
   },
   checkNamedWalkPath:async(d,g)=>{g();assert.equal(d,'forward');assert.equal(vm.runInContext('WALK_STREAM.session.cameraFacing',b),'front');return {direction:'none',floor_visible:false,sweep_clear:false,capturedAt:1000};},
   runDriveTurn:async()=>turns++,channelCommand:async()=>{rejectMove?.(Error('Owner Stop'));return {};}
  };vm.createContext(b);vm.runInContext(stream,b);b.walkRecoveryPause=async(ms,g)=>{pauses++;g();};b.startWalkingStream({target:'bench'});await tick();
  assert.equal(backs,cancel?1:2);assert.equal(pauses,0,'productive recovery does not back off');assert.equal(turns,0);if(!cancel)assert.equal(b.walkingStreamStatus().recoveryBacksteps,2);
  await b.stopWalkingStream('Owner Stop');assert.equal(b.walkingStreamStatus().active,false);assert.equal(vm.runInContext('WALK_STREAM.session.cameraFacing',b),'front');const count=forwards;await tick();assert.equal(forwards,count,'late backstep cannot restart');
 }
 const b={};vm.createContext(b);vm.runInContext(named.slice(0,named.indexOf("$('#btnNamedWalkSave').onclick=")),b);
 const view={direction:'left',floor_visible:true,sweep_clear:true,evidence:'Nearby support floor is open'};
 assert.equal(b.parseWalkDetour(JSON.stringify(view),'right').direction,'none');
 assert.equal(b.parseWalkDetour(JSON.stringify({...view,preferred_blocked:true}),'right').direction,'left');
 const frameCode=named.slice(named.indexOf('  // A newly switched Android camera'),named.indexOf('  // Navigation must honor the selected route'));
 for(const mode of ['warmup','black','stop']){
  let now=0,frames=0;const env={setTimeout,clearTimeout,walkVisionClock:()=>now,walkNavigationError:(k,m)=>Object.assign(Error(m),{navigationKind:k}),cameraGuard:()=>{if(mode==='stop'&&frames===2)throw Error('Owner Stop');},document:{createElement:()=>({getContext:()=>({drawImage(){},getImageData:()=>({data:[frames>=3&&mode!=='black'?100:0,0,0,255]})})})},video:{requestVideoFrameCallback:cb=>{frames++;now+=100;queueMicrotask(cb);return frames;},cancelVideoFrameCallback(){}}};
  vm.createContext(env);const p=vm.runInContext('(async()=>{'+frameCode+'})()',env);
  if(mode==='warmup'){await p;assert.equal(frames,3);}else await assert.rejects(p,mode==='stop'?/Owner Stop/:/stayed black/);
 }
 console.log('PASS blocked-target precedence, checked rear steps, camera ownership, Stop cancellation, retained turn side, real-frame camera warmup and darkness refusal.');
})().catch(e=>{console.error(e);process.exitCode=1;});
