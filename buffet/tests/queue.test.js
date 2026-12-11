import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {dispatch,rank} from '../src/dispatch.js'
import {drain} from '../src/queue.js'
const accounts=['openai','claude'].map((provider,i)=>({provider,id:'A'+i,total:20,left:20,lines:[]}))
const panels=new Map(accounts.map(a=>[a.id,a]))
panels.set('Queue',{lines:[]})
const config={repo:'AkarshSharma2012/buffet-sandbox-20261211-2235',accounts,limit:2,maxOpen:2,reviewers:2,budget:20,requireCI:false}
assert.equal(rank(accounts,accounts[0])[0],accounts[1])
await assert.rejects(drain({config,jobs:[1,2,3]}),/capacity/)
if(process.env.BUFFET_E2E==='yes'){
 const stamp=Date.now(),sizes=[]
 const run=async(cmd,args)=>{
 const q=JSON.parse(args.at(-1).slice(args.at(-1).indexOf('{')))
 const result=q.goal?{tasks:[1,2,3].map(n=>({file:`probe${stamp}_${n}.js`,title:`Add constant ${n}`}))}:q.text?{approve:true,reason:'Valid constant'}:{text:`const value=${q.file.at(-4)}`}
 return {stdout:JSON.stringify(result)}
 }
 await dispatch({config,panels,goal:'Add three constants',signal:new AbortController().signal,run,finish:async ctx=>{
 sizes.push(ctx.jobs.length)
 await drain(ctx,tmpdir())
 console.log('Merged',ctx.jobs.map(j=>j.pr))
 }})
 assert.deepEqual(sizes,[2,1]);assert.equal(panels.size,3)
}
