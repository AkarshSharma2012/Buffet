import assert from 'node:assert/strict'
import {meter,build,validate} from '../src/builder.js'
for(const [provider,reported] of [['openai','OpenAI'],['claude','Claude'],['claude','anthropic']]){
 const agent={provider,left:2,lines:[]}
 const ask=meter({budget:1},[agent],new AbortController().signal,async(cmd,args)=>{
 assert.equal(args[1],provider)
 assert.ok(args.includes('--ndjson'))
 assert.equal(args.includes('claude-opus-5-6'),provider==='claude')
 const events=[{type:'start'},{type:'text_delta',text:'partial'},
 {type:'done',provider:reported,text:JSON.stringify({text:'const ok=true'})}]
 return {stdout:events.map(e=>JSON.stringify(e)).join('\r\n')}
 })
 const job={agent,file:'test.js'}
 await build({api:async()=>({tree:[]}),publish:j=>j.pr=3},ask,job)
 assert.equal(job.pr,3)
 assert.equal(agent.left,1)
 await assert.rejects(ask(agent,{}))
}
assert.throws(()=>validate('bad.js','const'))
assert.throws(()=>validate('x.md','password=example'))
for(const sample of ['{"password":"example"}',String.raw`{"pass\u0077ord":"example"}`,"'api_key': 'example'",'Authorization: Bearer example','https://user:example@localhost','/share add example']){
 assert.throws(()=>validate('x.md',sample),/unsafe content/)
 const agent={provider:'openai',left:1}
 const ask=meter({budget:1},[agent],new AbortController().signal,()=>assert.fail('sent unsafe prompt'))
 await assert.rejects(ask(agent,{goal:sample}),/unsafe content/)
 assert.equal(agent.left,1)
}
validate('x.md','Fix task-list rendering')
for(const reported of ['openai',undefined,'anthropic','claude']){
 const agent={provider:'claude',left:1}
 const event={type:'done',provider:reported,text:JSON.stringify({approve:true})}
 const ask=meter({budget:1},[agent],new AbortController().signal,async()=>({stdout:JSON.stringify(event)}))
 if(['anthropic','claude'].includes(reported))assert.equal((await ask(agent,{})).approve,true)
 else await assert.rejects(ask(agent,{}),/provider mismatch/)
}
for(const type of ['error','tool_exec','interrupted','text_delta']){
 const agent={provider:'openai',left:1}
 const ask=meter({budget:1},[agent],new AbortController().signal,async()=>({stdout:JSON.stringify({type,text:'{}'})}))
 await assert.rejects(ask(agent,{}))
}
