const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=__dirname+'/../app/src/main/assets/';
const rows=Array.from({length:500},(_,i)=>({id:JSON.stringify([1700000000000+i,'Kitchen '+i]),t:1700000000000+i,user:'kitchen marker'+i,owl:'Archived observation '+i}));
let direction;
const index={openCursor(range,order){direction=order;const list=order==='prev'?[...rows].reverse():rows;let i=0;const req={};
 const next=()=>queueMicrotask(()=>{req.result=i<list.length?{value:list[i++],continue:next}:null;req.onsuccess();});next();return req;}};
const db={transaction:()=>({objectStore:()=>({index:()=>index})})};
const b={Map,Promise,Date,IDBKeyRange:{only:x=>x},OwlContext:require(root+'context-window.js')};
vm.createContext(b);vm.runInContext(fs.readFileSync(root+'context-memory.js','utf8'),b);
b.memoryArchiveOpen=async()=>db;b.memoryRecords=()=>[];
(async()=>{
 const result=JSON.parse(await b.recallContextMemory('kitchen marker499'));
 assert.equal(direction,'prev');assert(result.archiveAvailable);
 assert(result.items.some(x=>x.text.includes('marker499')),'newest matching archived turn survives 400-candidate bound');
 console.log('PASS: 500-match archive retrieves latest evidence within bounded candidate scan.');
})().catch(e=>{console.error(e);process.exitCode=1;});
