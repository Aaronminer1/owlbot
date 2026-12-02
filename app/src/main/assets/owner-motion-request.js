/* A human's current movement instruction is separate from motor authority.
 * Head-only conversation must not silently become a body turn or a walk.
 * No new obstacle, heat, distance, or per-step permission gate lives here. */
const OWNER_MOTION_KEY='owlbot_owner_feet_hold_v1';
const OWNER_MOTION={feetStill:false,changedAt:0};
let ownerMotionLastText='',ownerMotionLastAt=0;
try{const saved=JSON.parse(localStorage.getItem(OWNER_MOTION_KEY)||'null');if(saved?.feetStill===true){OWNER_MOTION.feetStill=true;OWNER_MOTION.changedAt=Number(saved.changedAt)||0;}}catch(e){}
function ownerMotionStopRequest(text){
  // Match a direct instruction, never quoted speech or discussion of stopping.
  const t=String(text||'').trim().replace(/^(?:andrew|aspen|owlbot)[, ]+/i,'').replace(/^please\s+/i,'');
  return /^(?:stop(?:\s+(?:walking|moving|turning))?|halt|freeze|don't move|do not move|hold still|stay still|sit still|stay put|stay there|wait here)(?:\s+(?:right\s+)?now)?(?:,?\s+please)?[.!]*$/i.test(t.replace(/’/g,"'"));
}
function ownerMotionDirective(text){
  if(ownerMotionStopRequest(text))return 'hold';
  // Reported speech and questions ABOUT instructions are not instructions.
  const plain=String(text||'').replace(/[“"][^”"]*[”"]/g,' ').replace(/[’]/g,"'");
  const clauses=plain.split(/(?:[.!?;\n]+|\bthen\b)/i).map(s=>s.trim().replace(/^(?:andrew|aspen|owlbot)[, ]+/i,'').replace(/^please\s+/i,''));
  const hold=/^(?:(?:for now|this time),?\s+)?(?:(?:keep|leave)\s+(?:your\s+|the\s+)?(?:feet|legs|body)\s+(?:still|stationary)|(?:only|just)\s+(?:move|turn)\s+your\s+head)\b/i;
  const noBody=/^(?:don't|do not)\s+(?:walk|move\s+(?:your\s+|the\s+)?(?:feet|legs|body)|turn\s+(?:your\s+|the\s+)?body)(?:\s+(?:now|yet|for now|at all))?(?:$|\s*,|\s+(?:until|unless)\b)/i;
  // "Don't walk into the wall" constrains a route; it is NOT a feet hold.
  if(clauses.some(c=>hold.test(c)||noBody.test(c)))return 'hold';
  const resume=/^(?:(?:okay|ok|now)[, ]+)?(?:(?:please|can you|could you|you can|you may|I want you to|I'd like you to|go ahead and)\s+)?(?:(?:walk|drive|move)\s+(?:forward|backward|backwards|ahead)|(?:turn|rotate)\s+(?:your body\s+)?(?:left|right)|(?:go|continue|resume|keep)\s+explor(?:e|ing|ation)|(?:resume|continue|start|keep)\s+walking|(?:back up|bow|take a bow|wiggle)|(?:move|turn)\s+your\s+body)(?:\s+(?:for\s+)?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+cycles?)?(?:\s+(?:now|once|please))?$/i;
  if(clauses.filter(Boolean).length===1&&clauses.some(c=>resume.test(c))&&!/\bthen\b/i.test(plain))return 'resume';
  return null;
}
function ownerMotionSnapshot(){return {feetStill:OWNER_MOTION.feetStill,changedAt:OWNER_MOTION.changedAt,
  instruction:OWNER_MOTION.feetStill?'Keep feet/body still. Head looks, camera, conversation and Stop remain available. A new explicit owner body-movement request clears this hold.':'No stationary-body request. Normal exploration authority applies.'};}
function ownerBodyMotionProblem(){return OWNER_MOTION.feetStill?'Not executed: the owner asked to keep feet/body still. Use head-only look_at or conversation; wait for a new owner body-movement request.':'';}
function ownerMotionToolProblem(name,args={}){
  if(!OWNER_MOTION.feetStill)return '';
  const body=['move','start_walking','gesture','perform_body_sequence','test_body_output','test_servo','move_named_servos'];
  if(!body.includes(name))return '';
  if(name==='move_named_servos'&&typeof headNamedTarget==='function'&&headNamedTarget(args.subject,args.position))return '';
  return ownerBodyMotionProblem();
}
function ownerBareStop(text){
  const t=String(text||'').trim().replace(/^(?:andrew|aspen|owlbot)[, ]+/i,'').replace(/^please\s+/i,'');
  return /^stop(?: now)?[.!]*$/i.test(t);
}
function ownerBodyMotionActive(){
  return Boolean((typeof MIND!=='undefined'&&MIND.activeLocomotion)||(typeof S!=='undefined'&&S.running)||(typeof NW!=='undefined'&&NW.running)||(typeof WALK_STREAM!=='undefined'&&WALK_STREAM.session?.active)||
    (typeof DRIVE_ROBOT!=='undefined'&&DRIVE_ROBOT.busy)||(typeof CHANNEL_SETUP!=='undefined'&&(CHANNEL_SETUP.busy||CHANNEL_SETUP.live)));
}
function bareStopBelongsToMedia(text){
  return ownerBareStop(text)&&!ownerBodyMotionActive()&&((typeof musicOwnsResources==='function'&&musicOwnsResources())||(typeof storyOwnsResources==='function'&&storyOwnsResources()));
}
function acceptOwnerMotionRequest(text){
  if(bareStopBelongsToMedia(text))return false;
  const directive=ownerMotionDirective(text);if(!directive)return false;
  if(String(text)===ownerMotionLastText&&Date.now()-ownerMotionLastAt<250)return false;
  ownerMotionLastText=String(text);ownerMotionLastAt=Date.now();
  // Capture-start hush may already have stopped media before speech arrives.
  // An idle bare Stop still cancels pending commands, but only an explicit body
  // hold or Stop during active motion creates a NEW persistent prohibition.
  const holdRequested=directive==='hold';
  const held=holdRequested?(!ownerBareStop(text)||ownerBodyMotionActive()||OWNER_MOTION.feetStill):false;
  const changed=held!==OWNER_MOTION.feetStill;
  OWNER_MOTION.feetStill=held;OWNER_MOTION.changedAt=Date.now();
  try{localStorage.setItem(OWNER_MOTION_KEY,JSON.stringify(OWNER_MOTION));}catch(e){}
  if(typeof refreshMotionButton==='function')refreshMotionButton();
  if(holdRequested){
    if(typeof cancelAgentEvents==='function')cancelAgentEvents('Owner requested Stop or feet still');
    // A halt must not wait behind a pending ACK and then replay queued motion.
    if(typeof invalidateBodyCommandQueue==='function')invalidateBodyCommandQueue('Owner requested feet still');
    // Discard deferred leg commands, not the person's conversation queue.
    if(typeof MIND!=='undefined')MIND.directBodyQueue=[];
    const walking=typeof WALK_STREAM!=='undefined'&&WALK_STREAM.session?.active;
    if(walking)cancelWalkingSession('The owner requested feet still.');
    if(typeof NW!=='undefined'&&NW.abort)NW.abort.abort();
    if(typeof bodyControllerReady==='function'&&bodyControllerReady()){
      // Hold the current supported pose; never release the head to obey a
      // feet-only instruction. Failed stop confirmation is visible in logs.
      for(const action of ['walk_halt','turn_halt'])channelCommand(action).catch(e=>{
        if(typeof log==='function')log('Stationary request stop unconfirmed: '+e.message,'e');
      });
    }
  }
  return changed;
}
