/* Navigation/session layer: one destination owns locomotion until completion,
 * cancellation or a bounded failure. named-walk.js owns the lower-level gait
 * and fresh-camera approvals; drive-robot.js owns calibrated turn execution.
 *
 * Keep goals across blockage and link loss; reused views require fresh matching
 * camera/heading evidence and are never carried through connection recovery.
 * A controller cycle count proves protocol progress, not distance or arrival.
 * Stop aborts pending work, and every resumed await must still pass guard().
 * This file does not write servo calibration or generate joint trajectories.
 * See docs/REVIEW-GUIDE.md for phases, limits and tests. */
const WALK_STREAM={session:null,sequence:0};
function recordWalkingPhase(s){if(typeof flightRecord==='function')flightRecord('phase',{phase:s.phase,run:s.id,cycle:s.completedCycles,recovery:s.connectionRecoveries||0,direction:s.direction,fraction:s.correctionFraction||0});}
function walkingConnectionFailure(error){
  return error?.walkingConnection===true||/ack timeout|socket|connection|transport|offline|not responding|Walk state changed/i.test(String(error?.message||error||''));
}
function walkingStableJson(value){
  if(Array.isArray(value))return '['+value.map(walkingStableJson).join(',')+']';
  if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+walkingStableJson(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
function walkingChannelContract(rows){
  return walkingStableJson((rows||[]).filter(c=>c.enabled).map(c=>Object.fromEntries(['channel','name','a_name','b_name','a_us','b_us','center_us','enabled','calibrated'].map(k=>[k,c[k]]))).sort((a,b)=>a.channel-b.channel));
}
function walkingControllerContract(info){
  if(!Array.isArray(info.channel_state?.channels)||!Array.isArray(info.walk_plan?.steps)||!info.walk_plan.steps.length)throw Error('Controller configuration is incomplete; walking request retained for inspection.');
  return walkingStableJson({channels:walkingChannelContract(info.channel_state.channels),plan:info.walk_plan,protocol:info.named_walk?.protocol,steering:info.named_walk?.inline_steering,rangeProtocol:info.named_walk?.range_guard_protocol});
}
function walkingStreamStatus(s=WALK_STREAM.session){
  return s?{id:s.id,active:s.active,target:s.target,direction:s.direction,startedAt:s.startedAt,
    arrivalConfirmed:!!s.arrival,arrival:s.arrival||null,completedCycles:s.completedCycles||0,outcome:s.outcome||'starting',phase:s.phase||'starting',corrections:s.corrections||0,recoveryBacksteps:s.recoveryBacksteps||0,correctionFraction:s.correctionFraction||0,corridor:s.corridor||'',failureKind:s.failureKind||null,recoveryAttempts:s.recoveryAttempts||0,connectionRecoveries:s.connectionRecoveries||0,connectionWaitMs:s.connectionWaitMs||0,cameraRecoveries:s.cameraRecoveries||0,cameraWaitMs:s.cameraWaitMs||0,goalRetained:Boolean(s.target||s.corridor||s.direction),...(s.requestedStopReason?{requestedStopReason:s.requestedStopReason,stopReasonIsObservation:false}:{}),physicalArrivalVerified:false}:
    {active:false,physicalArrivalVerified:false};
}
function walkNavigationFailure(error){
  if(error?.stopUnconfirmed)return null;
  const reason=String(error?.message||error||'');let kind=error?.navigationKind;
  if(!kind){
    if(/response.*(?:truncated|not valid JSON|invalid structure)|path.*invalid classification|camera.*usable path assessment/i.test(reason))kind='vision_format';
    else if(/direction-facing camera is unavailable|No fresh camera frame arrived/i.test(reason))kind='camera_unavailable';
    else if(/path camera check failed|vision.*timed out/i.test(reason))kind='vision_unavailable';
  }
  return ['blocked','uncertain','heading_uncertain','vision_slow','vision_format','vision_unavailable','camera_unavailable','camera_cooling','range_unavailable'].includes(kind)?{kind,reason,rangeStop:error?.rangeStop===true}:null;
}
async function walkRecoveryPause(ms,guard,signal){
  const deadline=Date.now()+ms;
  while(Date.now()<deadline){
    guard();if(signal?.aborted)throw Error('Walking recovery cancelled.');
    await new Promise((resolve,reject)=>{
      const done=()=>{signal?.removeEventListener('abort',abort);resolve();};
      const timer=setTimeout(done,Math.min(250,deadline-Date.now()));
      const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(Error('Walking recovery cancelled.'));};
      signal?.addEventListener('abort',abort,{once:true});
    });
  }
  guard();
}
function cancelWalkingSession(reason='Owner Stop'){
  const s=WALK_STREAM.session;if(!s?.active)return false;
  s.stopReason=String(reason).slice(0,180);s.active=false;
  NW.abort?.abort();s.correctionAbort?.abort();s.recoveryAbort?.abort();
  return true;
}
// Speech describes the request lifecycle, never raw controller/model payloads.
function walkingStreamSpeech(status){
  if(status?.arrivalConfirmed)return 'I’m at the viewing spot for '+status.target+'. I’ve stopped to take a look.';
  if(status?.active&&status.phase==='waiting_for_connection')return 'I’m reconnecting to my leg controller and keeping the destination.';
  if(status?.active&&status.phase==='waiting_for_camera')return status.failureKind==='camera_cooling'
    ? 'My phone needs to cool. I’m keeping my destination and will check the path again when the camera is ready.'
    : 'I’m reopening my camera and keeping my destination.';
  if(status?.accepted&&status.active)return 'Checking the path before I walk.';
  const reason=String(status?.outcome||status?.error||'');
  const progress=Number(status?.completedCycles)>0;
  const prefix=progress?'Walking stopped. ':'I could not complete the walk. ';
  if(status?.failureKind==='range_unavailable')return prefix+'My distance sensor is not giving a fresh reading. I have kept the destination.';
  if(['vision_slow','vision_format','vision_unavailable'].includes(status?.failureKind))return prefix+'The camera service could not give a usable answer in time. That is not evidence of an obstacle.';
  if(status?.failureKind==='uncertain'||status?.failureKind==='heading_uncertain')return prefix+'The camera view was still unclear. I have kept the walking request.';
  if(/cannot proceed in that direction/i.test(reason)){
    return prefix+'The camera check reported that the next step was blocked or not clearly visible.';
  }
  if(status?.failureKind==='blocked'&&/ultrasonic/i.test(reason))return 'Something is within my stopping distance. I am checking for a way around.';
  if(/Pico|controller|connection|socket|disconnected|offline|not responding/i.test(reason))return prefix+'I lost contact with the leg controller.';
  if(/owner.*stop|person.*stop|course correction requested/i.test(reason))return 'Stopped as requested.';
  if(/^Stopped for inspection; arrival is unverified\./.test(reason))return 'Stopped to take a look.';
  if(/rest|motor authority|paused in Controls/i.test(reason))return prefix+'Movement is paused.';
  if(/reassessment interval/i.test(reason))return 'Walking paused for a route reassessment.';
  if(/repeated steering/i.test(reason))return 'Walking stopped because the course corrections were not making progress.';
  if(/camera|floor|vision|head|image|path|view/i.test(reason))return prefix+'I could not confirm the path with the camera.';
  return prefix+'I could not confirm that the requested walk completed.';
}
function startWalkingStream(args={}){
  if(APP.resting||APP.settings)throw Error('Wake Andrew before walking.');
  if(WALK_STREAM.session?.active||NW.running)throw Error('Already walking; stop before changing course.');
  const motor=ensureMotorControlForAction('start_walking');if(!motor.ok)throw Error(motor.message);
  const direction=args.direction||'forward',target=String(args.target||'').trim();
  if(!['forward','backward'].includes(direction)||target.length>180)throw Error('Use forward/backward and a short visible destination.');
  const seconds=Number(args.max_seconds??300);
  if(!Number.isFinite(seconds)||seconds<10||seconds>600)throw Error('Reassessment interval must be 10–600 seconds.');
  const corridor=String(args.corridor||'').trim();if(corridor.length>240)throw Error('Keep route guidance under 240 characters.');
  const courseCorrection=direction==='forward'&&args.course_correct!==false&&Boolean(target||corridor);
  let generation=typeof CHANNEL_SETUP!=='undefined'?CHANNEL_SETUP.generation:null;
  const expectedChannels=typeof CHANNEL_SETUP!=='undefined'&&CHANNEL_SETUP.saved?.length?walkingChannelContract(CHANNEL_SETUP.saved):null;
  let controllerContract=null;
  const s={id:++WALK_STREAM.sequence,active:true,target,direction,corridor,startedAt:Date.now(),completedCycles:0,corrections:0,phase:'starting',recoveryAttempts:0};
  WALK_STREAM.session=s;recordWalkingPhase(s);
  const eventGeneration=typeof INTENTIONS!=='undefined'?INTENTIONS.generation():null;
  const ownerGuard=(waiting=false)=>{
    if(!s.active||WALK_STREAM.session!==s)throw Error(s.stopReason||'Walking request cancelled.');
    if(APP.resting||APP.settings||(typeof S!=='undefined'&&S.manualDisconnect)||(typeof ownerBodyMotionProblem==='function'&&ownerBodyMotionProblem())||(typeof motorControlAvailable==='function'&&!motorControlAvailable()))throw Error('Walking interrupted by owner pause, rest or motor authority.');
    if(!waiting&&Date.now()-s.startedAt-(s.connectionWaitMs||0)-(s.cameraWaitMs||0)>seconds*1000)throw Error('Walking reassessment interval reached.');
  };
  const guard=()=>{
    ownerGuard();
    if(!bodyControllerReady()||(generation!==null&&CHANNEL_SETUP.generation!==generation))throw Object.assign(Error('Walking controller connection changed.'),{walkingConnection:true});
  };
  const validateController=info=>{
    const contract=walkingControllerContract(info);
    if(expectedChannels&&walkingChannelContract(info.channel_state.channels)!==expectedChannels||controllerContract&&controllerContract!==contract)throw Error('Controller calibration or gait changed; walking request retained for inspection.');
    controllerContract=contract;
  };
  const recoverConnection=async()=>{
    const waitingAt=Date.now();s.phase='waiting_for_connection';recordWalkingPhase(s);s.failureKind='connection';
    s.outcome='Keeping destination; reconnecting to the Pico before a fresh path check.';
    s.recoveryAbort=new AbortController();
    try{
      while(true){
        ownerGuard(true);s.recoveryAttempts++;
        try{
          if(!bodyControllerReady()&&typeof repairBodyRuntime==='function')await repairBodyRuntime('retained walking request reconnect');
          ownerGuard(true);
          if(bodyControllerReady()){
            // Discard any interrupted motion before starting a new, freshly
            // observed approach. Never replay old preview grants or turn calls.
            await channelCommand('walk_halt');ownerGuard(true);
            await channelCommand('turn_halt');ownerGuard(true);
            const info=await channelCommand('info');ownerGuard(true);
            validateController(info);
            if(!info.named_walk?.running&&!info.named_turn?.running&&info.channel_state?.active==null&&!info.channel_state?.queued){
              generation=typeof CHANNEL_SETUP!=='undefined'?CHANNEL_SETUP.generation:null;
              s.failureKind=null;s.phase='rechecking';s.connectionRecoveries=(s.connectionRecoveries||0)+1;recordWalkingPhase(s);
              return;
            }
          }
        }catch(error){ownerGuard(true);if(!walkingConnectionFailure(error)&&bodyControllerReady())throw error;}
        await walkRecoveryPause(3000,()=>ownerGuard(true),s.recoveryAbort.signal);
      }
    }finally{s.connectionWaitMs=(s.connectionWaitMs||0)+(Date.now()-waitingAt);s.recoveryAbort=null;}
  };
  // Camera lifecycle recovery belongs to this session, not a new model turn.
  // The gait has already halted before entering here. A reopened camera never
  // grants movement: runNamedForwardWalk must obtain NEW clearance afterward.
  let cameraRecoveryNotified=false;
  const recoverCamera=async failure=>{
    const waitingAt=Date.now();s.phase='waiting_for_camera';s.failureKind=failure.kind;
    s.outcome='Keeping destination; waiting for the forward camera before a fresh path check.';
    recordWalkingPhase(s);s.recoveryAbort=new AbortController();
    let coolSince=null;
    const check=()=>{
      ownerGuard(true);
      if(!bodyControllerReady()||(generation!==null&&CHANNEL_SETUP.generation!==generation))
        throw Object.assign(Error('Walking controller connection changed.'),{walkingConnection:true});
    };
    try{
      if(!cameraRecoveryNotified&&typeof args.onRecovery==='function'){
        cameraRecoveryNotified=true;try{args.onRecovery(walkingStreamStatus(s));}catch(e){}
      }
      while(true){
        check();
        const warm=typeof thermalModerate==='function'&&thermalModerate();
        if(warm){coolSince=null;s.failureKind='camera_cooling';}
        else{
          if(coolSince===null)coolSince=Date.now();
          // Avoid repeatedly reopening the camera at a fluctuating heat level.
          if(s.failureKind!=='camera_cooling'||Date.now()-coolSince>=5000){
            s.recoveryAttempts++;
            const facing=typeof navigationCameraFacing==='function'&&navigationCameraFacing()||walkCameraForDirection(direction);
            const opened=await enableCamera(facing);check();
            if(opened){
              s.cameraRecoveries=(s.cameraRecoveries||0)+1;s.failureKind=null;
              s.phase='rechecking';recordWalkingPhase(s);return;
            }
          }
        }
        await walkRecoveryPause(2000,check,s.recoveryAbort.signal);
      }
    }finally{s.cameraWaitMs=(s.cameraWaitMs||0)+Date.now()-waitingAt;s.recoveryAbort=null;}
  };
  const confirmArrival=async()=>{
    if(!target||direction!=='forward'||typeof checkWalkingArrival!=='function')return false;
    s.phase='checking_arrival';recordWalkingPhase(s);s.recoveryAbort=new AbortController();
    try{
      const view=await checkWalkingArrival(direction,guard,s.recoveryAbort.signal,target,corridor);guard();
      if(!view.at_destination)return false;
      s.arrival={basis:'fresh_stationary_camera',targetEvidence:view.target_evidence,evidence:view.evidence,at:Date.now(),distanceMeasured:false,proximity:view.proximity||null};
      s.failureKind=null;s.outcome='Destination reached for inspection, based on a fresh camera assessment.';
      return true;
    }finally{s.recoveryAbort=null;}
  };
  s.done=(async()=>{
    let completed=0,correctionsWithoutAdvance=0,lastCorrection='',sameHeadingCorrections=0;
    let recoveryStreak=0,visionFailures=0,detourTurns=0,detourStep=false,lastRecoveryProgress=0,backsteps=0,detourDirection='';
    const notified=new Set();
    while(s.active){
      try{
      guard();
      if(!s.initialArrivalChecked&&target&&direction==='forward'&&typeof checkWalkingArrival==='function'){s.initialArrivalChecked=true;if(await confirmArrival())break;}
      s.phase='walking';recordWalkingPhase(s);
      try{
        s.outcome=await runNamedForwardWalk({continuous:!detourStep,...(detourStep?{cycles:1}:{}),direction,pace:args.pace,target,corridor,courseCorrection:courseCorrection&&!detourStep,
          arrivalNotBefore:s.arrivalNotBefore||0,sessionGuard:guard,onController:validateController,onProgress:state=>{s.completedCycles=completed+(state.completed_cycles||0);if(state.completed_cycles>0){s.failureKind=null;recoveryStreak=0;visionFailures=0;}s.outcome='walking';}});
        if(detourStep){completed=s.completedCycles;detourStep=false;continue;}
        break;
      }catch(error){
        guard();
        // Gait failure/candidate handling has already halted the Pico. Decide
        // whether this is the goal BEFORE selecting any detour or reverse.
        if(error.arrivalCandidate){
          completed=Math.max(completed,s.completedCycles);
          if(await confirmArrival())break;
          s.arrivalNotBefore=Date.now()+10000;continue;
        }
        const failure=walkNavigationFailure(error);
        if(failure){
          completed=Math.max(completed,s.completedCycles);
          if(failure.kind==='blocked'&&await confirmArrival())break;
          if(completed>lastRecoveryProgress){recoveryStreak=0;detourTurns=0;backsteps=0;lastRecoveryProgress=completed;}
          if(['camera_unavailable','camera_cooling'].includes(failure.kind)){
            await recoverCamera(failure);
            recoveryStreak=0;visionFailures=0;continue;
          }
          recoveryStreak++;s.recoveryAttempts++;s.failureKind=failure.kind;s.outcome=failure.reason;
          s.phase=failure.kind==='blocked'?'waiting_for_path':'waiting_for_vision';recordWalkingPhase(s);
          if(!notified.has(failure.kind)&&typeof args.onRecovery==='function'){
            notified.add(failure.kind);try{args.onRecovery(walkingStreamStatus(s));}catch(e){}
          }
          // Protocol/service failures are not obstacles. Stop retrying a broken
          // service after a small budget, retaining the destination in status.
          if(failure.kind.startsWith('vision_')&&++visionFailures>3)throw error;
          s.recoveryAbort=new AbortController();
          // Inspect an alternate route on the first blockage. Repeated failed
          // views still back off, so this cannot become a tight retry loop.
          if(failure.kind!=='blocked'||recoveryStreak>1)await walkRecoveryPause(Math.min(15000,1000*Math.pow(2,Math.min(4,recoveryStreak-1))),guard,s.recoveryAbort.signal);
          guard();
          if(failure.kind==='blocked'&&direction==='forward'&&detourTurns<(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction)?8:2)&&args.allow_detour!==false){
            s.phase='looking_for_route';recordWalkingPhase(s);
            try{
              const cached=error.detourView;
              const view=typeof freshWalkingRoutePlan==='function'&&freshWalkingRoutePlan(cached,{facing:S.cameraFacing,headGeneration:typeof HEAD==='undefined'?null:HEAD.generation})?cached:await checkNamedWalkPath(direction,guard,s.recoveryAbort.signal,{detour:true,target,corridor,preferredDirection:detourDirection,rangeStopped:failure.rangeStop});guard();
              if(failure.rangeStop&&target&&view.destination_obstacle===true){s.outcome="Stopped for inspection; arrival is unverified. Destination appears to be the nearby obstacle.";break;}
              if(['left','right'].includes(view.direction)){
                const fresh=()=>{guard();if(!Number.isFinite(view.capturedAt)||walkVisionClock()-view.capturedAt>=(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction)?10000:2500)||walkVisionClock()<view.capturedAt||
                  (view.headGeneration!=null&&HEAD.generation!==view.headGeneration))throw Object.assign(Error('Detour view expired before the turn.'),{navigationKind:'vision_slow'});};
                fresh();s.phase='correcting';s.correctionFraction=typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction)?1:.08;recordWalkingPhase(s);
                try{await runDriveTurn(view.direction,{fraction:s.correctionFraction,sessionGuard:guard,beforeStart:fresh});}
                catch(e){try{await channelCommand('turn_halt');}catch(haltError){e.stopUnconfirmed=true;}throw e;}
                guard();detourTurns++;s.corrections++;detourStep=!(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction));detourDirection=view.direction;recoveryStreak=0;
              }else if(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction)&&backsteps<6){
                // A close obstacle can hide both turning routes. Regain a view
                // with ONE rear-camera-checked step, never a blind reverse or
                // a forward sonar grant reused for backward movement.
                s.phase='backing_up';recordWalkingPhase(s);
                const forwardFacing=s.cameraFacing;
                s.cameraFacing=walkCameraForDirection('backward');
                try{
                  await runNamedForwardWalk({direction:'backward',cycles:1,continuous:false,courseCorrection:false,sessionGuard:guard,onController:validateController});
                  guard();backsteps++;recoveryStreak=0;s.recoveryBacksteps=(s.recoveryBacksteps||0)+1;
                }finally{s.cameraFacing=forwardFacing;}
              }
            }catch(e){guard();if(!walkNavigationFailure(e))throw e;s.failureKind=e.navigationKind||'vision_format';if(s.failureKind.startsWith('vision_')&&++visionFailures>3)throw e;}
          }
          s.recoveryAbort=null;
          // The same session retries from a NEW view. Neither an old clear
          // answer nor a detour selection grants the next forward step.
          continue;
        }
        if(!(courseCorrection||error.correctionView?.routePlan)||!['left','right'].includes(error.courseCorrection))throw error;
        const advanced=error.completedCycles||0;completed+=advanced;s.completedCycles=completed;
        correctionsWithoutAdvance=advanced?0:correctionsWithoutAdvance+1;
        if(correctionsWithoutAdvance>3)throw Error('Repeated steering without forward progress; destination retained for route reassessment.');
        s.phase='rechecking';recordWalkingPhase(s);s.correctionAbort=new AbortController();
        // This view belongs to this stopped run. Reuse only while both its
        // heading and floor are fresh; never reuse it after the turn.
        const reusable=view=>view?.routePlan&&typeof freshWalkingRoutePlan==='function'?freshWalkingRoutePlan(view,{facing:S.cameraFacing,headGeneration:typeof HEAD==='undefined'?null:HEAD.generation}):!(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction))&&typeof OwlNavigation!=='undefined'&&OwlNavigation.reusable(view,{now:walkVisionClock(),facing:S.cameraFacing,generation:typeof HEAD==='undefined'?null:HEAD.generation,direction:error.courseCorrection});
        if(error.correctionView?.routePlan&&!reusable(error.correctionView)){s.correctionAbort=null;continue;}
        const view=reusable(error.correctionView)?error.correctionView:await checkNamedWalkPath(direction,guard,s.correctionAbort.signal,{target,corridor,courseCorrection});
        s.correctionAbort=null;guard();
        if(!view.steering||view.steering!==error.courseCorrection)continue;
        const floorFresh=()=>{const age=walkVisionClock()-view.capturedAt;return Number.isFinite(age)&&age>=0&&age<(typeof rangeWalkingSelected==='function'&&rangeWalkingSelected(direction)?10000:2000);};
        const fresh=()=>{guard();if(!floorFresh()||(view.routePlan&&!reusable(view)))throw walkNavigationError('vision_slow','Steering view expired; a new view is required.');assertWalkingHeadView(view);};
        // Return to the session's normal fresh-view/recovery path if this
        // decision aged out. A slow calibration read must not authorize a turn.
        if(!floorFresh())continue;
        // Tiny strokes can be lost to floor slip or linkage play. Increase
        // only after a repeated, freshly confirmed same-direction error with
        // little advance; never substitute the full taught turn or edit limits.
        sameHeadingCorrections=lastCorrection===view.steering&&advanced<3?sameHeadingCorrections+1:0;
        const fraction=[.08,.12,.16][Math.min(2,sameHeadingCorrections)];
        s.correctionFraction=fraction;lastCorrection=view.steering;
        s.phase='correcting';recordWalkingPhase(s);s.outcome='small '+view.steering+' correction';
        try{await runDriveTurn(view.steering,{fraction,sessionGuard:guard,beforeStart:fresh});}
        catch(e){try{await channelCommand('turn_halt');}catch(haltError){}if(e.navigationKind==='vision_slow')continue;throw e;}
        guard();s.corrections++;
        // Same session, destination and deadline. The resumed walk captures
        // another aligned frame before any forward command is authorized.
      }
      }catch(error){
        ownerGuard(true);
        // Rechecks for stopped steering/detours also own this destination.
        // Their camera errors arise outside the main gait catch above.
        const cameraFailure=walkNavigationFailure(error);
        if(cameraFailure&&['camera_cooling','camera_unavailable'].includes(cameraFailure.kind)){
          completed=Math.max(completed,s.completedCycles);
          try{
            await recoverCamera(cameraFailure);
            recoveryStreak=0;visionFailures=0;continue;
          }catch(cameraError){error=cameraError;ownerGuard(true);}
        }
        if(!walkingConnectionFailure(error)&&bodyControllerReady())throw error;
        completed=Math.max(completed,s.completedCycles);
        await recoverConnection();
        recoveryStreak=0;visionFailures=0;detourStep=false;detourTurns=0;
        correctionsWithoutAdvance=0;lastCorrection='';sameHeadingCorrections=0;
      }
    }
  })().catch(error=>{s.outcome=s.stopReason||String(error.message||error);if(!walkNavigationFailure(error))s.failureKind=null;})
    .finally(()=>{
      s.active=false;s.phase='stopped';recordWalkingPhase(s);s.endedAt=Date.now();
      const outcome=walkingStreamStatus(s);
      let ownerNotified=false;
      if(typeof args.onOutcome==='function'){
        try{ownerNotified=args.onOutcome(outcome)===true;}
        catch(error){if(typeof mindLog==='function')mindLog('Walking outcome notification failed','e');}
      }
      if(!APP.resting&&!APP.settings&&MIND.on){
        queueAgentEvent('WALKING OUTCOME: '+JSON.stringify(outcome)+
          (ownerNotified?' The owner already received the short spoken outcome; do not repeat it.':'')+
          (s.arrival?'. The fresh stationary image confirmed a viewing spot at the requested destination; the walking goal is complete. Do not route around it.':'. Arrival is unverified. A nearby target requires a fresh stationary check. A blocked direction invites another inspected route.')+' A person\'s Stop, lost supervision, or expired reassessment interval does not authorize an automatic restart.',{origin:'system',kind:'walking_outcome',expectedGeneration:eventGeneration});
        queueMicrotask(mindTick);
      }
    });
  return {...walkingStreamStatus(),accepted:true,note:'Starting a camera-supervised walking session, not confirmation of movement or arrival.'};
}
async function stopWalkingStream(reason='Stopped for course correction.'){
  const s=WALK_STREAM.session;
  if(!s?.active)return walkingStreamStatus();
  const correcting=s.phase==='correcting';
  // A model-written reason is intent, not measured position. Preserve it as
  // such for diagnostics without laundering "reached" into a controller fact.
  if(/\b(?:reached|arrived|arrival|destination complete)\b/i.test(String(reason))){
    s.requestedStopReason=String(reason).slice(0,180);
    reason='Stopped for inspection; arrival is unverified.';
  }
  cancelWalkingSession(reason);
  let stopError=null;
  try{await channelCommand('walk_halt');}catch(e){stopError=e;}
  if(correcting)try{await channelCommand('turn_halt');}catch(e){stopError=stopError||e;}
  await s.done;
  if(stopError)throw stopError;
  return walkingStreamStatus();
}
