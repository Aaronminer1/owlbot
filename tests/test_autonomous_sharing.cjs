const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');const source=fs.readFileSync(require('node:path').join(__dirname,'../app/src/main/assets/social-initiative.js'),'utf8');let human=false;
const b={localStorage:{getItem:()=>null},AUTONOMY:{enabled:true},MIND:{on:true,voice:true,autonomyTurn:true,lastSpoke:0},APP:{resting:false,settings:false},VOICE:{busy:false,queue:[]},now:()=>100000,humanConversationOwnsResources:()=>human};vm.createContext(b);vm.runInContext(source,b);
assert(b.autonomousObservationSpeechReady('The silver car has large treaded wheels.'));
b.MIND.lastSpoke=90000;assert(!b.autonomousObservationSpeechReady('Another thought.'));b.MIND.lastSpoke=0;
for(const [o,k] of [[b.APP,'resting'],[b.APP,'settings'],[b.VOICE,'busy']]){o[k]=true;assert(!b.autonomousObservationSpeechReady('Look at that.'));o[k]=false;}
for(const [o,k] of [[b.MIND,'voice'],[b.MIND,'on'],[b.AUTONOMY,'enabled'],[b.MIND,'autonomyTurn']]){o[k]=false;assert(!b.autonomousObservationSpeechReady('Look at that.'));o[k]=true;}
human=true;assert(!b.autonomousObservationSpeechReady('Look at that.'));human=false;
b.VOICE.queue.push('speech');assert(!b.autonomousObservationSpeechReady('Look at that.'));b.VOICE.queue=[];
vm.runInContext('SOCIAL_INITIATIVE.enabled=false',b);assert(!b.autonomousObservationSpeechReady('Look at that.'));
console.log('PASS: declarative discoveries speak without a person detector; speech cadence, owner speech, queued audio, quiet, sleep and autonomy pause remain effective.');
