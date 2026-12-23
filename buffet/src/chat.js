// Direct conversation with one agent, like a normal jcode prompt.
// Each panel keeps its own jcode session so follow-ups have context.
import {spawn} from 'node:child_process'
import {modelArgs} from './builder.js'
export function parseEvent(panel,raw){
 let event
 try{event=JSON.parse(raw)}catch{return}
 const reply=()=>{
  if(panel.reply==null){panel.lines.push('');panel.reply=panel.lines.length-1}
  return panel.reply
 }
 if(['start','session'].includes(event.type)&&typeof event.session_id==='string')panel.session=event.session_id
 else if(event.type==='text_delta'&&typeof event.text==='string')panel.lines[reply()]+=event.text
 else if(event.type==='text_replace'&&typeof event.text==='string')panel.lines[reply()]=event.text
 else if(event.type==='tool_start'&&typeof event.name==='string'){panel.lines.push(`\u2699 ${event.name}`);panel.reply=null}
 else if(event.type==='tool_done'&&event.error){panel.lines.push(`\u2717 ${event.name} failed`);panel.reply=null}
 else if(event.type==='error'&&typeof event.message==='string'){panel.lines.push(`\u2717 ${event.message.split('\n')[0].slice(0,200)}`);panel.reply=null}
}
export function chat(panel,text,{cwd=process.cwd(),bin='jcode',spawnFn=spawn}={}){
 if(panel.proc)throw Error('busy')
 panel.lines.push(`\u276f ${text}`)
 panel.reply=null
 panel.thinking=true
 const args=['--provider',panel.provider,...modelArgs(panel.provider),'--quiet','run','--ndjson','-C',cwd]
 if(panel.session)args.push('--resume',panel.session)
 args.push('--',text)
 const proc=spawnFn(bin,args,{cwd,windowsHide:true})
 panel.proc=proc
 let buffer=''
 proc.stdout.setEncoding?.('utf8')
 proc.stdout.on('data',chunk=>{
  buffer+=chunk
  let nl
  while((nl=buffer.indexOf('\n'))>=0){
   const raw=buffer.slice(0,nl).trim();buffer=buffer.slice(nl+1)
   if(raw){panel.thinking=false;parseEvent(panel,raw)}
  }
 })
 proc.stderr?.on('data',()=>{})
 return new Promise(resolve=>{
  const finish=code=>{
   if(panel.proc!==proc)return
   if(buffer.trim())parseEvent(panel,buffer.trim())
   panel.proc=null;panel.reply=null;panel.thinking=false
   if(code)panel.lines.push(`\u2717 jcode exited with code ${code}. Check that you are logged in for ${panel.provider}`)
   resolve(code)
  }
  proc.on('close',finish)
  proc.on('error',()=>{panel.lines.push('\u2717 Could not start jcode. Is it installed and on PATH?');finish(0)})
 })
}
export function stopChat(panel){
 if(!panel.proc)return false
 panel.proc.kill()
 panel.proc=null;panel.reply=null;panel.thinking=false
 panel.lines.push('\u25a0 stopped')
 return true
}
