/* Owner-only local inspection. Never sends history to a service. */
(function(){
'use strict';
const byId=id=>document.getElementById(id),preview=byId('diagnosticPreview');
function refresh(){
 const diagnostics=FLIGHT_RECORDER.snapshot(),history=INTENTIONS.snapshot();
 byId('runtimeHistoryStatus').textContent=diagnostics.count+' diagnostic records; '+history.events.filter(e=>e.status==='pending').length+' queued events. '+[diagnostics.error,history.error].filter(Boolean).join(' ');
 byId('intentionHistory').textContent=JSON.stringify({intentions:history.intentions.slice(-30),events:history.events.slice(-32)},null,2);
}
byId('btnHistoryRefresh').onclick=refresh;
byId('btnDiagnosticPreview').onclick=()=>{FLIGHT_RECORDER.flush();preview.value=JSON.stringify(FLIGHT_RECORDER.snapshot(),null,2);preview.hidden=false;refresh();};
byId('btnDiagnosticCopy').onclick=()=>{
 if(preview.hidden||!preview.value){byId('runtimeHistoryStatus').textContent='Preview diagnostics first, then copy the displayed records.';return;}
 preview.focus();preview.select();preview.setSelectionRange(0,preview.value.length);
 let copied=false;try{copied=document.execCommand('copy');}catch(e){}
 byId('runtimeHistoryStatus').textContent=copied?'Displayed diagnostic preview copied.':'Copy was unavailable. The preview is selected; use the phone selection menu to copy it.';
};
byId('btnDiagnosticClear').onclick=()=>{FLIGHT_RECORDER.clear();preview.value='';preview.hidden=true;refresh();};
// Existing tasks are the only task scheduler; this is an attributed history.
TASKS.items.forEach(task=>INTENTIONS.syncTask(task));
flightRecord('session',{});refresh();
})();
