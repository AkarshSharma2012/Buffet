// Keeps every conversation, so Buffet picks it up again after a restart and /resume can open older ones.
// ponytail: two windows in one folder share the list of open chats, and the last one to save wins, as with the board.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {parsePlan} from './board.js'
import {parseCommands} from './chief.js'
import {own} from './chat.js'
const KEEP=400, OLD=60, SETUP='[Buffet setup, not written by the user]'
const read=file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return undefined}}
const write=(file,data)=>{fs.writeFileSync(file+'.new',data,{mode:0o600});fs.renameSync(file+'.new',file)}
const valid=c=>typeof c?.session==='string'&&/^[\w-]+$/.test(c.session)&&typeof c.agent==='string'&&typeof c.provider==='string'&&Array.isArray(c.lines)&&c.lines.every(l=>typeof l==='string')
const firstAsk=lines=>lines.find(l=>l.startsWith('❯ '))?.slice(2).replace(/\s+/g,' ').slice(0,120)
// "session_snake_1798323740258_9d1c" becomes snake-0258, which is short enough to type.
export const nameOf=session=>{const [,animal,at]=/^session_([a-z]+)_(\d+)/i.exec(session)??[];return animal?`${animal}-${at.slice(-4)}`:session.slice(0,20)}
const texts=m=>typeof m.content==='string'?m.content:(Array.isArray(m.content)?m.content:[]).filter(b=>b?.type==='text').map(b=>b.text).join('\n')
// What the user typed, without the status and setup Buffet puts in front of it.
function typed(text){
 text=text.replace(/^[\s\S]*\[End of (?:status|setup)\]\s*/,'')
 if(text.startsWith('[Since your last turn'))text=text.includes('[End of answer]')?text.slice(text.lastIndexOf('[End of answer]')+15):text.split('\n\n').at(-1)
 text=text.trim()
 return /^(\[|<system-reminder>)/.test(text)?'':text
}
// A chat from before Buffet kept them itself, read from the session jcode saved.
export function fromSession(s){
 const messages=Array.isArray(s?.messages)?s.messages:[], agent=/^You are (?:the )?(Chief|[A-Z]\d+)\b/m.exec(messages.map(texts).find(t=>t.includes(SETUP))?.split(SETUP)[1]??'')?.[1]
 if(!agent||s.is_debug)return
 const lines=[]
 for(const m of messages){
  if(m.role==='user'){const t=typed(texts(m));if(t)lines.push(`❯ ${t}`)}
  else for(const b of typeof m.content==='string'?[{type:'text',text:m.content}]:m.content??[]){
   if(b.type==='tool_use')lines.push(`⚙ ${b.name}`)
   else if(b.type==='text'){const t=parseCommands(parsePlan(b.text).rest).rest;if(t)lines.push(own(t))}
  }
 }
 const title=firstAsk(lines)
 return title&&{session:s.id,agent,provider:/^claude/.test(s.model??'')?'claude':'openai',project:s.working_dir,at:s.working_dir,title,updated:Date.parse(s.updated_at)||0,lines:lines.slice(-KEEP)}
}
export function openChats(home,project,sessions=path.join(process.env.JCODE_HOME||path.join(os.homedir(),'.jcode'),'sessions')){
 const dir=path.join(home,'chats'), last=path.join(dir,`open-${createHash('sha256').update(project).digest('hex').slice(0,10)}.json`)
 const file=session=>path.join(dir,session+'.json'), wrote=new Map(), titles=new Map()
 let known
 fs.mkdirSync(dir,{recursive:true,mode:0o700})
 const load=session=>{if(!/^[\w-]+$/.test(session))return;const c=read(file(session));if(valid(c)){titles.set(session,c.title);return c}}
 function save(panels){
  const open={}
  for(const p of panels.values()){
   if(!p.provider||!p.session||!p.lines.length)continue
   open[p.id]=p.session
   const lines=p.lines.slice(-KEEP)
   if(!titles.get(p.session))titles.set(p.session,firstAsk(lines))
   const chat={session:p.session,agent:p.id,provider:p.provider,project,at:p.at,briefed:p.briefed,actual:p.actual,title:titles.get(p.session),lines}, text=JSON.stringify(chat)
   if(wrote.get(p.session)===text)continue
   try{write(file(p.session),JSON.stringify({...chat,updated:Date.now()}));wrote.set(p.session,text);known=null}catch{}
  }
  const text=JSON.stringify(open)
  if(wrote.get(last)!==text)try{write(last,text);wrote.set(last,text)}catch{}
 }
 const put=(p,c)=>{p.session=c.session;p.lines=[...c.lines];p.at=c.at;p.briefed=c.briefed;delete p.seen;delete p.carry;p.actual=typeof c.actual==='string'?c.actual:undefined}
 // Bring back what was open in this folder last time. Returns how many chats.
 function restore(panels){
  let n=0
  for(const [id,session] of Object.entries(read(last)??{})){
   const p=panels.get(id), c=typeof session==='string'&&p?.provider&&load(session)
   if(c&&c.provider===p.provider){put(p,c);n++}
  }
  return n
 }
 // The sessions jcode saved can number in the thousands, so they are read a file at a time while the user does other things.
 const older=[], begins=`"title":"${SETUP}`
 let names, next=0
 const more=()=>{
  if(!names){
   names=[]
   try{names=fs.readdirSync(sessions).filter(f=>/^session_\w+\.json$/.test(f)).map(f=>({f:path.join(sessions,f),at:+(/_(\d{13})_/.exec(f)?.[1]??0)})).sort((a,b)=>b.at-a.at).map(n=>n.f)}catch{}
  }
  return next<names.length&&older.length<OLD
 }
 const keep=text=>{try{const c=fromSession(JSON.parse(text));if(valid(c)){older.push(c);known=null}}catch{}}
 async function warm(){
  while(more()){
   const at=next;let text
   try{
    const fd=await fs.promises.open(names[at])
    try{const {buffer,bytesRead}=await fd.read(Buffer.alloc(700),0,700,0);if(buffer.toString('utf8',0,bytesRead).includes(begins))text=await fs.promises.readFile(names[at],'utf8')}finally{await fd.close()}
   }catch{}
   if(next!==at)return // finish() went past this one
   next++;if(text)keep(text)
  }
 }
 // Read the rest now, for an answer that needs all of them.
 function finish(){
  const head=Buffer.alloc(700)
  while(more()){
   const f=names[next++]
   try{
    const fd=fs.openSync(f,'r');let n
    try{n=fs.readSync(fd,head,0,700,0)}finally{fs.closeSync(fd)}
    if(head.toString('utf8',0,n).includes(begins))keep(fs.readFileSync(f,'utf8'))
   }catch{}
  }
 }
 function list(){
  if(!known){
   let mine=[]
   try{mine=fs.readdirSync(dir).filter(f=>f.endsWith('.json')&&!f.startsWith('open-')).map(f=>load(f.slice(0,-5))).filter(c=>c?.title)}catch{}
   const have=new Set(mine.map(c=>c.session))
   known=[...mine,...older.filter(c=>!have.has(c.session))].sort((a,b)=>b.updated-a.updated)
  }
  return known
 }
 // The Chief opens the Chief's chats, and the other agents each other's.
 const fits=(p,c)=>(c.agent==='Chief')===!!p.chief
 const forAgent=p=>list().filter(c=>fits(p,c)&&c.session!==p.session)
 const any=(p,held=new Set())=>{const left=()=>forAgent(p).some(c=>!held.has(c.session));return left()||(finish(),left())}
 // Returns the chat, or a text that says why not.
 function resume(p,name){
  const find=()=>forAgent(p).find(c=>[nameOf(c.session),c.session].includes(name.toLowerCase()))
  let c=find()
  if(!c){finish();c=find()}
  if(!c)return `No older chat called ${name}. Type /resume and a space to see them`
  if(c.provider!==p.provider)return `That chat ran on ${c.provider==='claude'?'Claude':c.provider==='openai'?'Codex':c.provider}. Move ${p.id} there first with /model, then try again`
  const actual=p.actual
  put(p,c)
  const same=c.project===project
  // The Chief only steers, so its conversation can go on in another folder. The others work in theirs, so they start fresh with the end of the chat to read.
  if(p.chief)p.at=project
  else if(!same||c.agent!==p.id){
   delete p.session;delete p.briefed;delete p.at;p.actual=actual
   p.carry=`[The end of an earlier conversation the user picked up again, for reference only:]\n${c.lines.filter(l=>!/^[⚙✗■→←] ?.*$/u.test(l)).join('\n').slice(-8000)}\n[End of the earlier conversation]\n\n`
  }
  return {...c,same}
 }
 return {save,restore,resume,forAgent,any,warm}
}
