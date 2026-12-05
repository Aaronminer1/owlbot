const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'../app/src/main/assets'),source=fs.readFileSync(path.join(root,'named-walk.js'),'utf8');
const code=source.slice(0,source.indexOf("$('#btnNamedWalkSave').onclick="));
function fixture(stage,thermal=true,local=false){
 let calls=0;const b={Date,Promise,setTimeout,clearTimeout,HEAD:{generation:7},S:{cameraFacing:'front',camOK:true},NW:{},cameraGeneration:1};
 const lose=point=>{if(stage===point){b.S.camOK=false;b.cameraGeneration++;video.srcObject=null;video.videoWidth=0;video.videoHeight=0;}};
 const video={videoWidth:480,videoHeight:640,srcObject:{getVideoTracks:()=>[{getSettings:()=>({facingMode:'user'})}]},requestVideoFrameCallback:cb=>{setImmediate(()=>{lose('frame');cb();});return 1;},cancelVideoFrameCallback(){}};
 Object.assign(b,{$:id=>id==='#vid'?video:{value:id==='#walkForwardCamera'?'front':id==='#walkVisionRoute'?local?'local':'follow':'model'},thermalModerate:()=>thermal&&!b.S.camOK,
 enableCamera:async()=>{lose('open');return true;},localVisionRoute:()=> 'cloud',localVisionReady:()=>local,
 reserveModelRateSlot:async()=>{lose('reservation');return {};},grabFrameDataUrl:async()=>{lose('capture');return b.S.camOK?'data:image/jpeg;base64,test':null;},
 document:{createElement:()=>({width:0,height:0,getContext:()=>({drawImage(){}}),toDataURL:()=> 'data:image/jpeg;base64,test'})},
 PROVIDERS:{},mindHeaders:()=>({}),mindFetch:async()=>{lose('inference');return {ok:true,json:async()=>({choices:[{message:{content:'CLEAR'}}]})};},
 localVisionInfer:async()=>{lose('inference');return {text:'CLEAR'};}});
 vm.createContext(b);vm.runInContext(code,b);b.readWalkingHeadView=async()=>{lose(++calls===1?'head-before':'head-after');return null;};
 return b;
}
(async()=>{
 for(const thermal of [true,false])for(const local of [false,true])for(const stage of ['open','head-before','frame','inference','head-after',...(local?[]:['reservation','capture'])]){
  const b=fixture(stage,thermal,local);
  await assert.rejects(b.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7}),e=>e.navigationKind===(thermal?'camera_cooling':'camera_unavailable'),`${stage} local=${local} thermal=${thermal}`);
 }
 const ok=fixture('none');assert.equal((await ok.checkNamedWalkPathAligned('forward',()=>{},null,{keepAligned:true,headGeneration:7})).path,'clear');
 const html=fs.readFileSync(path.join(root,'growbot-brain.html'),'utf8');
 const perception=html.slice(html.indexOf('async function perceptionTick(){'),html.indexOf('\nfunction startPerceptionLoop',html.indexOf('async function perceptionTick(){')));
 const p={walkingStreamStatus:()=>({active:true}),identityEnrollmentActive:()=>{throw Error('Ambient perception ran during camera recovery');}};vm.createContext(p);vm.runInContext(perception,p);await p.perceptionTick();
 console.log('PASS: camera lifecycle loss at every capture/inference await, local/cloud routes, cooling/transient classification, successful view and ambient exclusion during recovery.');
})().catch(e=>{console.error(e);process.exitCode=1});
