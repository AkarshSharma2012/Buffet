// Dev preview: renders the dashboard into plain text so layout can be checked without a terminal.
import {EventEmitter} from 'node:events'
import {startUI} from '../src/ui.js'
const [w,h]=[+process.argv[2]||96,+process.argv[3]||26]
const screen=Array.from({length:h},()=>Array(w).fill(' '))
let cx=0,cy=0
const write=s=>{
 for(const m of s.matchAll(/\x1b\[(\d+);(\d+)H|\x1b\[[0-9;?]*[A-Za-z]|([^\x1b])/gu)){
  if(m[1]){cy=+m[1]-1;cx=+m[2]-1}else if(m[3]&&cy<h&&cx<w)screen[cy][cx++]=m[3]
 }
}
const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}})
const panels=new Map([
 ['A1',{id:'A1',job:'Planner',provider:'openai',account:'default',total:30,left:24,quota:72,lines:['Planning goal','Claimed #52','theme.json validation passed','PR #53 on buffet/52']}],
 ['B1',{id:'B1',provider:'claude',account:'default',total:30,left:29,lines:['Ready']}],
 ['Queue',{id:'Queue',lines:[],waiting:new Map([[53,Date.now()-42000]]),status:'Planning: add a dark theme'}]])
panels.set('Chat',{id:'Chat',room:true,lines:[],posts:[]})
const close=startUI({config:{},home:'.',panels,submit:()=>{}},{stdin:input,stdout:{columns:w,rows:h,write}})
input.emit('data','add a dark theme')
close()
console.log(screen.map(r=>r.join('')).join('\n'))
