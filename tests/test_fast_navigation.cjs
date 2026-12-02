const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const root=require('node:path').join(__dirname,'../app/src/main/assets/')+require('node:path').sep;
const nav=require(root+'navigation-vision.js'),api=require(root+'openai-provider.js');
const source=fs.readFileSync(root+'named-walk.js','utf8');
const box={};box.startNamedMotionLease=()=>()=>{};vm.createContext(box);vm.runInContext(source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick=")),box);
const decode=a=>nav.expand(JSON.stringify(a));
assert.equal(box.parseCombinedWalkCourse(decode(['C',true,'R',false,'Nearby floor is open']),'door').steering,'right');
for(const a of [['B',true,'R',false,'Bags occupy the floor'],['U',false,'C',false,'Floor is not visible'],['C',false,'C',false,'Floor is not visible'],['C',true,'U',false,'Route cannot be located'],['C',true,'C',true,'Destination is directly nearby']])assert.throws(()=>box.parseCombinedWalkCourse(decode(a),'door'));
for(const a of [[],['C','true','R',false,'Open floor nearby'],['C',true,'RIGHT',false,'Open floor nearby'],['C',true,'R','false','Open floor nearby'],['C',true,'R',false,'ok'],['C',true,'R',false,'Open floor nearby','extra']])assert.throws(()=>decode(a));
assert.throws(()=>nav.expand('CLEAR'));assert.throws(()=>nav.expand('null'));
const view={path:'clear',floor_visible:true,steering:'right',capturedAt:100,cameraFacing:'front',headGeneration:3};
const ctx={now:1000,facing:'front',generation:3,direction:'right'};
assert(nav.reusable(view,ctx));
for(const changed of [{now:2100},{now:0},{facing:'back'},{generation:4},{direction:'left'}])assert(!nav.reusable(view,{...ctx,...changed}));
for(const changed of [{path:'blocked'},{floor_visible:false},{target_near:true},{headingCapturedAt:-2000},{capturedAt:NaN}])assert(!nav.reusable({...view,...changed},ctx));
assert.deepEqual(api.requestBody({model:'gpt-6.1-terra',messages:[],openai_reasoning_effort:'none'}).reasoning,{effort:'none'});
assert.equal(api.requestBody({model:'gpt-6.2-sol',messages:[],reasoning_effort:'none'}).reasoning,undefined);
assert.throws(()=>api.requestBody({model:'x',messages:[],openai_reasoning_effort:'invalid'}));
let walkingModel='gpt-6.1-terra';
let payload,report=JSON.stringify(['C',true,'R',false,'Open floor toward doorway']),provider='openai-chatgpt';
const video={videoWidth:480,videoHeight:640,srcObject:{getVideoTracks:()=>[{getSettings:()=>({facingMode:'user'})}]},requestVideoFrameCallback:cb=>setImmediate(cb),cancelVideoFrameCallback(){}};
Object.assign(box,{Date,Promise,setTimeout,clearTimeout,OwlNavigation:nav,HEAD:{generation:7},S:{cameraFacing:'front'},
 $:id=>id==='#vid'?video:{value:({'#walkForwardCamera':'front','#walkVisionRoute':'fast-openai','#mProvider':provider,'#mBase':'https://api.openai.com/v1','#mVisionModel':'gpt-6.2-sol','#walkVisionModel':walkingModel})[id],textContent:''},
 localVisionRoute:()=> 'local',localVisionReady:()=>true,reserveModelRateSlot:async kind=>{assert.equal(kind,'navigation');return {};},grabFrameDataUrl:async()=> 'data:image/jpeg;base64,test',enableCamera:async()=>true,
 PROVIDERS:{},mindHeaders:()=>({}),mindFetch:async(url,opts)=>{payload=JSON.parse(opts.body);return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:report}}]})};}});
async function testTurn(){
 const code=fs.readFileSync(root+'drive-robot.js','utf8');let polls=0,reads=0,starts=0,stop=false,errorMode='';
 const row={channel:4,enabled:true,calibrated:true,name:'turn',a_name:'Open',b_name:'Closed',a_us:1103,b_us:1524,center_us:1314};
 const turn={turn_protocol:2,partial_turn:true,run_id:17,running:false,completed_cycles:1,completed_steps:10,total_steps:10};
 const b={Date,Promise,setTimeout:f=>f(),APP:{settings:false},CHANNEL_SETUP:{generation:1,drafts:{}},bodyControllerReady:()=>true,ownerBodyMotionProblem:()=>stop?'Owner stopped':null,$:id=>({value:id==='#turnAPhysical'?'right':'4'}),channelCommand:async(name,args)=>{
   if(name==='info'){reads++;return {named_turn:{...turn,run_id:['wrong-run','fault-wrong-run'].includes(errorMode)&&starts?99:17,...(errorMode.startsWith('fault')&&starts?{error:'turn_control_timed_out',holding_after_fault:errorMode!=='fault-unconfirmed'}:{})},named_walk:{running:false},channel_state:{channels:[row],commanded:{4:errorMode==='not-closed'?1400:1524}}};}
   if(name==='turn_run'){starts++;return {named_turn:{...turn,running:true,turn_fraction:args.fraction||1}};}
   if(name==='turn_keepalive'){polls++;if(errorMode.startsWith('fault'))throw Error('turn_control_timed_out');if(errorMode==='disconnect')throw Error('connection lost');if(errorMode==='owner-stop')stop=true;if(polls>=3)throw Error('no_matching_turn');return {named_turn:{...turn,running:true,completed_cycles:0}};}
   throw Error('Unexpected command '+name);
 }};
 b.startNamedMotionLease=()=>()=>{};vm.createContext(b);vm.runInContext(code.slice(0,code.indexOf('async function driveRobotAction(')),b);
 await b.runDriveTurn('right',{fraction:.08});assert.equal(starts,1);assert.equal(reads,2);assert.equal(polls,3);
 for(const mode of ['fault','fault-unconfirmed','fault-wrong-run']){polls=reads=starts=0;stop=false;errorMode=mode;await assert.rejects(b.runDriveTurn('right',{fraction:.08}),e=>e.walkingConnection===(mode==='fault'));}
 for(const mode of ['wrong-run','not-closed','disconnect','owner-stop']){polls=reads=starts=0;stop=false;errorMode=mode;await assert.rejects(b.runDriveTurn('right',{fraction:.08}));assert.equal(starts,1,'never replay a failed turn');}
}
(async()=>{
 assert.equal(box.walkingVisionRoute(),'cloud');
 const r=await box.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7,target:'door',courseCorrection:true});
 assert.equal(r.steering,'right');assert.equal(payload.model,'gpt-6.1-terra');assert.equal(payload.openai_reasoning_effort,'none');assert.match(payload.messages[0].content[0].text,/JSON array/);assert.equal(payload.messages[0].content[1].image_url.detail,undefined);
 for(const bad of ['["B",true,"R",false,"Bags occupy nearby floor"]','["C",true,"U",false,"Route is hidden"]','not JSON']){report=bad;await assert.rejects(box.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7,target:'door',courseCorrection:true}));}
 walkingModel='gpt-5.6-luna';report='C';
 const clear=await box.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7,target:'door',courseCorrection:false});
 assert.equal(clear.path,'clear');assert.equal(payload.model,walkingModel);assert.equal(payload.messages[0].content[1].image_url.detail,'low');assert.match(payload.messages[0].content[0].text,/exactly one letter/);
 assert.equal(payload.openai_reasoning_effort,'none');assert.equal(box.walkingVisionRoute(),'cloud','installed local model must not become a fallback');
 for(const reply of ['B','U','T','CB','CLEAR','C because clear','c','', '["C",true,"U",false,"open floor"]']){
  report=reply;await assert.rejects(box.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7,target:'door',courseCorrection:false}));
 }
 assert.throws(()=>nav.expandClearance('T'),/without a requested target/);
 assert.equal(nav.expandClearance(' C '),'CLEAR');assert.equal(nav.expandClearance('B'),'BLOCKED');assert.equal(nav.expandClearance('U'),'UNKNOWN');assert.equal(nav.expandClearance('T','shelf'),'TARGET');
 await testTurn();
 console.log('PASS compact navigation clearance/heading/arrival rejection, freshness and camera invalidation, explicit reasoning, actual camera-path adapter, reduced turn round trips, owner Stop/disconnect/no-replay/closed-endpoint checks.');
})().catch(e=>{console.error(e);process.exitCode=1;});
