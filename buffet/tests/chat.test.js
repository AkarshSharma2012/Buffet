import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {chat,stopChat} from '../src/chat.js'
import {suggest} from '../src/commands.js'
import {bars} from '../src/stats.js'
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
assert.ok(panel.lines.includes('\u2717 not logged in'))
assert.match(panel.lines.at(-1),/exited with code 1/)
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
