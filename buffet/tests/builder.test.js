import assert from 'node:assert/strict'
import {meter,build,validate} from '../src/builder.js'
for(const provider of ['openai','claude']){
 const agent={provider,left:2,lines:[]}
 const ask=meter({budget:1},[agent],new AbortController().signal,async(cmd,args)=>{
 assert.equal(args[1],provider)
 return {stdout:'{"text":"const ok=true"}'}
 })
 const job={agent,file:'test.js'}
 await build({api:async()=>({tree:[]}),publish:j=>j.pr=3},ask,job)
 assert.equal(job.pr,3)
 assert.equal(agent.left,1)
 await assert.rejects(ask(agent,{}))
}
assert.throws(()=>validate('bad.js','const'))
assert.throws(()=>validate('x.md','password=example'))
