// One time-ordered record of what every agent does. The Live panel shows it and a daily file keeps it.
import fs from 'node:fs'
import path from 'node:path'
import {color,tint,size,fit} from './render.js'
import {count} from './stats.js'
import {get} from './settings.js'
export const events=[]
let folder
export const icons={user:'❯',task:'→',report:'←',tool:'⚙',fail:'✗',done:'√',chat:'↔',stop:'■',info:'·',reply:'“'}
const tones={fail:'bad',stop:'warn',done:'good',chat:'brand',task:'bright'}
export function openLog(home){
 folder=path.join(home,'logs')
 fs.mkdirSync(folder,{recursive:true,mode:0o700})
 return folder
}
// How the graphs count each kind of event.
const counts={user:'msgs',task:'msgs',report:'msgs',chat:'msgs',reply:'msgs',tool:'tools',fail:'fails'}
const clock=t=>new Date(t).toTimeString().slice(0,8)
const day=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function record(id,kind,text,t=Date.now()){
 const event={t,id:id??'Buffet',kind,text:String(text).replace(/[\x00-\x1f\x7f-\x9f\s]+/g,' ').trim().slice(0,400)}
 events.push(event)
 // Your message belongs to the agent it went to, so the graphs of one agent add up to the whole.
 if(counts[kind])count(kind==='user'&&/^to (\S+):/.exec(event.text)?.[1]||event.id,{[counts[kind]]:1},t)
 while(events.length>get('logLines'))events.shift()
 if(!folder)return
 // A full disk or locked file must not stop the agents.
 try{fs.appendFileSync(path.join(folder,`${day(t)}.log`),`${clock(t)} ${event.id} ${kind} ${event.text}\n`,{mode:0o600})}catch{}
}
export function note(panel,text){panel.lines.push(text);record(panel.id,'info',text)}
export function logRows(panels,width,list=events){
 const idWidth=Math.min(7,Math.max(3,...list.map(e=>e.id.length)))
 return list.slice(-get('logLines')).map(e=>{
  const tone=color[tones[e.kind]]
  const time=width>=44?clock(e.t)+' ':'', id=fit(e.id,idWidth).padEnd(idWidth)+' '
  return [[time,color.dim],[id,tint(panels.get(e.id))],[icons[e.kind]+' ',tone??color.dim],
   [fit(e.text,Math.max(1,width-size(time)-size(id)-2)),tone??'']]
 })
}
