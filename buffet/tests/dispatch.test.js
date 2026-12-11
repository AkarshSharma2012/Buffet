import assert from 'node:assert/strict'
import {plan} from '../src/dispatch.js'
const agents=[1,4].map(left=>({left,lines:[],provider:'openai'})), order=[]
const tasks=[{title:'add example',file:'example.js'}]
assert.deepEqual(await plan(agents,a=>{order.push(a.left);if(a.left===4)throw Error();return {tasks}},'example'),tasks)
assert.deepEqual(order,[4,1])
await assert.rejects(plan(agents,()=>({tasks:tasks.concat(tasks)}),'test'))
