const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const root=path.join(__dirname,'../app/src/main/assets');
(async()=>{const b={Date,Promise,AbortController,Number,Set,Math,setTimeout,clearTimeout,queueMicrotask,APP:{resting:false,settings:false},S:{manualDisconnect:false},MIND:{on:false},NW:{running:false},HEAD:{generation:1},CHANNEL_SETUP:{generation:1},bodyControllerReady:()=>true,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),walkVisionClock:()=>1000,rangeWalkingSelected:()=>true,
 runNamedForwardWalk:async o=>{o.sessionGuard();throw Object.assign(Error('The local sensor stopped at the destination'),{navigationKind:'blocked',rangeStop:true});},
 checkNamedWalkPath:async(d,g,signal,opts)=>{g();assert.equal(opts.rangeStopped,true);return {direction:'none',floor_visible:false,sweep_clear:false,destination_obstacle:true,capturedAt:1000};},
 runDriveTurn:async()=>assert.fail('No turn past the requested destination'),channelCommand:async()=>({})};
 vm.createContext(b);vm.runInContext(fs.readFileSync(path.join(root,'walk-stream.js'),'utf8'),b);b.startWalkingStream({target:'workbench'});await new Promise(setImmediate);
 const s=b.walkingStreamStatus();assert.equal(s.active,false);assert.equal(s.physicalArrivalVerified,false);assert.match(s.outcome,/Destination appears/);assert.equal(s.recoveryBacksteps,0);
 console.log('PASS local range stop plus fresh destination image ends approach for inspection without claiming measured arrival.');
})().catch(e=>{console.error(e);process.exitCode=1;});
