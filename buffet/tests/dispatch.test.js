import assert from 'node:assert/strict'
import {plan,availableSlots,selectBuilders,assignClaim} from '../src/dispatch.js'
const first={provider:'claude',quota:90,left:3},second={provider:'openai',quota:60,left:3}
const pair=[second,first]
assert.deepEqual(selectBuilders(pair,2,5),[first,second])
assert.deepEqual(selectBuilders(pair,2,4),[first])
assert.deepEqual(selectBuilders(pair,2,1),[])
assert.deepEqual(selectBuilders([first,{...second,quota:0}],2,5),[])
assert.deepEqual(selectBuilders([first,{...second,left:1}],2,5),[first])
assert.deepEqual(selectBuilders([first,{...first}],2,5),[])
assert.equal(first.left,3)
const expired={...first,id:'A1',quota:0,lines:[]}
const spare={...first,id:'A2',lines:[]}
const claimed={n:18,agent:expired,branch:'buffet/18'}
const messages=[]
const github={api:async(path,payload)=>messages.push([path,payload.body])}
await assert.rejects(assignClaim(github,claimed,[expired,second],3),/capacity/)
await assignClaim(github,claimed,[expired,second,spare],3)
assert.equal(claimed.agent,spare)
assert.equal(claimed.branch,'buffet/18')
assert.deepEqual(messages,[['issues/18/comments','Reassigned from A1 to A2']])
const queue={waiting:new Map([[42,1000],[43,2000]])}
const limits={limit:2,maxOpen:3}
const open=async()=>({state:'open'})
await assert.rejects(availableSlots(queue,limits,open),/capacity/)
assert.equal(await availableSlots(queue,limits,async path=>({state:path==='pulls/42'?'closed':'open'})),1)
assert.deepEqual([...queue.waiting.keys()],[43])
await assert.rejects(availableSlots(queue,limits,async()=>({})),/status/)
assert.equal(await availableSlots(queue,{limit:5,maxOpen:2},open),2)
const agents=[1,4].map(left=>({left,lines:[],provider:'openai'})), order=[]
const tasks=[{title:'add example',file:'example.js'}]
assert.deepEqual(await plan(agents,a=>{order.push(a.left);if(a.left===4)throw Error();return {tasks}},'example'),tasks)
assert.deepEqual(order,[4,1])
await assert.rejects(plan(agents,()=>({tasks:tasks.concat(tasks)}),'test'))
const tree=['src/example.js','credentials.json','.env','huge.js','link.md','secret.json'].map(path=>({
 path,mode:path==='link.md'?'120000':'100644',size:path==='huge.js'?6000:42
}))
let context
await plan(agents,(_,prompt)=>{context=prompt;return {tasks}},'update example',tree)
assert.deepEqual(context.files,['src/example.js'])
await assert.rejects(plan(agents,()=>({tasks:[...tasks,{title:'collision',file:'Example.js'}]}),'test',tree))
for(const file of ['src/Example.js','credentials.json','secret.json','huge.js','link.md']){
 await assert.rejects(plan(agents,()=>({tasks:[{title:'invalid',file}]}),'test',tree))
}
