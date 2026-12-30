// Direct conversation with one agent, like a normal jcode prompt.
// Each panel keeps its own jcode session so follow-ups have context.
import {spawn,spawnSync} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {modelArgs,effortArgs,speedEnv} from './models.js'
import {record} from './log.js'
import {count} from './stats.js'
import {KEY_PROVIDERS} from './keys.js'
import {pausedFor} from './pace.js'
import {get} from './settings.js'
// The most telling part of a tool call, such as the command or the file.
function detail(raw){
 try{
  const input=JSON.parse(raw), pick=['command','file_path','path','query','pattern','url','task'].map(k=>input[k]).find(v=>typeof v==='string')
  return (pick??Object.values(input).find(v=>typeof v==='string')??'').replace(/\s+/g,' ').slice(0,160)
 }catch{return ''}
}
// What an agent used today, for limits and the Usage tab.
function usedToday(panel){
 const d=new Date(), day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
 if(panel.today?.day!==day)panel.today={day,tasks:0,tokensIn:0,tokensOut:0,ms:0}
 return panel.today
}
const none={in:0,cached:0,out:0}, whole=n=>Number.isFinite(n)&&n>0?n:0
export const amounts=u=>({in:whole(u?.prompt_tokens??u?.input_tokens??u?.input),cached:whole(u?.cache_read_input_tokens??u?.cache_read_input),out:whole(u?.completion_tokens??u?.output_tokens??u?.output)})
// Add tokens to today's total and the graphs.
export function spend(panel,more){
 const t=usedToday(panel)
 t.tokensIn+=more.in;t.tokensOut+=more.out
 count(panel.id,more)
}
// A report about a request or turn that is partly counted already only adds what is new. It never lowers
// anything, because a number that is missing in it is not a zero. Returns the new count.
function settle(panel,report,was=none){
 const now=Object.fromEntries(Object.entries(was).map(([k,n])=>[k,Math.max(n,report[k])]))
 const more=Object.fromEntries(Object.entries(now).map(([k,n])=>[k,n-was[k]])), spent=panel.spent??none
 panel.spent=Object.fromEntries(Object.entries(spent).map(([k,n])=>[k,n+more[k]]))
 spend(panel,panel.timed?{...more,timed:more.out}:more)
 return now
}
// One turn is many model requests. Counting each as it ends also covers a turn that is stopped halfway.
function measure(panel,event){
 const now=Date.now()
 if(event.type==='connection_phase'&&event.phase==='sending request'){panel.call=null;panel.asked=now;panel.writing=null;panel.timed=false}
 else if(event.phase==='streaming'||['text_delta','tool_start','tool_input'].includes(event.type)){
  if(panel.writing)return
  panel.writing=now;panel.timed=true
  if(panel.asked)count(panel.id,{wait:now-panel.asked,waits:1})
  panel.asked=null
 }
 else if(event.type==='message_end'&&panel.writing){count(panel.id,{ms:now-panel.writing});panel.writing=null}
 else if(event.type==='tokens')panel.call=settle(panel,amounts(event),panel.call??none)
 // `run_usage` covers the whole turn and `usage` only its last request.
 else if(event.type==='done'){panel.timed=false;settle(panel,amounts(event.run_usage??event.usage),panel.spent??none)}
}
// Buffet's own lines begin with these signs. An answer that does gets a space in front, or it would count as one of them.
export const own=text=>/^[❯⚙✗■→←]/u.test(text)?` ${text}`:text
export function parseEvent(panel,raw){
 let event
 try{event=JSON.parse(raw)}catch{return}
 if(!event)return
 measure(panel,event)
 const reply=()=>{
  if(panel.reply==null){panel.lines.push('');panel.reply=panel.lines.length-1}
  return panel.reply
 }
 if(['start','session'].includes(event.type)&&typeof event.session_id==='string'){panel.session=event.session_id;if(typeof event.model==='string')panel.actual=event.model}
 else if(event.type==='text_delta'&&typeof event.text==='string'){const at=reply();panel.lines[at]=own(panel.lines[at]+event.text);panel.tool=null}
 else if(event.type==='text_replace'&&typeof event.text==='string')panel.lines[reply()]=own(event.text)
 else if(event.type==='tool_start'&&typeof event.name==='string'){panel.lines.push(`\u2699 ${event.name}`);panel.tool=event.name;panel.detail='';panel.input='';panel.reply=null}
 else if(event.type==='tool_input'&&typeof event.delta==='string')panel.input=((panel.input??'')+event.delta).slice(0,200000)
 else if(event.type==='tool_exec'&&typeof event.name==='string'){panel.tool=event.name;panel.detail=detail(panel.input);panel.onTool?.(event.name,panel.input);panel.input='';record(panel.id,'tool',`${event.name} ${panel.detail}`)}
 else if(event.type==='service_tier'&&panel.speed&&typeof event.tier==='string')record(panel.id,'info',`Ran at ${event.tier} speed`)
 else if(event.type==='tool_done'&&event.error){panel.lines.push(`\u2717 ${event.name} failed`);record(panel.id,'fail',`${event.name} failed: ${typeof event.error==='string'?event.error:''}`);panel.reply=null}
 else if(event.type==='error'&&typeof event.message==='string'){panel.lines.push(`\u2717 ${event.message.split('\n')[0].slice(0,200)}`);record(panel.id,'fail',event.message);panel.reply=null;panel.explained=!!event.message.trim()}
 return event
}
// Hold back while the speed limits say so. False when the agent was stopped meanwhile. `onWait` hears how long it took.
export async function ease(panel,signal){
 let why,at=Date.now()
 while(!panel.halt&&!signal?.aborted&&(why=pausedFor(panel))){
  panel.syncing=why
  await delay(200)
  const now=Date.now();panel.onWait?.(now-at);at=now
 }
 panel.syncing=null
 return !panel.halt
}
// One turn. Resolves with the exit code, or -1 when stopped. `show` is the line displayed for the message, or null for none.
// A turn that is cut short for being too fast goes on in the same session, so to everyone else it is still one turn.
// `full` says after each model request whether a limit for the day ends the turn for good.
export async function chat(panel,text,opts={}){
 if(panel.proc)throw Error('busy')
 for(let say=text,more=opts;;say='Go on where you stopped.',more={...opts,show:null}){
  const {code,cut}=await run(panel,say,more)
  if(!cut)return code
  await panel.ending
  if(cut==='full')return panel.halt?-1:2
  if(!await ease(panel))return -1
 }
}
async function run(panel,text,{show=`\u276f ${text}`,cwd=process.cwd(),bin='jcode',spawnFn=spawn,full}){
 if(show!=null)panel.lines.push(show)
 panel.started=Date.now()
 panel.tool=null
 panel.spent=panel.call=panel.asked=panel.writing=null
 panel.reply=null
 panel.explained=false
 panel.thinking=true
 const args=['--provider',KEY_PROVIDERS[panel.provider]?.jcode??panel.provider,...modelArgs(panel),'--quiet','run','--ndjson',...effortArgs(panel),'-C',cwd]
 if(panel.session)args.push('--resume',panel.session)
 args.push('--',text)
 const proc=spawnFn(bin,args,{...speedEnv(panel),cwd,windowsHide:true,detached:process.platform!=='win32'})
 panel.proc=proc
 let buffer='',more=false,cut
 // Between two model requests is the one good moment to end a turn. After its last request it is over anyway.
 const look=()=>{
  if(panel.proc!==proc)return
  const over=full?.(panel), fast=over||get('speedAction')!=='stop'||!panel.session?null:pausedFor(panel)
  if(!over&&!fast)return
  cut=over?'full':'fast'
  panel.halt=false
  if(over)panel.lines.push(`\u2717 ${over}`);else panel.syncing=fast.replace(/^waiting \S+/,'stopping')
  usedToday(panel).ms+=whole(Date.now()-panel.started)
  record(panel.id,over?'fail':'info',over?`Stopped: ${over}`:`Stopped for now: ${fast}`)
  // No command is running, so jcode can go at once, before the new request costs anything.
  proc.kill();end(panel)
 }
 const follow=event=>{
  // The commands of the last request are over and saved, and its tokens are counted.
  // An error before a new request did not end the turn.
  if(event?.phase==='sending request'){if(more)look();more=panel.explained=false}
  else if(event?.type==='tool_start')more=true
 }
 proc.stdout.setEncoding?.('utf8')
 proc.stdout.on('data',chunk=>{
  if(panel.proc!==proc)return
  buffer+=chunk
  let nl
  while(panel.proc===proc&&(nl=buffer.indexOf('\n'))>=0){
   const raw=buffer.slice(0,nl).trim();buffer=buffer.slice(nl+1)
   if(raw){follow(parseEvent(panel,raw));if(/"type":"(text_|tool_)/.test(raw))panel.thinking=false}
  }
 })
 proc.stderr?.on('data',()=>{})
 return new Promise(resolve=>{
  let missing
  const finish=code=>{
   if(panel.proc!==proc)return resolve({code:-1,cut})
   if(buffer.trim())parseEvent(panel,buffer.trim())
   panel.proc=null;panel.reply=null;panel.thinking=false
   // jcode itself mostly says what went wrong, and this line would hide that.
   if(code&&!missing&&!panel.explained)panel.lines.push(`\u2717 jcode exited with code ${code}. Check that you are logged in for ${panel.provider}`)
   const k=n=>n>=1000?`${Math.round(n/1000)}k`:String(n), used=panel.spent, t=usedToday(panel)
   t.tasks++;t.ms+=whole(Date.now()-panel.started)
   record(panel.id,code?'fail':'done',`${code?`Failed with code ${code}`:'Finished'} in ${Math.round((Date.now()-panel.started)/1000)}s${used?`, ${k(used.in)} tokens in and ${k(used.out)} out`:''}`)
   // To the engine 2 means the limit for the day, and jcode also ends with 2 when it does not know an option.
   resolve({code:code===2?1:code})
  }
  // Without a code something else ended it, such as a computer that ran out of memory.
  proc.on('close',code=>finish(code??1))
  proc.on('error',()=>{panel.lines.push('\u2717 Could not start jcode. Is it installed and on PATH?');missing=true;finish(1)})
 })
}
// Stop jcode and any command it is running. The shared jcode server can also be a child of this
// process, and other sessions depend on it, so leave every other jcode process alone.
// On Windows, stop commands first, parents before children, and jcode last. Ending jcode first closes
// their console, which ends the first half of "a && b" and lets b run.
const sweep=(...pids)=>['-NoProfile','-NonInteractive','-Command',`$found=@();$all=Get-CimInstance Win32_Process;$next=@(${pids});while($next){$kids=@($all|?{$next -contains $_.ParentProcessId -and $_.Name -notlike 'jcode*' -and $_.Name -ne 'conhost.exe'});$next=@($kids.ProcessId);$found+=$next};@($found|?{$_})+@(${pids})|%{Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue}`]
export function endProcess(proc){
 const pid=proc?.pid
 if(!pid||process.platform!=='win32'){
  if(pid)try{process.kill(-pid,'SIGTERM')}catch{}
  proc?.kill()
  return Promise.resolve()
 }
 // Runs in the background so the screen stays responsive. Do not detach it: PowerShell then exits without running.
 return new Promise(resolve=>{
  const end=()=>{clearTimeout(late);proc.kill();resolve()}
  // Listing the commands can take very long on a busy computer. The agent must not hang on that.
  const late=setTimeout(end,8000)
  const helper=spawn('powershell.exe',sweep(pid),{windowsHide:true,stdio:'ignore'})
  helper.on('error',end).on('exit',end)
 })
}
// Background helpers end with Buffet, so quitting has to wait a moment for the cleanup.
export function endAll(procs){
 const live=procs.filter(p=>p?.pid)
 if(live.length&&process.platform==='win32')spawnSync('powershell.exe',sweep(...live.map(p=>p.pid)),{windowsHide:true,stdio:'ignore',timeout:8000})
 else live.forEach(endProcess)
}
function end(panel){
 const proc=panel.closing=panel.proc
 panel.ending=endProcess(proc).then(()=>{if(panel.closing===proc)panel.closing=null})
 panel.proc=null;panel.reply=null;panel.thinking=false
}
export function stopChat(panel){
 // Getting its folder ready, or waiting for the speed to drop: tell that step not to go on.
 if(!panel.proc){panel.halt=true;return false}
 end(panel)
 panel.lines.push('\u25a0 stopped')
 record(panel.id,'stop','Stopped')
 return true
}
