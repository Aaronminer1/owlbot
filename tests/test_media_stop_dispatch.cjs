const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname+'/../app/src/main/assets/';
const html=fs.readFileSync(root+'growbot-brain.html','utf8');
const queue=html.slice(html.indexOf('function queueUserMindTurn('),html.indexOf('function pumpUserMindQueue('));
for(const media of ['music','story'])for(const moving of [false,true,'tool'])for(const activityStopsMusic of [false,true]){
 let playing=media==='music',reading=media==='story',direct=0,paused=0;const storage=new Map();
 const b={Date,APP:{resting:false,settings:false},S:{running:false},NW:{running:moving===true},MIND:{directBodyQueue:[],activeLocomotion:moving==='tool'},
 localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
 bodyControllerReady:()=>false,handleAgentOnboarding:()=>false,handleExactSpeechRequest:()=>false,
 markHumanActivity:()=>{if(activityStopsMusic)playing=false;},musicOwnsResources:()=>playing,storyOwnsResources:()=>reading,
 musicStopByUser:()=>{playing=false;},storyPause:()=>{reading=false;paused++;},
 // Current legacy handler behavior: music can stop and return false; bare
 // Stop is not recognized by the story-specific expression.
 musicHandleIntent:()=>{playing=false;return false;},storyHandleIntent:()=>false,
 handleDirectBodyIntent:t=>{direct++;b.acceptOwnerMotionRequest(t);return true;}};
 vm.createContext(b);vm.runInContext(fs.readFileSync(root+'owner-motion-request.js','utf8'),b);vm.runInContext(queue,b);
 // The voice entry point calls this once before handing off to the queue.
 b.acceptOwnerMotionRequest('Stop');
 assert.equal(b.queueUserMindTurn('Stop'),true);
 assert.equal(b.ownerMotionSnapshot().feetStill,Boolean(moving));
 if(!moving){assert.equal(direct,0);assert.equal(playing,false);assert.equal(reading,false);if(media==='story')assert.equal(paused,1);}
 else assert.equal(direct,1,'active body Stop must still reach immediate motion handling');
}
console.log('PASS: real user queue consumes idle music/story Stop before resource mutation; active body Stop still wins.');

// The actual capture-start hush runs BEFORE the transcript. Exercise the real
// earsStart -> hush -> submitHeard -> queueUserMindTurn path, with no microphone.
const part=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
for(const media of ['music','story']){
 let playing=media==='music',reading=media==='story',halts=0;
 const noop=()=>{};
 const b={Date,Map,Math,APP:{resting:false,settings:false},THERMAL:{paused:false},thermalSerious:()=>false,
 EARS:{on:false,paused:false,lastSubmitted:'',lastSubmittedAt:0},FACE:{set:noop},LIFE:{company:0},INNER:{interactions:{talk:0}},
 MIND:{directBodyQueue:[{text:'stale motion'}]},NW:{running:false},S:{running:false},
 VOICE:{generation:0,deliveries:new Map(),queue:[]},window:{onSpeechEnd:noop},NATIVE:{stopSpeaking:noop},
 localStorage:{getItem:()=>null,setItem:noop},clearTimeout,now:()=>5000,normalizeMovementTranscript:x=>x,clamp:(x,a,z)=>Math.max(a,Math.min(z,x)),
 musicOwnsResources:()=>playing,storyOwnsResources:()=>reading,musicStop:()=>{playing=false;},storyPause:()=>{reading=false;},
 bodyControllerReady:()=>true,channelCommand:async()=>{halts++;},
 caption:noop,micBadge:noop,goalEvent:noop,innerSave:noop,mindLog:noop,log:noop,showHeard:noop,appraiseUserInteraction:noop,adaptGoalToSituation:noop,
 handleAgentOnboarding:()=>false,handleIdentityReply:()=>false,handleExactSpeechRequest:()=>false,storyHandleIntent:()=>false,musicHandleIntent:()=>false,
 handleDirectBodyIntent:t=>{b.acceptOwnerMotionRequest(t);return true;}};
 vm.createContext(b);
 for(const code of [fs.readFileSync(root+'owner-motion-request.js','utf8'),queue,part('function hush(){','let captionTimer'),part('function earsStart(){','function earsPause('),part('function submitHeard(','/* the native host calls these back */')])vm.runInContext(code,b);
 b.startListening=()=>b.hush();
 assert.equal(b.earsStart(),true);assert.equal(playing,false);assert.equal(reading,false);
 assert.equal(b.submitHeard('Stop'),true);
 assert.equal(b.ownerMotionSnapshot().feetStill,false,'capture-start hush must not turn a media Stop into persistent feet-still');
 assert.equal(b.MIND.directBodyQueue.length,0);assert.equal(halts,2,'idle Stop still sends the immediate holds');
 b.acceptOwnerMotionRequest('Do not move');assert.equal(b.ownerMotionSnapshot().feetStill,true);
 b.acceptOwnerMotionRequest('Stop now');assert.equal(b.ownerMotionSnapshot().feetStill,true,'bare Stop never clears an existing hold');
}
console.log('PASS: real voice capture hush and transcript dispatch; idle Stop cancels queued motion without a new persistent hold.');
