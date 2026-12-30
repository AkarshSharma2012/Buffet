// Lets paired phones reach this Buffet through a small relay (cloud-worker.js) in the user's own free Cloudflare
// account. Its address never changes, so it works a second after Buffet opens. away.js is the way without an account.
import {createHash,randomBytes} from 'node:crypto'
import {spawn} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const WRANGLER='wrangler@4.177.0', BEAT=30000, PAUSE=1000, SLOWEST=60000
export const isRelay=r=>/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(r?.url)&&/^[a-f0-9]{64}$/.test(r?.key)&&/^buffet-[a-f0-9]{8}$/.test(r?.name)
const strip=text=>text.replace(/\x1b\[[0-9;]*m/g,'')
// Runs Cloudflare's own command line tool. The arguments are fixed words, so the shell Windows needs for npx is safe.
const wrangler=(args,cwd,env)=>new Promise((done,fail)=>{
 let out=''
 const all=['--yes',WRANGLER,...args], options={cwd,env,windowsHide:true,stdio:['ignore','pipe','pipe']}
 // One line of text there, because Node prints a warning over the screen when a shell gets a list.
 const child=process.platform==='win32'?spawn(['npx',...all].join(' '),{...options,shell:true}):spawn('npx',all,options)
 const timer=setTimeout(()=>child.kill(),600000)
 for(const s of [child.stdout,child.stderr])s.on('data',d=>{out=(out+d).slice(-50000)})
 child.on('error',fail);child.on('close',code=>{clearTimeout(timer);done({ok:code===0,out:strip(out)})})
})
// Puts the relay into the account the user allows in the browser. Running it again updates the same relay.
export async function setUp(home,old,{tell=()=>{},run=wrangler,worker=new URL('./cloud-worker.js',import.meta.url)}={}){
 const name=old?.name??`buffet-${randomBytes(4).toString('hex')}`, key=old?.key??randomBytes(32).toString('hex')
 const dir=path.join(home,'cloudflare'), login=path.join(dir,'login')
 fs.mkdirSync(login,{recursive:true,mode:0o700})
 fs.copyFileSync(worker,path.join(dir,'worker.js'))
 fs.writeFileSync(path.join(dir,'wrangler.json'),JSON.stringify({name,main:'worker.js',compatibility_date:'2026-12-01',workers_dev:true,preview_urls:false,send_metrics:false,
  vars:{KEY:createHash('sha256').update(key).digest('hex')},durable_objects:{bindings:[{name:'ROOM',class_name:'Room'}]},migrations:[{tag:'v1',new_sqlite_classes:['Room']}]},null,1))
 // The login is kept apart from any other use of wrangler and ended right after, because agents run on this computer too.
 const env={...process.env,XDG_CONFIG_HOME:login,WRANGLER_SEND_METRICS:'false',NO_COLOR:'1'}
 const go=(...args)=>run(args,dir,env)
 try{
  tell("Getting Cloudflare's tool")
  const known=(await go('whoami')).out.includes('You are logged in')
  if(!known){
   tell('Click Allow in the browser')
   const {ok}=await go('login','--scopes','account:read','user:read','workers_scripts:write')
   if(!ok)throw Error('nobody clicked Allow within two minutes. Type /phone cloudflare to open the page again')
  }
  try{
   tell('Setting up the relay in your account')
   const {ok,out}=await go('deploy'), url=/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/.exec(out)?.[0], relay={url,key,name}
   if(ok&&isRelay(relay))return relay
   const first=/https:\/\/dash\.cloudflare\.com\/\S+/.exec(out)?.[0]
   if(/workers\.dev subdomain/.test(out)&&first)throw Error(`first choose a name at ${first} and then type /phone cloudflare again`)
   if(/More than one account/i.test(out))throw Error('this login has several Cloudflare accounts. Set CLOUDFLARE_ACCOUNT_ID to the one to use')
   throw Error(/ERROR\W*(.{1,200})/.exec(out)?.[1]??'Cloudflare gave no address')
  }finally{if(!known)await go('logout')}
 }finally{fs.rmSync(login,{recursive:true,force:true})}
}
export function newCloud({relay,changed,open=(url,key)=>new WebSocket(url,{headers:{'x-key':key}}),beat=BEAT,pause=PAUSE}){
 let port, socket, timer, live=false, quiet=false, tries=0
 const set=on=>{if(live!==on){live=on;changed()}}
 function drop(from,wait){
  if(from!==socket||!port)return
  socket=null;set(false)
  clearTimeout(timer)
  try{from.close()}catch{}
  timer=setTimeout(join,wait??Math.min(SLOWEST,pause*2**tries++));timer.unref()
 }
 function join(){
  const {url,key}=relay()??{}
  if(!url||!port)return
  const mine=socket=open(url.replace(/^https/,'wss')+'/computer',key)
  // The connection can die without a word, for example while the computer sleeps.
  const check=()=>{timer=setTimeout(()=>{if(mine!==socket)return;if(quiet)return drop(mine,0);quiet=true;try{mine.send('ping')}catch{}check()},beat);timer.unref()}
  quiet=true;check()
  mine.addEventListener('open',()=>{if(mine!==socket)return mine.close();quiet=false;tries=0;set(true)})
  mine.addEventListener('close',e=>drop(mine,e.code===4000?SLOWEST:undefined))
  mine.addEventListener('error',()=>drop(mine))
  mine.addEventListener('message',async({data})=>{
   quiet=false
   if(mine!==socket||data==='pong')return
   let id
   try{
    const ask=JSON.parse(data);id=ask.id
    const res=await fetch(`http://127.0.0.1:${port}/buffet`,{method:'POST',headers:{connection:'close'},body:String(ask.body)})
    mine.send(JSON.stringify({id,status:res.status,text:await res.text()}))
   }catch{if(id)try{mine.send(JSON.stringify({id,status:403,text:''}))}catch{}}
  })
 }
 return {
  start(to){if(port===to)return;port=to;tries=0;join()},
  stop(){port=undefined;clearTimeout(timer);const was=socket;socket=null;live=false;try{was?.close()}catch{}},
  // The address stays right while the connection is down, so the phone keeps it.
  address:()=>port?relay()?.url??'':'',
  url:()=>live?relay()?.url??'':'',note:()=>live?'':'Connecting to your Cloudflare relay'}
}
