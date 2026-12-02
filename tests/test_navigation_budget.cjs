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
 console.log('PASS navigation throughput, six/10s and 40/min bounds, one-use/expired/provider-changed reservations, shared provider cooldown, unchanged ordinary budget.');
})().catch(e=>{console.error(e);process.exitCode=1;});
