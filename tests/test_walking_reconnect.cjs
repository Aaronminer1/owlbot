const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=require('node:path').join(__dirname,'../app/src/main/assets/')+require('node:path').sep;
const source=fs.readFileSync(root+'walk-stream.js','utf8');
const tick=()=>new Promise(setImmediate);
const clone=x=>JSON.parse(JSON.stringify(x));
function fixture({offline=false,attempts=0,changed=false,blocked=false}={}){
 let ready=!offline,runs=0,repairs=0,pending,clock=1000,frames=0,walkCommands=0;
 const commands=[];
 const info={channel_state:{channels:[{channel:0,name:'leg',enabled:true,calibrated:true,a_name:'Up',b_name:'Down',a_us:1200,b_us:1800,center_us:1500}],active:null,queued:0},walk_plan:{steps:[{channel:0,position:'Up'}],speed_us_s:1600},named_walk:{protocol:2,inline_steering:1,running:false},named_turn:{running:false}};
 const b={Date:class extends Date{static now(){return clock;}},Promise,AbortController,Number,Set,Math,setTimeout,clearTimeout,queueMicrotask,
 APP:{resting:false,settings:false},MIND:{on:false},S:{manualDisconnect:false},NW:{running:false},CHANNEL_SETUP:{generation:1,saved:clone(info.channel_state.channels)},
 bodyControllerReady:()=>ready,motorControlAvailable:()=>true,ensureMotorControlForAction:()=>({ok:true}),mindTick(){},
 repairBodyRuntime:async()=>{repairs++;clock+=7000;if(repairs>attempts){ready=true;b.CHANNEL_SETUP.generation++;if(changed)info.channel_state.channels[0].a_us++;}return {ok:ready};},
 channelCommand:async name=>{commands.push(name);if(name==='info')return clone(info);return {};},
 runNamedForwardWalk:async opts=>{runs++;opts.sessionGuard();opts.onController(info);frames++;if(blocked&&runs>1)throw Object.assign(Error('bag blocks the new view'),{navigationKind:'blocked'});walkCommands++;opts.onProgress({completed_cycles:runs===1?3:1});return new Promise((resolve,reject)=>pending={resolve,reject,opts});}
 };
 vm.createContext(b);vm.runInContext(source,b);
 b.walkRecoveryPause=async(ms,guard,signal)=>{clock+=ms;await tick();guard();if(signal.aborted)throw Error('cancelled');};
 const start=()=>b.startWalkingStream({target:'car',max_seconds:10,allow_detour:false});
 return {b,start,info,commands,counts:()=>({runs,repairs,frames,walkCommands}),fault:error=>pending.reject(error),drop:()=>{ready=false;pending.reject(Error('ack timeout'));},finish:()=>pending.resolve('target nearby'),setRepair:fn=>b.repairBodyRuntime=fn,setCommand:fn=>b.channelCommand=fn,setReady:v=>ready=v};
}
(async()=>{
 // More than five minutes offline must not exhaust a ten-second active-motion
 // budget. A new path inspection and new run replace the interrupted run.
 const f=fixture({attempts:40});f.start();await tick();f.drop();
 for(let n=0;n<60&&f.counts().runs<2;n++)await tick();
 assert.equal(f.counts().runs,2);assert.equal(f.counts().repairs,41);assert.equal(f.counts().frames,2);
 assert.deepEqual(f.commands.slice(-3),['walk_halt','turn_halt','info']);
 assert.equal(f.b.walkingStreamStatus().target,'car');assert.equal(f.b.walkingStreamStatus().completedCycles,4);
 assert.equal(f.b.walkingStreamStatus().connectionRecoveries,1);assert(f.b.walkingStreamStatus().connectionWaitMs>300000);
 f.finish();await tick();assert.equal(f.b.walkingStreamStatus().active,false);
 // A confirmed lease-fault hold recovers even with a responding transport.
 const named=fs.readFileSync(root+'named-walk.js','utf8');
 for(const cause of ['manual_control_timed_out','walking_supervisor_timed_out']){
  for(const held of [false,true]){
   let first=true;const b={channelCommand:async action=>{if(first){first=false;throw Error(cause);}return {named_walk:{run_id:7,running:false,error:cause,holding_after_fault:held}};}};
   vm.createContext(b);vm.runInContext(named.slice(named.indexOf('async function pollNamedWalkingRun('),named.indexOf('function parseWalkClearance(')),b);
   let fault;try{await b.pollNamedWalkingRun(7,true,()=>{});}catch(e){fault=e;}
   assert.equal(fault.walkingConnection,held);
   if(held){const resumed=fixture();resumed.start();await tick();resumed.fault(fault);await tick();await tick();assert.equal(resumed.counts().runs,2);assert.equal(resumed.counts().frames,2);resumed.finish();await tick();}
  }
 }
 // An already-offline request waits too, without sending motion.
 const offline=fixture({offline:true,attempts:2});offline.start();await tick();assert.equal(offline.counts().walkCommands,0);
 for(let n=0;n<8&&offline.counts().runs<1;n++)await tick();assert.equal(offline.counts().runs,1);offline.finish();await tick();
 // Calibration change never becomes a blind replay.
 const changed=fixture({changed:true});changed.start();await tick();changed.drop();await tick();await tick();
 assert.equal(changed.counts().runs,1);assert.equal(changed.b.walkingStreamStatus().active,false);assert.match(changed.b.walkingStreamStatus().outcome,/calibration or gait changed/);
 // Explicit cancellation wins while an asynchronous reconnect is outstanding.
 for(const reason of ['stop','sleep','motor','disconnect','settings']){
  const f=fixture();let release;f.setRepair(()=>new Promise(r=>release=()=>{f.setReady(true);r({ok:true});}));f.start();await tick();f.drop();await tick();
  if(reason==='stop')f.b.cancelWalkingSession('Owner Stop');
  if(reason==='sleep')f.b.APP.resting=true;
  if(reason==='motor')f.b.motorControlAvailable=()=>false;
  if(reason==='disconnect')f.b.S.manualDisconnect=true;
  if(reason==='settings')f.b.APP.settings=true;
  release();await tick();await tick();assert.equal(f.counts().runs,1,reason);assert.equal(f.b.walkingStreamStatus().active,false,reason);
 }
 // Stop during validation also blocks a late successful info reply.
 const late=fixture();let releaseInfo;late.start();await tick();late.setCommand(async name=>name==='info'?new Promise(r=>releaseInfo=()=>r(clone(late.info))):{});late.drop();await tick();
 late.b.cancelWalkingSession('Owner Stop');releaseInfo();await tick();assert.equal(late.counts().runs,1);
 // The new camera can veto forward motion after reconnect.
 const blocked=fixture({blocked:true});blocked.start();await tick();blocked.drop();await tick();await tick();
 assert.equal(blocked.counts().walkCommands,1);assert(blocked.counts().frames>=2);blocked.b.cancelWalkingSession('Owner Stop');await tick();
 // A transport close no longer impersonates a human Stop.
 const html=fs.readFileSync(root+'growbot-brain.html','utf8');
 const stop=html.slice(html.indexOf('function stopRun('),html.indexOf('\nfunction tick()',html.indexOf('function stopRun(')));
 let cancels=0;const ui={S:{running:false},cancelWalkingSession:()=>cancels++};vm.createContext(ui);vm.runInContext(stop,ui);
 ui.stopRun({connectionLost:true});assert.equal(cancels,0);ui.stopRun();assert.equal(cancels,1);
 assert(html.includes('stopRun({connectionLost:true})'));
 console.log('PASS: indefinite reconnect, retained destination/progress, offline start, halt+configuration validation, fresh path veto, changed calibration refusal, Stop/sleep/motor-off/manual Disconnect/settings and late callback cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
