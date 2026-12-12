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
import {resumeReviews,rememberReview} from '../src/dispatch.js'
const queue={waiting:new Map([[12,1],[15,2]])}
const panels=new Map([['Queue',queue],['A1',agent]])
const config={repo:'test/example',budget:2,accounts:[{id:'A1'}]}
const options={config,panels,signal:new AbortController().signal,run:async()=>({stdout:JSON.stringify({type:'done',provider:'claude',text:'{}'})})}
await assert.rejects(resumeReviews(options),/no trusted/)
const budget={left:1}
rememberReview(queue,{pr:12,agent},budget,config.repo)
await assert.rejects(resumeReviews({...options,config:{...config,repo:'another/repo'}}),/no trusted/)
await resumeReviews({...options,finish:async({jobs,ask})=>{
 assert.deepEqual(jobs.map(j=>j.pr),[12])
 await ask(agent,{})
 await assert.rejects(ask(agent,{}),/budget/)
 queue.waiting.delete(12)
}})
assert.equal(budget.left,0)
await assert.rejects(resumeReviews(options),/no trusted/)
