const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=require('node:path').join(__dirname,'../app/src/main/assets/')+require('node:path').sep;
const source=fs.readFileSync(root+'walk-stream.js','utf8'),nav=require(root+'navigation-vision.js');
async function scenario(mode){
 let now=1000,walks=0,checks=0,turns=0,halt=0;
 const makeView=()=>({path:'clear',floor_visible:true,steering:'right',capturedAt:now-100,cameraFacing:'front',headGeneration:7});
 let old=makeView();if(mode==='stale')old.capturedAt=-1500;if(mode==='old-heading')old.headingCapturedAt=-1500;if(mode==='camera')old.cameraFacing='back';
 const box={Date,Promise,AbortController,OwlNavigation:nav,APP:{resting:false,settings:false},MIND:{on:false},NW:{running:false},S:{cameraFacing:'front'},HEAD:{generation:7},CHANNEL_SETUP:{generation:1},
 bodyControllerReady:()=>true,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),walkVisionClock:()=>now,
 walkNavigationError:(kind,msg)=>Object.assign(Error(msg),{navigationKind:kind}),assertWalkingHeadView:view=>assert.equal(view.cameraFacing,'front'),
 runNamedForwardWalk:async opts=>{walks++;opts.sessionGuard();if(walks>1)return 'done';throw Object.assign(Error('correction'),{courseCorrection:'right',completedCycles:1,correctionView:old});},
 checkNamedWalkPath:async()=>{checks++;return makeView();},
 runDriveTurn:async(dir,opts)=>{if(mode==='expired-in-info')now+=2000;if(mode==='owner-stop')box.APP.resting=true;opts.sessionGuard();opts.beforeStart();turns++;},
 channelCommand:async name=>{assert.equal(name,'turn_halt');halt++;},queueMicrotask,mindTick(){}};
 vm.createContext(box);vm.runInContext(source,box);box.startWalkingStream({target:'doorway'});await vm.runInContext('WALK_STREAM.session.done',box);
 if(mode==='fresh'){assert.equal(checks,0);assert.equal(turns,1);}
 if(['stale','old-heading','camera'].includes(mode)){assert.equal(checks,1);assert.equal(turns,1);}
 if(['expired-in-info','owner-stop'].includes(mode)){assert.equal(turns,0);assert.equal(halt,1);}
 if(mode==='owner-stop')assert.equal(walks,1);else assert.equal(walks,2);
}
(async()=>{for(const mode of ['fresh','stale','old-heading','camera','expired-in-info','owner-stop'])await scenario(mode);console.log('PASS fresh correction handoff avoids duplicate inference; stale/old-heading/wrong-camera views rechecked; expiration during calibration and owner Stop prevent turn.');})().catch(e=>{console.error(e);process.exitCode=1;});
