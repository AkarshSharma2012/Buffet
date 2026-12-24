import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {bars,count,mark,openStats,rows,saveStats,DAY,STEP} from '../src/stats.js'
const now=Math.ceil(Date.now()/3600000)*3600000, MIN=60000
const home=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-stats-')), file=path.join(home,'graphs.jsonl')
try{
 // An old row, a broken line, a row from far in the future and one good row with a value that is not a number.
 fs.writeFileSync(file,[JSON.stringify({t:now-DAY-STEP,id:'B1',in:9}),'{broken',JSON.stringify({t:now+DAY,id:'B1',in:9}),JSON.stringify({t:now-30*MIN,id:'B1',in:5,out:'x',extra:1})].join('\n')+'\n')
 openStats(home,now)
 assert.deepEqual(rows,[{t:now-30*MIN,id:'B1',in:5}])
 assert.equal(fs.readFileSync(file,'utf8').trim().split('\n').length,1)
 count('B1',{in:100,out:10,msgs:0},now-5*MIN);count('B1',{in:50},now-5*MIN+STEP-1);count('A1',{in:7},now-5*MIN)
 mark('B1','busy',1,now-5*MIN);mark('B1','busy',1,now-5*MIN);mark('A1','busy',1,now-5*MIN)
 mark('claude','left',60,now-2*MIN);mark('claude','left',58,now-MIN)
 const hour=bars(60*MIN,40,{now}), sum=(b,k)=>b.list.reduce((n,x)=>n+(x[k]??0),0)
 assert.equal(hour.step*hour.list.length,60*MIN)
 assert.ok(hour.list.length<=40)
 assert.deepEqual([sum(hour,'in'),sum(hour,'out'),hour.most],[162,10,2])
 assert.equal(sum(bars(10*MIN,60,{now,id:'B1'}),'in'),150)
 assert.equal(bars(60*MIN,40,{now}).list.findLast(b=>b.claude!=null).claude,58)
 for(const span of [10*MIN,60*MIN,DAY])for(const most of [6,17,60,200]){
  const b=bars(span,most,{now});assert.ok(b.list.length<=Math.max(most,1)&&b.list.length*b.step===span,`${span} ${most}`)
 }
 // The unfinished row waits, and nothing is written twice.
 count('B1',{in:1},now);saveStats(false,now);saveStats(false,now)
 const written=()=>fs.readFileSync(file,'utf8').trim().split('\n').map(JSON.parse)
 assert.deepEqual(written().map(r=>r.in??r.left),[5,150,7,60,58])
 // While the file cannot be written, the rows wait for the next time.
 fs.chmodSync(file,0o444);let locked=false;try{fs.appendFileSync(file,'')}catch{locked=true}
 saveStats(true,now);fs.chmodSync(file,0o666);if(locked)assert.equal(written().length,5)
 saveStats(true,now);assert.equal(written().length,6)
 // Setting the clock back keeps what was already counted.
 rows.length=0;openStats(home,now-60*MIN);assert.equal(rows.length,6);rows.length=0;openStats(home,now)
}finally{fs.rmSync(home,{recursive:true,force:true})}
// A final report without some numbers, or a lower one, takes nothing away, and a build at the same time stays counted.
{
 const {parseEvent,spend}=await import('../src/chat.js'), {record}=await import('../src/log.js')
 const p={id:'T1',lines:[]}, send=e=>parseEvent(p,JSON.stringify(e)), today=()=>[p.today.tokensIn,p.today.tokensOut]
 for(const k of [1,2]){send({type:'connection_phase',phase:'sending request'});send({type:'text_delta',text:'x'});send({type:'tokens',prompt_tokens:1000,cache_read_input:900,output:100});if(k===1)spend(p,{in:5000,cached:0,out:2000})}
 send({type:'done',run_usage:{prompt_tokens:null,cache_read_input_tokens:null,completion_tokens:150}})
 assert.deepEqual(today(),[7000,2200]);assert.deepEqual(p.spent,{in:2000,cached:1800,out:200})
 send({type:'done',run_usage:{prompt_tokens:2500,completion_tokens:300}});assert.deepEqual(today(),[7500,2300])
 const mine=()=>rows.filter(r=>r.id==='T1').reduce((n,r)=>({msgs:n.msgs+(r.msgs??0),timed:n.timed+(r.timed??0)}),{msgs:0,timed:0})
 record('You','user','to T1: hello');assert.deepEqual(mine(),{msgs:1,timed:200})
}
