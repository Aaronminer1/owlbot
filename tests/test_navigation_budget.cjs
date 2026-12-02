const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync(require('node:path').join(__dirname,'../app/src/main/assets/growbot-brain.html'),'utf8');
let clock=100000,provider='openai-chatgpt';const box={Date:{now:()=>clock},Promise,WeakMap,setTimeout,clearTimeout,localStorage:{getItem:()=>null,setItem(){}},$:()=>({value:provider}),PROVIDERS:{},MIND:{activeUserTurn:true,userQueue:[]}};
vm.createContext(box);vm.runInContext(html.slice(html.indexOf('const MODEL_RATE_KEY='),html.indexOf('async function mindFetch(')),box);
(async()=>{
 for(let i=0;i<6;i++){assert.equal((await box.modelRateDecision('navigation')).wait,0);clock+=800;}
 assert((await box.modelRateDecision('navigation')).wait>0,'bounded short burst');
 clock+=10000;const r=await box.reserveModelRateSlot('navigation');assert(box.consumeModelRateReservation(r,'navigation'));assert(!box.consumeModelRateReservation(r,'navigation'),'single use');
 clock+=1000;const expired=await box.reserveModelRateSlot('navigation');clock+=3000;assert(!box.consumeModelRateReservation(expired,'navigation'));
 clock+=1000;const switched=await box.reserveModelRateSlot('navigation');provider='openai-api';assert(!box.consumeModelRateReservation(switched,'navigation'));
 vm.runInContext('MODEL_RATE.blockedUntil=Date.now()+60000',box);assert((await box.modelRateDecision('navigation')).blocked);await assert.rejects(box.reserveModelRateSlot('navigation'),/cooling down/);
 vm.runInContext('MODEL_RATE.blockedUntil=0;MODEL_RATE.navigationStarts=Array(40).fill(Date.now()-20000)',box);assert((await box.modelRateDecision('navigation')).wait>0,'bounded minute budget');
 vm.runInContext('MODEL_RATE.starts=[];MODEL_RATE.lastStart=0;MODEL_RATE.lastByClass={}',box);provider='ollama-cloud';
 assert.equal((await box.modelRateDecision('user')).wait,0);clock+=2500;assert.equal((await box.modelRateDecision('user')).wait,0);clock+=2500;assert((await box.modelRateDecision('user')).wait>0,'normal provider budget unchanged');
 // Frequent navigation must not keep resetting a foreground request's wait.
 for(const cadence of [1800,2200,2400]){
  provider='openai-chatgpt';
  vm.runInContext('MODEL_RATE.starts=[];MODEL_RATE.navigationStarts=[];MODEL_RATE.lastStart=Date.now();MODEL_RATE.lastNavigationStart=0;MODEL_RATE.lastByClass={}',box);
  const begin=clock;let granted=null;
  for(let elapsed=0;elapsed<=45000;elapsed+=100){
   clock=begin+elapsed;
   if(elapsed%cadence===0)await box.modelRateDecision('navigation');
   if((await box.modelRateDecision('user')).wait===0){granted=elapsed;break;}
  }
  assert(granted!==null&&granted<=2500,'navigation cannot starve a user turn');
 }
 // Foreground tool rounds get a bounded four-call burst; ordinary autonomous
 // work and provider backoff do not inherit the privilege.
 provider='openai-chatgpt';clock+=60000;
 vm.runInContext('MODEL_RATE.starts=[];MODEL_RATE.lastStart=0;MODEL_RATE.lastByClass={}',box);
 let token=box.beginUserModelBurst();
 for(let i=0;i<4;i++){
  assert.equal((await box.modelRateDecision('user',token)).wait,0);
  if(i<3){assert.equal((await box.modelRateDecision('user',token)).wait,300);clock+=300;}
 }
 assert((await box.modelRateDecision('user',token)).wait>0,'fifth call returns to normal budget');
 box.MIND.activeUserTurn=false;
 assert((await box.modelRateDecision('autonomy')).wait>0);
 token=box.beginUserModelBurst();
 assert((await box.modelRateDecision('user',token)).wait>0,'owner task without active human cannot use burst');
 box.MIND.activeUserTurn=true;
 vm.runInContext('MODEL_RATE.blockedUntil=Date.now()+30000',box);
 for(const kind of ['user','navigation','autonomy'])assert((await box.modelRateDecision(kind,token)).blocked);
 vm.runInContext('MODEL_RATE.blockedUntil=0;MODEL_RATE.starts=Array(12).fill(Date.now()-1000)',box);
 token=box.beginUserModelBurst();assert((await box.modelRateDecision('user',token)).wait>0,'burst minute ceiling');assert.equal(token.remaining,4,'ordinary pacing applies instead of consuming excess burst credit');
 vm.runInContext('MODEL_RATE.starts=[];MODEL_RATE.lastStart=0;MODEL_RATE.lastByClass={}',box);token=box.beginUserModelBurst();
 assert.equal((await box.modelRateDecision('user')).wait,0,'unrelated request can use ordinary budget');
 assert.equal(token.remaining,4,'unrelated navigation cannot spend the foreground token');
 assert.equal((await box.modelRateDecision('user',token)).wait,0);
 const stale=token;token=box.beginUserModelBurst();assert((await box.modelRateDecision('user',stale)).wait>0,'stale token has no privilege');
 assert.equal(token.remaining,4);
 console.log('PASS navigation throughput, six/10s and 40/min bounds, one-use/expired/provider-changed reservations, shared provider cooldown, unchanged ordinary budget.');
})().catch(e=>{console.error(e);process.exitCode=1;});
