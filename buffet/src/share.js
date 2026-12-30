import {secret,digest,seal,open,serve} from './relay.js'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
async function post(url,obj,signal){
 const u=new URL(url)
 if(u.protocol!=='https:'&&u.hostname!=='127.0.0.1')throw Error()
 const res=await fetch(u,{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify(obj),signal})
 if(!res.ok)throw Error('denied')
 return res.json()
}
export function broker(owner,infer){
 const grants=new Map()
 return async ({auth,op,provider,prompt,device})=>{
 if(!owner||!auth)throw Error()
 if(owner===auth){
 if(op==='give'&&['openai','claude'].includes(provider)){
 const token=secret();grants.set(digest(token),{provider,left:10,device:'pending',until:Date.now()+600000});return {provider,token}
 }
 if(op==='revoke'){grants.clear();return 'Revoked all'}
 if(op==='list')return [...grants.values()].map(g=>`${g.provider} ${g.device} ${g.left}`).join(', ')||'None'
 }
 const grant=grants.get(digest(auth))
 if(!grant)throw Error()
 if(op==='activate'&&grant.device==='pending'&&Date.now()<grant.until&&/^[a-f0-9]{10}$/.test(device)){grant.device=device;return true}
 if(op!=='run'||grant.device==='pending'||grant.left<=0||typeof prompt!=='string'||prompt.length>10500)throw Error()
 grant.left--
 return infer(grant.provider,prompt)
 }
}
export function sharing(home,config,env=process.env){
 const file=path.join(home,'grant.enc')
 const api=obj=>post(config.broker,{auth:env.BUFFET_ADMIN,...obj})
 const load=()=>open(env.BUFFET_VAULT,fs.readFileSync(file,'utf8'))
 return {
 async command(line){
 const [,op,arg]=line.split(' ')
 if(op==='give'){
 const provider=config.accounts.find(a=>a.id===arg)?.provider
 const code=secret(),grant=await api({op,provider})
 await post(config.relay,{op:'put',id:digest(code),data:seal(code,grant)})
 return code
 }
 if(op==='add'){
 // The relay gives a code out once, so a missing vault key has to show before that.
 seal(env.BUFFET_VAULT,null)
 const grant=open(arg,await post(config.relay,{op:'take',id:digest(arg)}))
 const data=seal(env.BUFFET_VAULT,grant)
 await post(config.broker,{auth:grant.token,op:'activate',device:digest(env.BUFFET_VAULT).slice(0,10)})
 fs.writeFileSync(file,data,{mode:0o600});return 'Connected '+grant.provider
 }
 if(['list','revoke'].includes(op))return api({op})
 throw Error()
 },
 run(provider,prompt,signal){
 const grant=load()
 if(grant.provider!==provider)throw Error()
 return post(config.broker,{op:'run',auth:grant.token,prompt},signal)
 }}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const env=process.env
 if(!/^[\w-]{43}$/.test(env.BUFFET_ADMIN||''))throw Error('set admin')
 serve(broker(env.BUFFET_ADMIN,async(provider,prompt)=>{
 const resp=await fetch(env.TEAM_URL,{method:'POST',redirect:'error',headers:{authorization:`Bearer ${env.TEAM_KEY}`,'content-type':'application/json'},body:JSON.stringify({model:env['MODEL_'+provider],messages:[{role:'user',content:prompt}],max_tokens:2000})})
 if(!resp.ok)throw Error()
 return {stdout:(await resp.json()).choices[0].message.content}
 })).listen(8766,'127.0.0.1')
}
