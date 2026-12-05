const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.join(__dirname,'../app/src/main/assets'),named=fs.readFileSync(path.join(root,'named-walk.js'),'utf8'),stream=fs.readFileSync(path.join(root,'walk-stream.js'),'utf8');
const tick=()=>new Promise(setImmediate);
(async()=>{
 const p={};vm.createContext(p);vm.runInContext(named.slice(0,named.indexOf("$('#btnNamedWalkSave').onclick=")),p);
 const yes={target_visible:true,target_evidence:'White model car on the bottom shelf',approach_visible:true,intervening_obstacle:false,at_destination:true,evidence:'At the nearby floor in front of this shelf'};
 assert(p.parseWalkArrival(JSON.stringify(yes)).at_destination);
 for(const patch of [{target_visible:false},{approach_visible:false},{intervening_obstacle:true},{at_destination:false}])assert(!p.parseWalkArrival(JSON.stringify({...yes,...patch})).at_destination);
 for(const patch of [{at_destination:'true'},{evidence:''},{target_evidence:null}])assert.throws(()=>p.parseWalkArrival(JSON.stringify({...yes,...patch})),/incomplete/);
 // Already there / camera blocked / sonar blocked / moving candidate all reach
 // the same fresh arrival decision before any detour or backward command.
 for(const mode of ['already','camera','sonar','candidate','obstacle','cancel']){
  let runs=0,checks=0,turns=0,detours=0,rejectWalk,releaseView;
  const b={Date,Promise,AbortController,Number,Set,Math,setTimeout,clearTimeout,queueMicrotask,APP:{resting:false,settings:false},S:{manualDisconnect:false},MIND:{on:false},NW:{running:false},HEAD:{generation:1},CHANNEL_SETUP:{generation:1},bodyControllerReady:()=>true,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),walkVisionClock:()=>1000,rangeWalkingSelected:()=>true,
   checkWalkingArrival:async(d,g,signal,target)=>{g();assert.equal(target,'car shelf');checks++;if(checks===2&&mode==='cancel')await new Promise(r=>releaseView=r);g();return {...yes,at_destination:mode==='already'||(checks>1&&mode!=='obstacle'),capturedAt:1000};},
   runNamedForwardWalk:async o=>{runs++;o.sessionGuard();if(runs===1){o.onProgress({completed_cycles:8});throw mode==='candidate'?Object.assign(Error('nearby destination'),{arrivalCandidate:true}):Object.assign(Error('blocked'),{navigationKind:'blocked',rangeStop:mode==='sonar'});}return new Promise((_,r)=>rejectWalk=r);},
   checkNamedWalkPath:async(d,g,signal,o)=>{g();assert(o.detour);detours++;return {direction:'left',floor_visible:true,sweep_clear:true,capturedAt:1000,headGeneration:1};},
   runDriveTurn:async(d,o)=>{o.beforeStart();turns++;},channelCommand:async()=>{rejectWalk?.(Error('Owner Stop'));return {};}
  };
  vm.createContext(b);vm.runInContext(stream,b);b.startWalkingStream({target:'car shelf'});await tick();
  if(mode==='cancel'){const stopped=b.stopWalkingStream('Owner Stop');releaseView();await stopped;assert(!b.walkingStreamStatus().arrivalConfirmed);assert.equal(turns,0);continue;}
  if(mode==='obstacle'){assert.equal(turns,1);assert.equal(detours,1);assert(!b.walkingStreamStatus().arrivalConfirmed);await b.stopWalkingStream('Owner Stop');continue;}
  const s=b.walkingStreamStatus();assert.equal(s.active,false,mode);assert.equal(s.arrivalConfirmed,true,mode);assert.equal(s.arrival.basis,'fresh_stationary_camera');assert.equal(s.physicalArrivalVerified,false);assert.equal(turns,0);assert.equal(detours,0);assert.equal(runs,mode==='already'?0:1);assert.match(b.walkingStreamSpeech(s),/stopped to take a look/);
 }
 console.log('PASS arrival identity and approach evidence, no intervening-obstacle false arrival, startup/moving/camera/sonar arrival, detour precedence, and Stop during confirmation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
