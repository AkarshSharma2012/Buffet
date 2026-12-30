// Lets paired phones reach this Buffet from any network, through a Cloudflare quick tunnel. It needs no account.
// Cloudflare and ntfy.sh only carry messages that phone.js has sealed, so they can neither read nor write one.
import {createHash,createHmac} from 'node:crypto'
import {execFile,spawn} from 'node:child_process'
import dns from 'node:dns'
import https from 'node:https'
import {promisify} from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {seal} from './phone.js'
// The address changes each time the tunnel starts. A phone that is out finds the new one, sealed, on ntfy.sh, which
// keeps it for 12 hours.
const BOARD='https://ntfy.sh/', REPEAT=6*3600000, CHECK=60000, SOON=15000, PATIENCE=3600000
const VERSION='2026.12.2', FROM=`https://github.com/cloudflare/cloudflared/releases/download/${VERSION}/`
// From the notes of that release. A download that differs is never run.
const FILES={
 'win32-x64':['cloudflared-windows-amd64.exe','6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'],
 'linux-x64':['cloudflared-linux-amd64','758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2'],
 'linux-arm64':['cloudflared-linux-arm64','4dcab96c353485a9b7f3919c2762f2875560553469460c821a696b6f16e2d947'],
 'darwin-x64':['cloudflared-darwin-amd64.tgz','9baf2bba0c2d8e7cf4e78e7a452cd69a045d4c02d4b46e2267d2bb8e5230bbe7'],
 'darwin-arm64':['cloudflared-darwin-arm64.tgz','fc141a98e7ea45a691b9c5b72fde614b1e5f17bf4ae3e499084a8da6d6595082']}
// Windows on ARM runs the x64 program.
FILES['win32-arm64']=FILES['win32-x64']
const sha=data=>createHash('sha256').update(data).digest('hex')
export const topic=(key,what='away')=>'buffet-'+createHmac('sha256',Buffer.from(key,'base64')).update(what).digest('hex').slice(0,40)
export async function getProgram(home,{get=fetch,files=FILES,system=`${process.platform}-${process.arch}`}={}){
 const [name,sum]=files[system]??[]
 if(!name)throw Error(`Cloudflare has no program for ${system}`)
 const dir=path.join(home,'cloudflared',VERSION), file=path.join(dir,name)
 let data
 try{data=fs.readFileSync(file)}catch{}
 if(!data||sha(data)!==sum){
  const res=await get(FROM+name,{signal:AbortSignal.timeout(300000)})
  if(!res.ok)throw Error(`the download answered ${res.status}`)
  data=Buffer.from(await res.arrayBuffer())
  if(sha(data)!==sum)throw Error('the download is not the expected file')
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  fs.writeFileSync(file+'.new',data,{mode:0o700});fs.renameSync(file+'.new',file)
 }
 if(!name.endsWith('.tgz'))return file
 await promisify(execFile)('tar',['-xzf',file,'-C',dir])
 return path.join(dir,'cloudflared')
}
// Asks Cloudflare's own name servers. Others may block these names, or remember for long that one did not exist yet.
export async function find(host){
 try{
  const names=await dns.promises.resolveNs('trycloudflare.com'), servers=(await Promise.all(names.slice(0,2).map(n=>dns.promises.resolve4(n)))).map(a=>a[0])
  const own=new dns.promises.Resolver({timeout:4000,tries:2});own.setServers(servers)
  return (await own.resolve4(host))[0]
 }catch(error){
  if(error.code==='ENOTFOUND'&&error.hostname===host)throw error
  // A network that lets nobody ask other name servers. With no network at all, Windows and macOS say of every name that it does not exist.
  try{return (await dns.promises.lookup(host,{family:4})).address}
  catch(gone){await dns.promises.lookup('api.trycloudflare.com').catch(()=>{throw Error('offline')});throw gone}
 }
}
// Whether Buffet is what answers at the end of the tunnel.
const visit=(url,ip)=>new Promise((done,fail)=>{
 const q=https.get(url+'/buffet',{agent:false,timeout:15000,lookup:(_,o,back)=>o.all?back(null,[{address:ip,family:4}]):back(null,ip,4)},res=>{res.resume();done(!!res.headers['x-buffet'])})
 q.on('timeout',()=>q.destroy(Error('timeout')));q.on('error',fail)
})
export function newAway({home,phones,changed,program=()=>getProgram(home),get=fetch,run=spawn,now=Date.now,resolve=find,call=visit,check=CHECK,soon=SOON,patience=PATIENCE,pause=5000}){
 let port, url='', note='', child, timer, repeat, tries=0, turn=0
 const wait=(ms,go)=>{clearTimeout(timer);timer=setTimeout(go,ms);timer.unref()}
 const tell=(address,text)=>{if(address===url&&text===note)return;url=address;note=text;changed()}
 const end=()=>{const was=child;child=null;try{was?.kill()}catch{}}
 async function announce(){
  clearTimeout(repeat)
  if(!url)return
  const results=await Promise.allSettled(phones().map(async p=>{
   const body=seal(Buffer.from(p.key,'base64'),`away|${p.id}`,{url,at:now()})
   const res=await get(BOARD+topic(p.key),{method:'POST',body,headers:{firebase:'no'},signal:AbortSignal.timeout(15000)})
   if(!res.ok)throw Error()
  }))
  if(!url)return
  clearTimeout(repeat)
  repeat=setTimeout(announce,results.some(r=>r.status==='rejected')?60000:REPEAT);repeat.unref()
 }
 function again(mine,why){
  if(mine!==turn)return
  end();turn++;clearTimeout(repeat)
  tell('',why)
  wait(Math.min(300000,pause*2**tries++),launch)
 }
 async function launch(){
  const mine=++turn
  let file
  tell('','Connecting to Cloudflare')
  try{file=await program()}catch(error){return again(mine,`Could not get Cloudflare's program: ${error.message}`)}
  if(mine!==turn)return
  // An own, empty configuration, so tunnels the user has set up for something else are left alone.
  const config=path.join(home,'cloudflared','config.yml'), env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(TUNNEL_|NO_AUTOUPDATE)/i.test(k)))
  let seen='', address='', joined=false
  try{
   fs.mkdirSync(path.dirname(config),{recursive:true});fs.writeFileSync(config,'no-autoupdate: true\n')
   child=run(file,['tunnel','--config',config,'--no-autoupdate','--url',`http://127.0.0.1:${port}`],{env,windowsHide:true,stdio:['ignore','ignore','pipe']})
  }catch(error){return again(mine,`Cloudflare's program did not start (${error.code??'error'})`)}
  child.on('error',error=>again(mine,`Cloudflare's program did not start (${error.code??'error'})`))
  child.on('exit',()=>again(mine,'The connection to Cloudflare ended. Trying again'))
  child.stderr.on('data',part=>{
   if(mine!==turn||joined)return
   seen=(seen+part).slice(-20000)
   address||=/https:\/\/(?!(?:api|login)\.)[a-z0-9-]+\.trycloudflare\.com(?![\w.-])/.exec(seen)?.[0]??''
   if(!address||!/Registered tunnel connection/.test(seen))return
   joined=true
   // Cloudflare can take half an hour to make a new address known, and starting over would start that again.
   tell('','Waiting for Cloudflare to set up the address. This can take half an hour')
   wait(soon,()=>look(mine,address,0,now()))
  })
  wait(60000,()=>again(mine,'Cloudflare does not answer. Trying again'))
 }
 // Phones only hear of an address once it leads here. After that Buffet calls itself now and then, because the
 // address can be gone after a long sleep while the program still runs.
 async function look(mine,address,missed,since){
  let good=false, gone=false
  try{good=await call(address,await resolve(new URL(address).hostname));gone=!good}catch(error){gone=error.code==='ENOTFOUND'}
  if(mine!==turn)return
  if(good){
   tries=missed=0
   if(!url){tell(address,'');announce()}
  }else if(!url){
   if(now()-since>patience)return again(mine,'Cloudflare did not set up the address. Trying again')
  // No answer at all mostly means that this computer is offline, and then the address will work again.
  }else if(gone&&++missed>=6)return again(mine,'The connection to Cloudflare ended. Trying again')
  wait(url?check:soon,()=>look(mine,address,missed,since))
 }
 process.on('exit',end)
 return {
  start(to){if(port===to)return;port=to;tries=0;return launch()},
  stop(){port=undefined;turn++;clearTimeout(timer);clearTimeout(repeat);end();url=note=''},
  url:()=>url,note:()=>note,announce}
}
