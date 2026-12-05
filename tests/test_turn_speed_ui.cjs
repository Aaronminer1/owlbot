const fs=require('fs'),vm=require('vm'),path=require('path'),assert=require('assert/strict');
const source=fs.readFileSync(path.join(__dirname,'../app/src/main/assets/drive-robot.js'),'utf8');
const fn=source.slice(source.indexOf('async function saveDriveTurnSpeed'),source.indexOf('async function runDriveTurn'));
(async()=>{let speed=1600,support=1,calls=[];const b={DRIVE_ROBOT:{busy:false},NW:{running:false},CHANNEL_SETUP:{live:false,busy:false},$:()=>({value:speed}),prefsSave(){},channelCommand:async(a,v)=>{calls.push(a);return a==='info'?{named_turn:{turn_speed_control:support}}:{moved:false,named_turn:{turn_speed_limit_us_s:v.speed_us_s}};}};vm.createContext(b);vm.runInContext(fn,b);
 await b.saveDriveTurnSpeed();assert.deepEqual(calls,['info','turn_speed']);
 calls=[];support=0;await assert.rejects(b.saveDriveTurnSpeed(),/Update the Pico/);assert.deepEqual(calls,['info']);
 for(speed of [0,3201,1.5]){calls=[];await assert.rejects(b.saveDriveTurnSpeed(),/whole number/);assert.equal(calls.length,0);}
 speed=3200;support=1;b.NW.running=true;calls=[];await assert.rejects(b.saveDriveTurnSpeed(),/Stop movement/);assert.equal(calls.length,0);
 console.log('PASS turn-speed save without movement, legacy firmware refusal and invalid/busy protection.');
})().catch(e=>{console.error(e);process.exitCode=1;});
