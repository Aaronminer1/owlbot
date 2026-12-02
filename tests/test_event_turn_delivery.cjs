const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/growbot-brain.html'),'utf8');
const code=html.slice(html.indexOf('async function mindTick('),html.indexOf('function runtimeMindFacts('));
function fixture(){
 const b={MIND:{on:true,busy:false,pendingUser:null},APP:{},AUTONOMY:{enabled:true},EARS:{on:false},VOICE:{queue:[]},PERCEPTION:{},
  AbortController,now:Date.now,humanConversationOwnsResources:()=>false,adaptGoalToSituation(){},nextVerifiedSensorEvent:()=>'',
  $:()=>({value:'test'}),mindLog(){},readLocalVisionStatus(){throw Error('not relevant');},queueMicrotask(){},pumpUserMindQueue(){},
  beginHumanDelivery(){},beginUserModelBurst:()=>null,finishHumanDelivery(){},retryHumanDelivery(){}};
 require('./helpers/intentions.cjs')(b);
 b.cachedVisionReport=()=>{throw Object.assign(Error('budget waiting'),{name:'ModelRateDeferred',retryAfterMs:30000});};
 vm.createContext(b);vm.runInContext(code,b);return b;
}
(async()=>{
 const b=fixture(),self=b.queueAgentEvent('SCHEDULED SELF ACTION DUE',{origin:'self'});
 const owner=b.queueAgentEvent('Owner task',{origin:'owner'});
 await b.mindTick();let state=b.INTENTIONS.snapshot();
 assert.equal(state.events.find(e=>e.id===self).status,'pending');assert(state.events.find(e=>e.id===self).notBefore>Date.now());
 assert.equal(b.MIND.eventOrigin,'self','self scheduler never becomes an owner event');
 assert.equal(b.pendingAgentEvent().id,owner,'a deferred event does not overwrite the next writer');
 b.MIND.pendingUser='Hello';await b.mindTick();assert.equal(b.INTENTIONS.snapshot().events.find(e=>e.id===owner).attempts,0,'human turn does not consume queued events');
 b.MIND.pendingUser=null;b.cachedVisionReport=()=>{b.cancelAgentEvents('Owner Stop');throw Object.assign(Error('budget waiting'),{name:'ModelRateDeferred'});};
 await b.mindTick();assert.equal(b.INTENTIONS.snapshot().events.find(e=>e.id===owner).status,'cancelled','late retry cannot undo Stop');
 const c=fixture(),id=c.queueAgentEvent('Outcome',{origin:'system'});
 c.cachedVisionReport=()=>{throw Object.assign(Error('Interrupted'),{name:'AbortError'});};
 await c.mindTick();assert.equal(c.INTENTIONS.snapshot().events.find(e=>e.id===id).status,'interrupted');
 assert.equal(c.MIND.busy,false);
 console.log('PASS real mindTick event delivery: attribution, human preemption, shared-budget retry, concurrent events and cancellation.');
})().catch(e=>{console.error(e);process.exitCode=1;});
