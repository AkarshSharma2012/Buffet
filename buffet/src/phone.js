// Lets a paired phone see and steer this Buffet over the local network. Off until the user types /phone.
// Every message is sealed with a key only that phone has, so plain HTTP is enough and a stranger on the
// same Wi-Fi can neither read nor send anything.
import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes,randomInt} from 'node:crypto'
import {createServer} from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {busy,usageName} from './team.js'
import {runsOn} from './models.js'
import {overall,span} from './forecast.js'
import {taskNow} from './live.js'
import {record} from './log.js'
import {color} from './render.js'
export const PORT=8770
const MOST=200000, LINES=150, LONG=6000, VALID=600000
// No I, L, O or U, because they look like others. 16 of these are 80 bits, too many to guess.
const LETTERS='ABCDEFGHJKMNPQRSTVWXYZ0123456789'
// These draw something on the computer's screen, hand out secrets or decide which phones may connect.
const HERE=/^\/(phone|share|key|addkey|quit|exit|tasks|map|usage|graphs|log|prs|chat|format|split|stack|pop|save|layout|switch|help)(\s|$)|^\/(set|settings)$|^\/settings (?!reset$)/i
export function seal(key,aad,value){
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key,iv).setAAD(Buffer.from(aad))
 return Buffer.concat([iv,c.update(JSON.stringify(value)),c.final(),c.getAuthTag()]).toString('base64')
}
export function unseal(key,aad,box){
 const data=Buffer.from(box,'base64'), d=createDecipheriv('aes-256-gcm',key,data.subarray(0,12),{authTagLength:16}).setAAD(Buffer.from(aad))
 d.setAuthTag(data.subarray(-16))
 return JSON.parse(Buffer.concat([d.update(data.subarray(12,-16)),d.final()]))
}
export const codeKey=code=>Buffer.from(hkdfSync('sha256',code.toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1'),'buffet-phone-1','pair',32))
const newCode=()=>Array.from({length:16},()=>LETTERS[randomInt(LETTERS.length)]).join('').replace(/.{4}(?=.)/g,'$&-')
// The addresses a phone can reach, the home network first. Networks inside the computer are left out.
export function addresses(all=os.networkInterfaces()){
 const rank=a=>a.startsWith('192.168.')?0:a.startsWith('10.')?1:a.startsWith('100.')?3:2
 return Object.entries(all).filter(([name])=>!/vethernet|wsl|docker|virtualbox|vmware|vmnet|^br-/i.test(name))
  .flatMap(([,list])=>list).filter(a=>a.family==='IPv4'&&!a.internal&&!a.address.startsWith('169.254.')).map(a=>a.address).sort((a,b)=>rank(a)-rank(b))
}
export function newPhones(app,{home,submit,port=PORT,host='0.0.0.0',now=Date.now}){
 const {panels,board,forecast,engine}=app, queue=panels.get('Queue'), file=path.join(home,'phones.json')
 // Another Buffet window may add or remove a phone, so the file is read each time.
 const load=()=>{try{const s=JSON.parse(fs.readFileSync(file,'utf8'));return {on:s.on===true,phones:(Array.isArray(s.phones)?s.phones:[]).filter(p=>typeof p?.id==='string'&&typeof p.name==='string'&&/^[\w+/]{43}=$/.test(p.key))}}catch{return {on:false,phones:[]}}}
 const store=s=>{fs.writeFileSync(file+'.new',JSON.stringify(s),{mode:0o600});fs.renameSync(file+'.new',file)}
 // `session` and a number that only goes up make a recorded message worthless when it is sent again.
 const session=randomBytes(16).toString('base64'), last=new Map()
 let server, pairing
 const cut=text=>text.length>LONG?`${text.slice(0,LONG)}\n(cut short)`:text
 function state({agent,have}){
  const agents=[...panels.values()].filter(p=>p.provider&&!p.closed), on=agents.find(p=>p.id===agent)??agents[0], all=overall(board,forecast,engine.lanes())
  const out={
   project:path.basename(process.cwd()),hint:queue.status??'',paused:!!board.paused,
   progress:all.total?{done:all.done,total:all.total,pct:Math.round(all.pct),left:all.ms>0&&!board.paused?span(all.ms):''}:null,
   agents:agents.map(p=>({id:p.id,chief:!!p.chief,parent:p.parent??null,provider:p.provider,plan:usageName(p.provider),model:runsOn(p),job:p.job??'',busy:busy(p)||!!p.syncing,task:p.task??'',quota:p.quota??null})),
   tasks:board.tasks.slice(-60).map(t=>({id:t.id,title:t.title,status:t.status,agent:t.agent??'',priority:t.priority,note:t.note??'',pct:t.status==='running'?Math.round(taskNow(app,t.id)?.pct??0):null})),
   chat:on?{id:on.id,lines:on.lines.slice(-LINES).map(l=>cut(String(l))),next:(on.queued??[]).concat(on.chief?app.chief.queue.map(m=>m.show):[]).filter(m=>typeof m==='string'&&m).map(cut),
    doing:on.syncing||(on.thinking&&on.proc?'thinking':busy(on)?'working':'')}:null}
  const mark=createHash('sha256').update(JSON.stringify(out)).digest('base64')
  return mark===have?{same:true}:{...out,mark}
 }
 async function say({agent,text},phone){
  text=typeof text==='string'?text.replace(/\0/g,'').trim():''
  if(!text||text.length>20000)return {hint:'That message is empty or too long',failed:true}
  text=text.replace(/^\/\S+/,c=>c.toLowerCase())
  if(HERE.test(text))return {hint:`${text.split(' ')[0]} only works on the computer`,failed:true}
  const p=panels.get(agent)
  if(!p?.provider||p.closed)return {hint:`${agent} is not open any more`,failed:true}
  record('You','info',`from ${phone.name}`)
  queue.failed=false
  // Commands that take long go on by themselves, and their result shows up as the next hint.
  await Promise.race([submit(text,{focus:p.id}),new Promise(done=>setTimeout(done,1500).unref())])
  return {hint:queue.status??'',failed:!!queue.failed}
 }
 function pair(box){
  const mine=pairing
  if(!mine||now()>mine.until)throw Error('no pairing')
  const {name}=unseal(mine.key,'pair',box)
  // One code lets in one phone.
  pairing=null
  const saved=load(), taken=new Set(saved.phones.map(p=>p.name.toLowerCase())), base=String(name??'').replace(/[^\w .-]/g,'').trim().slice(0,30)||'Phone'
  let label=base
  for(let n=2;taken.has(label.toLowerCase());n++)label=`${base} ${n}`
  const phone={id:randomBytes(8).toString('hex'),name:label,key:randomBytes(32).toString('base64'),added:now()}
  store({on:true,phones:[...saved.phones,phone]})
  record('You','info',`paired ${label}`)
  queue.help=screen()
  app.hint(`${label} is paired. /phone remove ${label} ends that`)
  return seal(mine.key,`paired|${box.slice(0,16)}`,{id:phone.id,key:phone.key,name:label,computer:os.hostname()})
 }
 async function handle(body){
  const {id,box,pair:asks}=JSON.parse(body)
  if(typeof box!=='string')throw Error()
  if(asks)return {box:pair(box)}
  const saved=load(), phone=saved.on&&saved.phones.find(p=>p.id===id)
  if(!phone)throw Error('unknown phone')
  const key=Buffer.from(phone.key,'base64'), ask=unseal(key,`ask|${id}`,box)
  // The answer names the question it belongs to, so an old answer cannot be passed off as a new one.
  const answer=value=>({box:seal(key,`answer|${id}|${box.slice(0,16)}`,value)})
  const seen=last.get(id)??0
  if(ask.session!==session||!Number.isSafeInteger(ask.n)||ask.n<=seen)return answer({again:true,session,n:seen})
  last.set(id,ask.n)
  if(ask.op==='state')return answer(state(ask))
  if(ask.op==='say')return answer(await say(ask,phone))
  if(ask.op==='leave'){const s=load();store({...s,phones:s.phones.filter(p=>p.id!==id)});record('You','info',`${phone.name} unpaired itself`);return answer({ok:true})}
  throw Error()
 }
 async function start(){
  if(server)return
  const mine=createServer(async(req,res)=>{
   try{
    if(req.method!=='POST'||req.url!=='/buffet')throw Error()
    const parts=[];let n=0
    for await(const chunk of req){n+=chunk.length;if(n>MOST)throw Error();parts.push(chunk)}
    const out=JSON.stringify(await handle(Buffer.concat(parts).toString('utf8')))
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(out)
   }catch{res.writeHead(403,{connection:'close'}).end()}
  })
  mine.requestTimeout=10000;mine.headersTimeout=5000;mine.maxConnections=30
  await new Promise((done,fail)=>mine.once('error',fail).listen(port,host,done))
  mine.on('error',()=>{})
  mine.unref()
  server=mine
 }
 async function stop(){const was=server;server=pairing=null;if(was){was.closeAllConnections();await new Promise(done=>was.close(done))}}
 // What the full screen shows for /phone.
 function screen(){
  const {phones}=load(), list=addresses(), dim=color.dim, rows=[]
  if(pairing&&now()<pairing.until)rows.push([['Pair a phone',color.bright]],[],
   [['Get the app: ',''],['akarshsharma2012.github.io/Buffet',color.brand]],
   [['1. Put the phone on the same Wi-Fi as this computer and open Buffet Remote','']],
   [['2. Address  ',''],[list.length?list.map(a=>port===PORT?a:`${a}:${port}`).join('  or  '):'This computer is not on a network',color.brand]],
   [['3. Code     ',''],[pairing.code,color.brand]],[],
   [['The code works once, for 10 minutes. Anyone who has it can control Buffet.',dim]],
   [['If Windows asks, let Node.js use private networks.',dim]],[])
  rows.push([[phones.length?'Paired phones':'No phone is paired',color.bright]],...phones.map(p=>[[`  ${p.name}`,color.good],[`  since ${new Date(p.added).toLocaleDateString('en-US',{month:'short',day:'numeric'})}`,dim]]),[],
   [['/phone add',color.brand],['  pair another phone',dim]],[['/phone remove NAME',color.brand],['  end the access of one phone',dim]],[['/phone off',color.brand],['  let no phone connect',dim]])
  return rows
 }
 async function command(text){
  queue.help=screen()
  try{return await run(text)}catch(error){return app.fail(`That did not work (${error.code??error.message})`)}
 }
 async function run(text){
  const [,word,name]=/^(\S*)\s*(.*)$/.exec(text), what=word.toLowerCase(), saved=load()
  if(what==='off'){await stop();store({...saved,on:false});queue.help=screen();return app.hint('Phones can no longer connect. /phone turns it on again')}
  if(what==='remove'){
   const phone=saved.phones.find(p=>p.name.toLowerCase()===name.toLowerCase())
   if(!phone)return app.fail(`Paired phones: ${saved.phones.map(p=>p.name).join(', ')||'none'}`)
   store({...saved,phones:saved.phones.filter(p=>p!==phone)});queue.help=screen()
   record('You','info',`removed ${phone.name}`)
   return app.hint(`${phone.name} can no longer connect`)
  }
  if(what&&what!=='add')return app.fail('Use /phone, /phone add, /phone remove NAME or /phone off')
  try{await start()}catch(error){return app.fail(error.code==='EADDRINUSE'?'Another Buffet window is already connected to phones. Use /phone there':`Could not open the connection for phones (${error.code??'error'})`)}
  store({...saved,on:true})
  if(what==='add'||!saved.phones.length){const code=newCode();pairing={code,key:codeKey(code),until:now()+VALID}}
  queue.help=screen()
  return app.hint(pairing?'Type the address and the code into Buffet Remote on your phone':'Paired phones can connect')
 }
 // After a restart the phones that were paired can connect again.
 const resume=()=>{const s=load();return s.on&&s.phones.length?start().catch(()=>{}):undefined}
 return {command,resume,stop,start,port:()=>server?.address().port}
}
