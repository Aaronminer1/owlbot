const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname+'/../app/src/main/assets/';
const html=fs.readFileSync(root+'growbot-brain.html','utf8');
const part=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const sent=[],timers=new Map();let nextTimer=0;
const b={setTimeout,clearTimeout,Promise,Map,Date,Set,AbortController,
 setInterval(fn,ms){assert.equal(ms,500);timers.set(++nextTimer,fn);return nextTimer;},clearInterval:id=>timers.delete(id),
 S:{rid:0,pendingAcks:new Map(),recentAcks:new Map(),sim:false,stockRelay:false}};
b.S.ws={readyState:1,send(raw){const m=JSON.parse(raw);sent.push(m);if(m.t==='stop'){const p=b.S.pendingAcks.get(m.rid);if(p){clearTimeout(p.timer);b.S.pendingAcks.delete(m.rid);p.resolve({ok:1,rid:m.rid});}}}};
vm.createContext(b);
for(const code of [part('function waitBodyAck(','function simMessage('),part('function wsSend(','/* The hardened direct link'),fs.readFileSync(root+'named-motion-lease.js','utf8'),part('async function channelCommand(','async function loadControllerChannels(')])vm.runInContext(code,b);
const tick=()=>{for(const fn of [...timers.values()])fn();};
(async()=>{
 const preview=b.sendAcknowledgedBodyCommand({t:'dog_cal',channel_action:'walk_preview'},5000);
 await Promise.resolve();await Promise.resolve();
 const abort=new AbortController();let allowed=true;
 b.startNamedMotionLease('walk',17,()=>{if(!allowed)throw Error('changed generation');},abort.signal);
 // Eight 500-ms timer opportunities while preview ACK is still pending.
 for(let i=0;i<8;i++)tick();
 assert.equal(sent.filter(m=>m.channel_action==='walk_keepalive').length,8);
 assert(sent.filter(m=>m.channel_action==='walk_keepalive').every(m=>m.run_id===17));
 assert.equal(b.S.pendingAcks.size,1,'heartbeats never accumulate ACK waiters');
 await b.sendAcknowledgedBodyCommand({t:'stop'},1000);assert.equal((await preview).ok,0);
 const count=sent.length;tick();assert.equal(sent.length,count,'Stop synchronously cancels lease timer');
 assert.equal(timers.size,0);
 b.startNamedMotionLease('walk',18,()=>{},abort.signal);abort.abort();tick();assert.equal(sent.length,count);
 b.startNamedMotionLease('turn',4,()=>{if(!allowed)throw Error('new session');});allowed=false;tick();assert.equal(timers.size,0);
 const close=b.startNamedMotionLease('walk',19,()=>{});b.startNamedMotionLease('walk',20,()=>{});close();tick();
 assert.equal(sent.at(-1).run_id,20,'old closure cannot cancel replacement lease');
 b.wsSend({t:'dog_cal',channel_action:'walk_halt'});const halted=sent.length;tick();assert.equal(sent.length,halted);
 b.bodyControllerReady=()=>true;
 const slow=b.sendAcknowledgedBodyCommand({t:'slow'},5000);await Promise.resolve();await Promise.resolve();
 b.startNamedMotionLease('walk',21,()=>{});
 const halt=b.channelCommand('walk_halt').catch(e=>e.message);
 assert.equal(timers.size,0,'halt intent cancels before the ACK lane is free');
 b.wsSend({t:'stop'});await slow;await halt;
 console.log('PASS: independent heartbeat through delayed ACK, bounded waiters, Stop/halt/abort/generation cleanup, replacement identity.');
})().catch(e=>{console.error(e);process.exitCode=1;});
