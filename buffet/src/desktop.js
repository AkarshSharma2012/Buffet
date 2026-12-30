// Runs Buffet without a terminal screen, as a helper of the PC app in ../desktop. The app shows what this sends and
// sends back what the user does, over the pipe Node opens between a program and its helper. Nothing listens on the network.
import os from 'node:os'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {busy,findPanel,usageName} from './team.js'
import {runsOn} from './models.js'
import {doing,taskNow} from './live.js'
import {overall,span} from './forecast.js'
import {diffOf,ownFolder} from './folders.js'
import {phoneView} from './phone-views.js'
import {suggest} from './commands.js'
import {get,set,show,step} from './settings.js'
import {record} from './log.js'
const LINES=600
// The app starts this file with its own program file. The commands agents run must not inherit what makes that work.
export const wanted=!!process.env.BUFFET_DESKTOP&&!!process.send
for(const k of wanted?['BUFFET_DESKTOP','ELECTRON_RUN_AS_NODE','NODE_CHANNEL_FD']:[])delete process.env[k]
// The QR code of /phone is drawn by the app, so it always fits.
export const roomy=()=>({cols:240,rows:120})
export function newDesktop(app,{submit,send,now=Date.now}){
 const {panels,board,forecast,engine}=app, queue=panels.get('Queue')
 const agentsOf=()=>[...panels.values()].filter(p=>p.provider)
 function state(){
  const all=overall(board,forecast,engine.lanes(),now()), room=panels.get('Chat')
  return {
   project:process.cwd(),name:path.basename(process.cwd()),computer:os.hostname(),
   hint:queue.status??'',failed:!!queue.failed,paused:!!board.paused,building:queue.building??'',invite:queue.invite??'',
   screen:queue.help??null,notify:!!get('notify'),repo:app.config.repo??'',slots:engine.slots(),
   progress:all.total?{done:all.done,total:all.total,running:all.running,stuck:all.stuck,pct:Math.floor(all.pct),left:all.ms>0&&!board.paused?span(all.ms):''}:null,
   plans:['claude','openai'].flatMap(id=>{const p=agentsOf().find(p=>p.provider===id);return p?[{id,name:usageName(id),left:agentsOf().find(p=>p.provider===id&&p.quota!=null)?.quota??null}]:[]}),
   agents:agentsOf().map(p=>({id:p.id,chief:!!p.chief,parent:p.parent??null,closed:!!p.closed,provider:p.provider,plan:usageName(p.provider),model:runsOn(p),job:p.job??'',
    busy:busy(p)||!!p.syncing,doing:p.syncing||p.proc||p.delegated?.size?doing(p):'',task:p.task??'',label:p.tasked?p.label??'':'',quota:p.quota??null,
    effort:p.effort??'auto',speed:p.speed??'standard',folder:ownFolder(p)?'own':'shared',waiting:p.waiting??0,failed:/^✗/.test(p.lines.at(-1)??'')})),
   tasks:board.tasks.filter((t,k,all)=>t.status!=='done'||k>=all.length-80).map(t=>({id:t.id,title:t.title,status:t.status,agent:t.agent??'',pinned:!!t.pinned,priority:t.priority,size:t.size,note:t.note??'',after:t.after,
    pct:t.status==='running'?Math.round(taskNow(app,t.id)?.pct??0):null})),
   room:{talking:!!room.talking,speaker:room.speaker??'',closed:!!room.closed}
  }
 }
 // What the app has of each chat it shows. Lines can change after they were added, so the first one that differs is where it goes on.
 let shown=new Map(), last=''
 const talks=new WeakMap(), talk=lines=>{if(!talks.has(lines))talks.set(lines,randomUUID().slice(0,8));return talks.get(lines)}
 function chat(id,had){
  const p=panels.get(id)
  if(!p||!(p.provider||p.room))return
  if(p.room){
   const doing=p.talking?p.speaker?`${p.speaker} is writing`:'talking':'', key=`${p.posts.length}|${doing}`
   if(had.key===key)return
   had.key=key
   return {id,posts:p.posts.slice(-LINES).map(({from,text,t})=>({from,text:String(text),t})),next:[],doing}
  }
  const start=Math.max(0,p.lines.length-LINES), lines=p.lines.slice(start).map(String), same=had.talk===talk(p.lines)&&had.start===start
  const next=(p.queued??[]).concat(p.chief?app.chief.queue.map(m=>m.show):[]).filter(m=>typeof m==='string'&&m)
  let from=0
  if(same)while(from<lines.length&&from<had.lines.length&&lines[from]===had.lines[from])from++
  const now=p.syncing||p.proc||p.delegated?.size?doing(p):busy(p)?'working':'', key=JSON.stringify([next,now,p.started])
  if(same&&from===lines.length&&from===had.lines.length&&had.key===key)return
  Object.assign(had,{talk:talk(p.lines),start,lines,key})
  return {id,talk:had.talk,start,from,lines:lines.slice(from),next,doing:now,since:now?p.started??0:0}
 }
 function tick(){
  const s=state(), text=JSON.stringify(s)
  if(text!==last){last=text;send({type:'state',state:s})}
  for(const [id,had] of shown){const c=chat(id,had);if(c)send({type:'chat',chat:c})}
 }
 const OPS={
  async say({agent,text}){
   text=String(text??'').replace(/\0/g,'').trim().replace(/^\/\S+/,c=>c.toLowerCase())
   if(!text)return {}
   queue.failed=false
   const before=queue.status
   // Commands that take long go on by themselves, and their result shows up as the next hint.
   const next=await Promise.race([submit(text,{focus:agent}),new Promise(done=>setTimeout(done,1200).unref())])
   tick()
   return {hint:queue.status===before&&!queue.failed?'':queue.status??'',failed:!!queue.failed,...typeof next==='string'&&{next}}
  },
  suggest:({agent,text})=>suggest(String(text??'').slice(0,200),panels,panels.get(agent)?.provider?agent:'Chief').slice(0,80).map(({name,args,run,desc})=>({name,args,run:!!run,desc})),
  view:({name,range,only})=>phoneView(app,String(name),{range,only},now()),
  watch({ids}){
   // One that was shown already is sent whole again, because the window may have been reloaded.
   shown=new Map(ids.map(id=>[id,{}]));tick()
  },
  hello(){last='';for(const id of shown.keys())shown.set(id,{});tick()},
  set({key,by,value}){
   const wrong=value==null?step(key,by<0?-1:1):set(key,value)
   if(wrong)return {hint:wrong,failed:true}
   app.changed();record('You','info',`set ${key} to ${show(key)}`)
   return {}
  },
  find:({name})=>findPanel(panels,name)??null,
  diff:async({id})=>panels.get(id)?.provider?diffOf(id,2_000_000):''
 }
 async function receive({n,op,...rest}){
  try{
   if(!Object.hasOwn(OPS,op))throw Error('unknown request')
   send({type:'answer',n,value:await OPS[op](rest)})
  }catch(error){send({type:'answer',n,error:String(error?.message??error).split('\n')[0]})}
 }
 return {state,tick,receive}
}
export function startDesktop(app,{submit,touch=()=>{}}){
 const send=message=>{if(process.connected)process.send(message,()=>{})}
 const desk=newDesktop(app,{submit,send})
 app.tell=text=>send({type:'notify',text})
 // What only the user does counts as being at the computer, so phones stay quiet then.
 process.on('message',m=>{if(m?.op==='quit')process.exit();if(['say','suggest','watch','set'].includes(m?.op))touch();desk.receive(m)})
 // The window is gone, also after a crash. The exit handler in main.js stops the agents and saves.
 process.on('disconnect',()=>process.exit())
 setInterval(desk.tick,120)
 return desk
}
