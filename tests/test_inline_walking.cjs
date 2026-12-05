const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=require('node:path').join(__dirname,'../app/src/main/assets/')+require('node:path').sep;
const nav=require(root+'navigation-vision.js'),source=fs.readFileSync(root+'named-walk.js','utf8');
const row={channel:7,name:'Turn',enabled:true,calibrated:true,a_name:'Closed',b_name:'Open',a_us:1524,b_us:1103,center_us:1314};
assert.deepEqual(nav.steering({steering:'right'},'right',row),{pattern:'a',fraction:.12});
assert.deepEqual(nav.steering({steering:'left'},'right',row),{pattern:'b',fraction:.12});
assert.equal(nav.steering(null,'right',row).fraction,0);
assert.deepEqual(nav.steering(null,'right',row,false,.08),{pattern:'a',fraction:.08});
assert.deepEqual(nav.steering({steering:'right'},'right',row,false,.08),{pattern:'a',fraction:.16});
assert.deepEqual(nav.steering({steering:'left'},'right',row,false,.08),{pattern:'b',fraction:.04});
assert.deepEqual(nav.steering(null,'left',row,false,.08),{pattern:'b',fraction:.08});
assert.deepEqual(nav.steering({steering:'right'},'right',row,false,.08,.32),{pattern:'a',fraction:.32});
assert.deepEqual(nav.steering({steering:'left'},'right',row,false,.08,.32),{pattern:'b',fraction:.16});
for(const cap of [NaN,Infinity,-.1,0,.33,'0.32'])assert.throws(()=>nav.steering(null,'right',row,false,.08,cap));
for(const trim of [NaN,Infinity,.17,-.17,'0.08'])assert.throws(()=>nav.steering(null,'right',row,false,trim));
assert.throws(()=>nav.steering({steering:'right'},'',row));assert.throws(()=>nav.steering({steering:'right'},'right',{...row,calibrated:false}));
assert.deepEqual(nav.fixedRightSteering('right',row,false,.32),{pattern:'a',fraction:.32});
assert.deepEqual(nav.fixedRightSteering('left',row,false,.32),{pattern:'b',fraction:.32});
assert.throws(()=>nav.fixedRightSteering('right',row,false,.16));
assert.throws(()=>nav.fixedRightSteering('right',row,false,undefined,.24));
assert.deepEqual(nav.fixedRightSteering('left',row,false,.32,.24),{pattern:'b',fraction:.24});
assert.throws(()=>nav.fixedRightSteering('right',{...row,calibrated:false},true,.32));
async function scenario(inline,stop=false,cap=.16,fixed=false,fixedFraction=.32){
 let running=false,cycle=0,preview=false,starts=0,halts=0,checks=0;const commands=[];
 const b={Date,Promise,AbortController,OwlNavigation:nav,APP:{resting:false,settings:false},CHANNEL_SETUP:{generation:1,live:false,busy:false},bodyControllerReady:()=>true,
 $:id=>({value:id==='#turnAPhysical'?'right':id==='#walkSteeringTrim'?'0':id==='#walkSteeringMode'?(fixed?'fixed-right-'+Math.round(fixedFraction*100):'adaptive'):'7',textContent:''}),setTimeout:f=>setImmediate(f),
 channelCommand:async(name,args)=>{commands.push([name,args]);
   if(name==='walk_run'){starts++;running=true;assert.equal(args.steering.pattern,'a');assert.equal(args.steering.channel,7);assert.equal(args.steering.fraction,fixed?fixedFraction:cap*.75);return {named_walk:{run_id:8,cycles:2,running:true,inline_steering:1,steering_fraction:fixed?fixedFraction:cap*.75}};}
   if(name==='walk_preview'){assert.equal(args.steering.pattern,fixed?'a':'b');assert.equal(args.steering.fraction,fixed?fixedFraction:cap*.75);preview=true;return {};}
   if(name==='walk_halt'){halts++;running=false;return {};}
   if(name==='info'&&!running)return {named_walk:{available:true,protocol:2,per_request_cycles:true,moving_vision:true,inline_steering:inline?1:undefined,steering_max_fraction:cap},named_turn:{partial_turn:true},channel_state:{channels:[row]}};
   if(name==='info'){if(stop)b.CHANNEL_SETUP.generation++;if(preview)cycle=2;return {named_walk:{run_id:8,cycles:2,running:cycle<2,completed_cycles:cycle,completed_steps:cycle===2?25:5,total_steps:25,waiting_for_vision:false}};}
   throw Error('Unexpected command '+name);
 }};
 vm.createContext(b);vm.runInContext(source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick=")),b);
 b.checkNamedWalkPath=async(d,g,signal,opts)=>{assert.equal(opts.courseCorrection,!fixed);return {path:'clear',floor_visible:true,capturedAt:Date.now(),steering:'right'};};
 b.checkNamedWalkPathAligned=async(d,g,signal,opts)=>{assert.equal(opts.courseCorrection,!fixed);checks++;return {path:'clear',floor_visible:true,capturedAt:Date.now(),steering:'left'};};
 if(fixed&&(!inline||cap<fixedFraction)){await assert.rejects(b.runNamedForwardWalk({cycles:2}),/requires updated Pico steering firmware/);assert.equal(starts,0);}
 else if(!inline){await assert.rejects(b.runNamedForwardWalk({cycles:2,courseCorrection:true,target:'door'}),e=>e.courseCorrection==='right');assert.equal(starts,0);}
 else if(stop){await assert.rejects(b.runNamedForwardWalk({cycles:2,courseCorrection:true,target:'door'}),/interrupted/);assert.equal(starts,1);assert.equal(halts,0,'generation owner handles Stop; old run must not send commands into a replacement session');}
 else{await b.runNamedForwardWalk({cycles:2,courseCorrection:true,target:'door'});assert.equal(starts,1);assert(preview);assert.equal(checks,1);assert(!commands.some(([name])=>name==='turn_run'));}
}
(async()=>{await scenario(true,false,.32,true,.30);await scenario(true,false,.16,true,.30);await scenario(true,false,.32,true,.28);await scenario(true,false,.16,true,.28);await scenario(true,false,.32,true,.24);await scenario(true,false,.16,true,.24);await scenario(true);await scenario(true,false,.32);await scenario(false);await scenario(true,true);await scenario(true,false,.32,true);await scenario(true,true,.32,true);await scenario(true,false,.16,true);await scenario(false,false,.32,true);console.log('PASS adaptive and saved fixed steering, initial/next-cycle owner mapping and calibration, old-controller refusal, one run without separate turn, Stop cancellation.');})().catch(e=>{console.error(e);process.exitCode=1;});
