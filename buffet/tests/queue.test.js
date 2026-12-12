import assert from 'node:assert/strict'
import {tmpdir} from 'node:os'
import {dispatch,rank,trackPR,availableSlots,resumeReviews} from '../src/dispatch.js'
import {restoreQueue} from '../src/queue.js'
import {drain} from '../src/queue.js'
const accounts=['openai','claude'].map((provider,i)=>({provider,id:'A'+i,total:20,left:20,lines:[]}))
const panels=new Map(accounts.map(a=>[a.id,a]))
panels.set('Queue',{lines:[]})
const config={repo:'AkarshSharma2012/buffet-sandbox-20261211-2235',accounts,limit:2,maxOpen:2,reviewers:2,budget:20,requireCI:false}
assert.equal(rank(accounts,accounts[0])[0],accounts[1])
await assert.rejects(drain({config,jobs:[1,2,3]}),/capacity/)
import {mkdtempSync,readFileSync} from 'node:fs'
const home=mkdtempSync(tmpdir()+'/queue-')
const originalQueue=restoreQueue(home,config.repo)
trackPR(originalQueue,17,1234)
assert.equal(restoreQueue(home,'other/repo').waiting.size,0)
const restored=restoreQueue(home,config.repo.toUpperCase())
assert.deepEqual([...restored.waiting],[[17,1234]])
assert.equal(await availableSlots(restored,config,async()=>({state:'closed'})),2)
assert.equal(restoreQueue(home,config.repo).waiting.size,0)
for(const scenario of ['cancel','changedBase','changedHead','failedAfterApproval','pass']){
 const controller=new AbortController()
 const job={agent:accounts[0],file:'one.js',title:'One',branch:'buffet/1',base:'base',sha:'head',pr:1,text:'true'}
 let checks=0,merges=0,reviewed=false
 const g={ci:async()=>++checks===2&&scenario==='failedAfterApproval'?'failed':'passed',api:async path=>{
 if(path==='git/ref/heads/main')return {object:{sha:'base'}}
 if(path==='pulls/1')return {head:{sha:reviewed&&scenario==='changedHead'?'changed':'head',ref:job.branch},base:{ref:'main',sha:'base'},state:'open',changed_files:1}
 if(path.endsWith('/files'))return [{filename:job.file,sha:'blob'}]
 if(path==='git/blobs/blob')return {content:Buffer.from(job.text).toString('base64')}
 if(path.endsWith('/comments')){assert.ok(!controller.signal.aborted);return {}}
 if(path.endsWith('/merge')){merges++;return {merged:true,sha:'a'.repeat(40)}}
 throw Error('unexpected request')
 }}
 const ask=async reviewer=>{
 assert.ok(panels.has('R1'))
 if(scenario==='cancel')controller.abort()
 assert.equal(checks,1);assert.equal(reviewer,accounts[1]);reviewed=true;return {approve:true,reason:'ok'}}
 const original=g.api
 g.api=async path=>path==='git/ref/heads/main'&&scenario==='changedBase'&&checks===2?{object:{sha:'new'}}:original(path)
 const work=drain({config,panels,agents:accounts,jobs:[job],g,ask,signal:controller.signal},home)
 if(scenario==='cancel')await assert.rejects(work,{name:'AbortError'})
 else if(scenario==='pass')await work
 else await assert.rejects(work,/stale|changed/)
 assert.equal(merges,Number(scenario==='pass'))
 assert.ok(!panels.has('R1'))
 const log=readFileSync(`${home}/review-1.log`,'utf8')
 assert.match(log,/Review #1 by A1 \(claude\) for A0 at head/)
 if(scenario==='cancel')assert.match(log,/Review cancelled/)
 else assert.match(log,/A1: Approved: ok\nVerdict posted/)
}
if(process.env.BUFFET_E2E==='yes'){
 config.requireCI=true
 let failures=0,repairs=0
 const stamp=Date.now(),sizes=[]
 const run=async(cmd,args)=>{
 const q=JSON.parse(args.at(-1).slice(args.at(-1).indexOf('{')))
 if(q.text)assert.equal(q.text,`const value=${q.file.at(-4)}`)
 if(q.feedback)repairs++
 const value=q.file?.endsWith('_1.js')&&!q.feedback?0:q.file?.at(-4)
 const result=q.goal?{tasks:[1,2,3].map(n=>({file:`probe${stamp}_${n}.js`,title:`Add constant ${n}`}))}:q.text?{approve:true,reason:'Valid constant'}:{text:`const value=${value}`}
 return {stdout:JSON.stringify({type:'done',provider:args[1],text:JSON.stringify(result)})}
 }
 panels.set('Queue',restoreQueue(home,config.repo))
 const stop=new AbortController()
 const finish=async ctx=>{
 assert.equal(restoreQueue(home,config.repo).waiting.size,ctx.jobs.length)
 const readCI=ctx.g.ci, tested=new Set()
 const ci=async sha=>{
   if(!tested.has(sha)){
     const job=ctx.jobs.find(j=>j.sha===sha)
     const blob=await ctx.g.api(`contents/${job.file}?ref=${sha}`)
     const source=Buffer.from(blob.content,'base64').toString()
     const ok=source===`const value=${job.file.at(-4)}`
     if(!ok)failures++
     await ctx.g.api(`statuses/${sha}`,{context:'buffet-sandbox/constant',state:ok?'success':'failure'})
     tested.add(sha)
   }
   return readCI(sha)
 }
 await drain({...ctx,g:{...ctx.g,ci}},home)
 console.log('Merged',ctx.jobs.map(j=>j.pr))
 }
 await assert.rejects(dispatch({config,panels,goal:'Add three constants',signal:stop.signal,run,finish:async ctx=>{
 sizes.push(ctx.jobs.length)
 if(sizes.length===2)stop.abort()
 await finish(ctx)
 }}),{name:'AbortError'})
 assert.equal(restoreQueue(home,config.repo).waiting.size,1)
 await resumeReviews({config,panels,signal:new AbortController().signal,run,finish})
 assert.equal(restoreQueue(home,config.repo).waiting.size,0)
 assert.equal(panels.get('Queue').reviews.size,0)
 assert.deepEqual(sizes,[2,1]);assert.equal(panels.size,3)
 assert.equal(failures,1);assert.equal(repairs,1)
}
