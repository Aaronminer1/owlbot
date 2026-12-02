const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname+'/../app/src/main/assets/';
const html=fs.readFileSync(root+'growbot-brain.html','utf8');
const queue=html.slice(html.indexOf('function queueUserMindTurn('),html.indexOf('function pumpUserMindQueue('));
for(const media of ['music','story'])for(const moving of [false,true])for(const activityStopsMusic of [false,true]){
 let playing=media==='music',reading=media==='story',direct=0,paused=0;const storage=new Map();
 const b={Date,APP:{resting:false,settings:false},S:{running:false},NW:{running:moving},MIND:{directBodyQueue:[]},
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
 assert.equal(b.ownerMotionSnapshot().feetStill,moving);
 if(!moving){assert.equal(direct,0);assert.equal(playing,false);assert.equal(reading,false);if(media==='story')assert.equal(paused,1);}
 else assert.equal(direct,1,'active body Stop must still reach immediate motion handling');
}
console.log('PASS: real user queue consumes idle music/story Stop before resource mutation; active body Stop still wins.');
