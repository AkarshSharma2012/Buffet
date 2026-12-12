// Cross-process signed claim test against the disposable sandbox. Opt in with BUFFET_REMOTE=yes.
import assert from 'node:assert/strict'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import {postGoal,claimRemote} from '../src/dispatch.js'
import {drain,restoreQueue} from '../src/queue.js'
import {localKey} from '../src/github.js'
const repo='AkarshSharma2012/buffet-sandbox-20261211-2235'
const stamp=process.env.BUFFET_STAMP||String(Date.now())
function setup(home,peers){
 const accounts=['openai','claude'].map((provider,i)=>({provider,id:'A'+i,total:10}))
 const panels=new Map(accounts.map(a=>[a.id,{...a,left:a.total,lines:[]}]))
 panels.set('Queue',restoreQueue(home,repo))
 return {panels,config:{repo,accounts,peers,limit:2,maxOpen:2,budget:10,reviewers:1,requireCI:false}}
}
const run=async(cmd,args)=>{
 const q=JSON.parse(args.at(-1).slice(args.at(-1).indexOf('{')))
 const result=q.goal?{tasks:[{title:`Remote constant ${stamp}`,file:`remote${stamp}.js`}]}:q.text?{approve:true,reason:'Valid constant'}:{text:`const remote=${stamp}`}
 return {stdout:JSON.stringify({type:'done',provider:args[1],text:JSON.stringify(result)})}
}
const role=process.env.BUFFET_ROLE
if(role==='claim'){
 const home=process.env.BUFFET_HOME, {panels,config}=setup(home,JSON.parse(process.env.BUFFET_PEERS))
 try{
  const job=await claimRemote({config,panels,n:Number(process.env.BUFFET_ISSUE),signal:new AbortController().signal,run,finish:ctx=>drain(ctx,home)})
  console.log(JSON.stringify({won:true,pr:job.pr}))
 }catch(error){console.log(JSON.stringify({won:false,error:String(error.message).slice(0,80)}))}
}else if(process.env.BUFFET_REMOTE==='yes'){
 const exec=promisify(execFile), self=fileURLToPath(import.meta.url)
 const poster=mkdtempSync(tmpdir()+'/poster-'), key=localKey(poster)
 const {panels,config}=setup(poster,{})
 const [n]=await postGoal({config,panels,home:poster,goal:'Add one remote constant',signal:new AbortController().signal,run})
 const claim=async peers=>JSON.parse((await exec(process.execPath,[self],{env:{...process.env,BUFFET_REMOTE:'',BUFFET_ROLE:'claim',BUFFET_STAMP:stamp,BUFFET_HOME:mkdtempSync(tmpdir()+'/peer-'),BUFFET_ISSUE:String(n),BUFFET_PEERS:JSON.stringify(peers)},timeout:240000})).stdout.trim().split('\n').at(-1))
 const stranger=localKey(mkdtempSync(tmpdir()+'/stranger-')).publicKey
 assert.deepEqual(await claim({A9:stranger}),{won:false,error:'untrusted'})
 const results=await Promise.all([claim({A1:key.publicKey}),claim({A1:key.publicKey})])
 assert.equal(results.filter(r=>r.won).length,1,JSON.stringify(results))
 console.log('Remote issue',n,'results',JSON.stringify(results))
}
