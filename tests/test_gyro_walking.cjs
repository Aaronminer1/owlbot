const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../app/src/main/assets'),nav=require(path.join(root,'navigation-vision.js')),source=fs.readFileSync(path.join(root,'named-walk.js'),'utf8');
const row={channel:4,name:'Turn',enabled:true,calibrated:true,a_name:'Closed',b_name:'Open',a_us:1500,b_us:1100,center_us:1300};
for(const physicalA of ['left','right']){
 const left=nav.adaptiveSteering({target_visible:true,route_location:'left'},physicalA,row,.30,.32);
 const right=nav.adaptiveSteering({target_visible:true,route_location:'right'},physicalA,row,.30,.32);
 assert.equal(left.fraction,.18);assert.equal(right.fraction,.32);
 assert.equal(left.pattern,physicalA==='right'?'a':'b');
 assert.equal(nav.adaptiveSteering({target_visible:false,route_location:'right'},physicalA,row,.30,.32).fraction,.30);
 assert.equal(nav.adaptiveSteering({target_visible:true,route_location:'left'},physicalA,row,0,.32).pattern,physicalA==='left'?'a':'b');
 assert.equal(nav.adaptiveSteering({target_visible:true,route_location:'center'},physicalA,row,.30,.32).fraction,.30);
}
(async()=>{
 let now=0,cycles=0,plans=0,started=false;const commands=[],steers=[];
 const b={Date:{now:()=>10000+now},Promise,AbortController,S:{cameraFacing:'front'},HEAD:{generation:1},APP:{resting:false,settings:false},CHANNEL_SETUP:{generation:1,live:false,busy:false},SPATIAL:{cfg:{enabled:true,mount:'body',frontOffsetMm:60}},OwlNavigation:nav,
 $:id=>({value:({'#walkMotionSupervisor':'ultrasonic','#walkRangeStopCm':'30','#walkSteeringMode':'fixed-right-30','#driveTurnChannel':'4','#turnAPhysical':'right'})[id]||'',textContent:''}),bodyControllerReady:()=>true,setTimeout:f=>{now+=125;f();},startNamedMotionLease:()=>()=>{},
 channelCommand:async(name,args)=>{commands.push(name);
 if(name==='info')return {channel_state:{channels:[row]},named_turn:{partial_turn:true},named_walk:{available:true,protocol:2,smooth_walk:true,visual_continuous:true,range_guard_protocol:1,range_steering_protocol:1,inline_steering:1,steering_max_fraction:.32}};
 if(name==='walk_run'){started=true;assert.equal(args.steering.fraction,.30);return {named_walk:{run_id:3,cycles:1,continuous:true,supervision:'ultrasonic',inline_steering:1,steering_fraction:.30}};}
 if(name==='walk_keepalive')return {named_walk:{run_id:3,running:true,continuous:true,completed_cycles:++cycles,waiting_for_vision:false}};
 if(name==='walk_steering'){assert.equal(args.run_id,3);assert(Number.isInteger(args.capture_offset_ms));steers.push(args.steering);return {named_walk:{run_id:3,range_steering_protocol:1,range_steering_pending:true}};}
 if(name==='walk_halt')return {};throw Error(name);
 }};vm.createContext(b);vm.runInContext(source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick=")),b);b.walkVisionClock=()=>now;
 b.readNativeSensors=()=>({sensorMode:'full',motion:{gyroscopeRadS:[0,started?-.08:0,0],gravityMps2:[0,9.81,0]},samples:{gyroscopeRadS:{active:true,sampleAt:10000+now},gravityMps2:{active:true,sampleAt:10000+now}}});
 b.checkNamedWalkPath=async()=>({capturedAt:now,cameraFacing:'front',headGeneration:1});b.assertWalkingHeadView=()=>{};
 b.checkNamedWalkPathAligned=async(d,g,signal,o)=>o.routePlan?{routePlan:true,capturedAt:now,cameraFacing:'front',headGeneration:1,target_visible:false,route_location:'unknown',direction:'left',floor_visible:true,sweep_clear:true,evidence:'Identified white car on lower shelf'}:{capturedAt:now};
 await assert.rejects(b.runNamedForwardWalk({continuous:true,target:'white car',courseCorrection:true,sessionGuard:()=>{if(cycles>=100)throw Error('Owner Stop');}}),/Owner Stop/);
 assert.equal(commands.filter(c=>c==='walk_run').length,1);assert.equal(commands.filter(c=>c==='walk_halt').length,1,'only final owner stop halts');
 assert(steers.some(s=>s.fraction<.2),'gyro reduces right trim even with no target');assert(steers.some(s=>s.pattern==='b'),'sustained right drift requests left steering');assert(steers.length>10,'gyro updates are independent of cloud cadence');assert.equal(vm.runInContext('NW.gyroTelemetry.active',b),false,'Stop deactivates gyro');
 assert(!commands.includes('walk_preview'));assert(!commands.includes('turn_run'));
 console.log('PASS real gait loop integrates gyro, corrects drift without a visible target, keeps one walk run and stops gyro updates on owner Stop.');
})().catch(e=>{console.error(e);process.exitCode=1;});
