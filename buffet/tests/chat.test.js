import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {chat,stopChat} from '../src/chat.js'
import {suggest} from '../src/commands.js'
import {bars,rows} from '../src/stats.js'
import {set,useSettings} from '../src/settings.js'
import {failure} from '../src/team.js'
// Fake jcode process that streams NDJSON in awkward chunk boundaries.
function fake(events,code=0){
 const calls=[]
 const spawnFn=(bin,args,opts)=>{
  calls.push({bin,args,opts})
  const proc=new EventEmitter()
  proc.stdout=new EventEmitter();proc.stderr=new EventEmitter();proc.kill=()=>{proc.killed=true}
  setImmediate(()=>{
   const text=events.map(e=>JSON.stringify(e)).join('\n')+'\n'
   proc.stdout.emit('data',text.slice(0,7));proc.stdout.emit('data',text.slice(7))
   proc.emit('close',code)
  })
  return proc
 }
 return {calls,spawnFn}
}
const panel={provider:'claude',lines:[]}
const first=fake([{type:'start',session_id:'s1'},{type:'text_delta',text:'Hel'},{type:'text_delta',text:'lo'},{type:'tool_start',name:'read'},{type:'text_delta',text:'Done'}])
await chat(panel,'hi; rm -rf /',{spawnFn:first.spawnFn,cwd:'.'})
assert.deepEqual(panel.lines,['\u276f hi; rm -rf /','Hello','\u2699 read','Done'])
assert.equal(panel.session,'s1')
assert.equal(first.calls[0].opts.shell,undefined)
assert.equal(first.calls[0].args.at(-1),'hi; rm -rf /')
assert.ok(!first.calls[0].args.includes('--resume'))
const second=fake([{type:'text_delta',text:'again'}])
await chat(panel,'more',{spawnFn:second.spawnFn,cwd:'.'})
assert.deepEqual(second.calls[0].args.slice(-4),['--resume','s1','--','more'])
const failing=fake([{type:'error',message:'not logged in\ntrace'}],1)
await chat(panel,'x',{spawnFn:failing.spawnFn,cwd:'.'})
assert.deepEqual(panel.lines.slice(-2),['\u276f x','\u2717 not logged in'],'the reason is the last thing it says')
// The exit code is only for a turn that ends without a reason. A command that failed is none, and neither is an error it got past.
const bash=[{type:'tool_start',name:'bash'},{type:'tool_done',name:'bash',error:'exit 1'}], locked={type:'error',message:'database is locked'}, again={type:'connection_phase',phase:'sending request'}
const ends=async(...events)=>{const from=panel.lines.length;await chat(panel,'y',{spawnFn:fake(events,1).spawnFn,cwd:'.'});return panel.lines.slice(from+1)}
for(const events of [[],bash,[locked,again,{type:'text_delta',text:'Now it works'}],[locked,again,...bash],[{type:'error',message:' '}],[{type:'error'}]]){
 const lines=await ends(...events);assert.equal(lines.at(-1),'\u2717 jcode exited with code 1. Check that you are logged in for claude',JSON.stringify(events))
}
for(const events of [[locked],[...bash,locked],[locked,...bash],[locked,again,locked]]){
 const lines=await ends(...events);assert.ok(!lines.some(l=>l.includes('exited')),lines.join());assert.equal(failure(lines),'database is locked')
}
assert.equal(panel.proc,null)
assert.equal(stopChat(panel),false)
assert.deepEqual(suggest('/st').map(c=>c.name),['/stop','/stack'])
assert.equal(suggest('/').length>10,true)
assert.deepEqual(suggest('/build x'),[])
assert.deepEqual(suggest('hello'),[])
// Every model request counts. jcode's final `usage` covers only the last one, and `run_usage` all of them.
const ask=(input,output,cached)=>[{type:'connection_phase',phase:'sending request'},{type:'text_delta',text:'x'},{type:'message_end'},
 {type:'tokens',prompt_tokens:input>>1,output:1,cache_read_input:cached},{type:'tokens',prompt_tokens:input,output,cache_read_input:cached}]
const usage={prompt_tokens:300,output_tokens:30}, whole={prompt_tokens:600,output_tokens:63,cache_read_input_tokens:500}
const busy={id:'T1',provider:'claude',lines:[]}
await chat(busy,'x',{spawnFn:fake([...ask(300,30,250),...ask(300,30,250),{type:'done',usage,run_usage:whole}]).spawnFn,cwd:'.'})
assert.deepEqual([busy.today.tasks,busy.today.tokensIn,busy.today.tokensOut],[1,600,63])
await chat(busy,'x',{spawnFn:fake([{type:'done',usage}]).spawnFn,cwd:'.'})
assert.deepEqual([busy.today.tasks,busy.today.tokensIn,busy.today.tokensOut],[2,900,93])
// A turn that is stopped halfway keeps what it has used.
await chat(busy,'x',{spawnFn:fake(ask(100,10,0),1).spawnFn,cwd:'.'})
assert.deepEqual([busy.today.tokensIn,busy.today.tokensOut],[1000,103])
const {agents}=bars(600000,60,{id:'T1'})
assert.deepEqual([agents[0].in,agents[0].cached,agents[0].out,agents[0].waits,agents[0].fails],[1000,500,103,3,1])

// Too fast with "stop": the turn ends after a model request that leads to a command, waits, and goes on in the same session.
const later=ms=>new Promise(r=>setTimeout(r,ms)), until=async ok=>{for(let k=0;k<300&&!ok();k++)await later(10);assert.ok(ok())}
const config={settings:{speedAction:'stop',speedAgent:1}};useSettings(config)
const step=(n,last)=>[{type:'connection_phase',phase:'sending request'},{type:'text_delta',text:`Part ${n}. `},...last?[]:[{type:'tool_start',name:'bash'}],{type:'message_end'},{type:'tokens',input:10,output:500}]
// Its events come one by one until it is killed.
function slow(...runs){
 const calls=[]
 return {calls,spawnFn:(bin,args)=>{
  const events=runs[calls.push(args)-1], proc=new EventEmitter();proc.stdout=new EventEmitter()
  const timer=setInterval(()=>{const e=events.shift();if(e)proc.stdout.emit('data',JSON.stringify(e)+'\n');else{clearInterval(timer);proc.emit('close',0)}},2)
  proc.kill=()=>{clearInterval(timer);setImmediate(()=>proc.emit('close',1))}
  return proc
 }}
}
const start={type:'start',session_id:'s9'}, fastOne={id:'F1',provider:'claude',lines:[]}
let run=slow([start,...step(1),...step(2),...step(3,true)],[start,...step(4),...step(5,true)],[start,...step(6,true)])
let turn=chat(fastOne,'job',{spawnFn:run.spawnFn,cwd:'.'})
await until(()=>/^waiting \d+m, over 1 tokens a second$/.test(fastOne.syncing));await later(300)
assert.equal(run.calls.length,1,'waits while it is too fast');assert.equal(fastOne.proc,null)
// A changed limit counts at once. This one lets the second run start and stops it again.
set('speedAgent','15');await until(()=>run.calls.length===2&&fastOne.syncing);set('speedAgent','off')
assert.equal(await turn,0)
assert.deepEqual(run.calls.map(a=>a.slice(-3)),[run.calls[0].slice(-3),['s9','--','Go on where you stopped.'],['s9','--','Go on where you stopped.']])
assert.deepEqual(fastOne.lines,['\u276f job','Part 1. ','\u2699 bash','Part 4. ','\u2699 bash','Part 6. '])
assert.deepEqual([fastOne.today.tasks,fastOne.today.tokensOut,fastOne.syncing],[1,1500,null])
// Stopping while it waits is final, and a turn on its last request just finishes.
set('speedAgent','1');rows.length=0;run=slow([start,...step(1),...step(2)],[]);turn=chat(fastOne,'job',{spawnFn:run.spawnFn,cwd:'.'})
await until(()=>fastOne.syncing);stopChat(fastOne);assert.equal(await turn,-1);await later(250);assert.equal(run.calls.length,1);assert.equal(fastOne.syncing,null)
rows.length=0;run=slow([start,...step(1,true)]);assert.equal(await chat(fastOne,'job',{spawnFn:run.spawnFn,cwd:'.'}),0);assert.equal(run.calls.length,1)
// A limit for the day ends the turn for good, also when the tokens come before the end of the request.
set('speedAgent','off');run=slow([start,...[0,1,2,4,3].map(k=>step(1)[k]),...Array(200).fill({type:'status_detail'}),...step(2)])
assert.equal(await chat(fastOne,'job',{spawnFn:run.spawnFn,cwd:'.',full:()=>'F1 is done for today'}),2)
assert.equal(fastOne.lines.at(-1),'\u2717 F1 is done for today');assert.equal(run.calls.length,1)
