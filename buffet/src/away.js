// Lets paired phones reach this Buffet from any network, through a Cloudflare quick tunnel. It needs no account.
// Cloudflare and ntfy.sh only carry messages that phone.js has sealed, so they can neither read nor write one.
import {createHash,createHmac} from 'node:crypto'
import {execFile,spawn} from 'node:child_process'
import {promisify} from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {seal} from './phone.js'
// The address changes each time the tunnel starts. A phone that is out finds the new one, sealed, on ntfy.sh, which
// keeps it for 12 hours.
const BOARD='https://ntfy.sh/', REPEAT=6*3600000, CHECK=60000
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
export const topic=key=>'buffet-'+createHmac('sha256',Buffer.from(key,'base64')).update('away').digest('hex').slice(0,40)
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
export function newAway({home,phones,changed,program=()=>getProgram(home),get=fetch,run=spawn,now=Date.now,check=CHECK,pause=5000}){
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
  repeat=setTimeout(announce,results.some(r=>r.status==='rejected')?300000:REPEAT);repeat.unref()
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
   tell(address,'');announce();wait(check,()=>look(mine,0))
  })
  wait(60000,()=>again(mine,'Cloudflare does not answer. Trying again'))
 }
 // After a long sleep the address can be gone while the program still runs, so Buffet calls itself now and then.
 async function look(mine,missed){
  let part=1
  try{const res=await get(url+'/buffet',{redirect:'manual',signal:AbortSignal.timeout(15000)});part=res.headers.get('x-buffet')?0:3}catch{}
  if(mine!==turn)return
  if(!part)tries=0
  missed=part?missed+part:0
  // Two answers without Buffet, or six times no answer at all, which is mostly this computer being offline.
  if(missed>=6)return again(mine,'The connection to Cloudflare ended. Trying again')
  wait(check,()=>look(mine,missed))
 }
 process.on('exit',end)
 return {
  start(to){if(port===to)return;port=to;tries=0;return launch()},
  stop(){port=undefined;turn++;clearTimeout(timer);clearTimeout(repeat);end();url=note=''},
  url:()=>url,note:()=>note,announce}
}
