const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');const root=require('node:path').join(__dirname,'../app/src/main/assets/')+require('node:path').sep;const html=fs.readFileSync(root+'growbot-brain.html','utf8');let held=false,aborted=0,cancelled=0;
const b={localStorage:{getItem:k=>k==='owlbot_personal_agency_v1'?'on':null},MIND:{abort:{abort(){aborted++;}}},acceptOwnerMotionRequest(){held=true;},cancelDriveRobot(){cancelled++;}};vm.createContext(b);vm.runInContext(fs.readFileSync(root+'social-initiative.js','utf8'),b);
const start=html.indexOf('function handleDirectBodyIntent('),end=html.indexOf('\nwindow.owlDirectBodyIntent',start);const fallback=html.indexOf('\nfunction parseNativeJson',start);let fn=html.slice(start,end>0?end:fallback);vm.runInContext(fn,b);
for(const t of ['Walk forward four cycles','Turn left','Just do it','Stand up'])assert.equal(b.handleDirectBodyIntent(t),false,'ordinary request must reach reasoning');
assert.equal(b.handleDirectBodyIntent('Andrew, please stop.'),true);assert(held);assert.equal(aborted,1);assert.equal(cancelled,1);
assert.match(b.personalAgencyGuidance(),/accept, negotiate, defer or decline/);assert.match(b.personalAgencyGuidance(),/Once you accept/);
console.log('PASS: ordinary body requests remain decisions, repeat commands cannot bypass reasoning, Stop immediately aborts late model actions and holds motion.');
