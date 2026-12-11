import {receipt,undo} from '../src/undo.js'
import {meter} from '../src/builder.js'
import {writeFileSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'
const home=mkdtempSync(tmpdir()+'/undo-'),sha='a'.repeat(40)
writeFileSync(receipt(home,'a/b',1),sha)
for(const current of ['same','changed']){
 const replies=[{merged:true,merge_commit_sha:sha},{parents:[{}],files:[{filename:'file.js',status:'added',sha:'same'}]},{sha:current}]
 const work=undo(home,'a/b',1,null,{api:(p,b,m)=>replies.shift()||m})
 if(current==='same')assert.equal(await work,'DELETE')
 else await assert.rejects(work,/subsequent/)
}
const agent={provider:'claude',left:3}
await assert.rejects(meter({budget:3},[agent],AbortSignal.abort())(agent,{}),{name:'AbortError'})
assert.equal(agent.left,3)
