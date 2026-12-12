import {broker} from '../src/share.js'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {relay,serve,secret,digest,seal,open} from '../src/relay.js'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
let now=0
const send=relay(()=>now),code=secret(),id=digest(code),data=seal(code,{ok:true})
assert.throws(()=>open(secret(),data))
assert.throws(()=>open(code,data.slice(0,-4)))
send({op:'put',id,data});now=600000
assert.throws(()=>send({op:'take',id}))
const owner=secret(), servers=[]
async function host(handler){
 const s=serve(handler);servers.push(s)
 await new Promise(r=>s.listen(0,'127.0.0.1',r))
 return `http://127.0.0.1:${s.address().port}`
}
try{
 const config={accounts:[{id:'A1',provider:'openai'}],broker:await host(broker(owner,()=>({stdout:JSON.stringify({text:'ok'})}))),relay:await host(relay())}
 const giver=mkdtempSync(tmpdir()+'/give-'),receiver=mkdtempSync(tmpdir()+'/add-')
 const vault=secret()
 // Child exits before the next operation. Never put invitation data in argv or logs.
 const program=`
 import {sharing} from './src/share.js'
 import {homedir} from 'node:os'
 import {meter} from './src/builder.js'
 let body=''
 for await(const chunk of process.stdin)body+=chunk
 const {config,line}=JSON.parse(body)
 const share=sharing(homedir(),config)
 try{
   const agent={shared:true,provider:'openai',left:1}
   const ask=meter({share,budget:1},[agent],new AbortController().signal)
   const result=line==='run'?await ask(agent,{goal:'test'}):await share.command(line)
   process.stdout.write(JSON.stringify(result))
 }catch{process.exitCode=3}`
 async function execute(home,line,key=vault){
   const env={HOME:home,USERPROFILE:home,SystemRoot:process.env.SystemRoot,
     ...(home===giver?{BUFFET_ADMIN:owner}:{BUFFET_VAULT:key})}
   const child=spawn(process.execPath,['--input-type=module','-e',program],{
     cwd:new URL('../',import.meta.url),env,timeout:10000,stdio:['pipe','pipe','ignore']})
   let output=''
   child.stdout.on('data',chunk=>output+=chunk)
   const done=once(child,'close')
   child.stdin.end(JSON.stringify({config,line}))
   const [status]=await done
   if(status===3)throw Error('denied')
   assert.equal(status,0)
   return JSON.parse(output)
 }
 const add='/share add '+await execute(giver,'/share give A1')
 await execute(receiver,add)
 await assert.rejects(execute(receiver,add),/denied/)
 await assert.rejects(execute(receiver,'run',secret()),/denied/)
 assert.equal((await execute(receiver,'run')).text,'ok')
 assert.equal(await execute(giver,'/share list'),`openai ${digest(vault).slice(0,10)} 9`)
 await execute(giver,'/share revoke')
 await assert.rejects(execute(receiver,'run'),/denied/)
}finally{servers.forEach(s=>s.close())}
