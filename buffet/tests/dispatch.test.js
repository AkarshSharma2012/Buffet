import assert from 'node:assert/strict'
import {plan} from '../src/dispatch.js'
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
