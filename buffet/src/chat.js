// Direct conversation with one agent, like a normal jcode prompt.
// Each panel keeps its own jcode session so follow-ups have context.
import {spawn,spawnSync} from 'node:child_process'
import {modelArgs,effortArgs,speedEnv} from './models.js'
import {record} from './log.js'
import {KEY_PROVIDERS} from './keys.js'
// The most telling part of a tool call, such as the command or the file.
function detail(raw){
 try{
  const input=JSON.parse(raw), pick=['command','file_path','path','query','pattern','url','task'].map(k=>input[k]).find(v=>typeof v==='string')
  return (pick??Object.values(input).find(v=>typeof v==='string')??'').replace(/\s+/g,' ').slice(0,160)
 }catch{return ''}
}
export function parseEvent(panel,raw){
 let event
 try{event=JSON.parse(raw)}catch{return}
 const reply=()=>{
  if(panel.reply==null){panel.lines.push('');panel.reply=panel.lines.length-1}
  return panel.reply
 }
 if(['start','session'].includes(event.type)&&typeof event.session_id==='string'){panel.session=event.session_id;if(typeof event.model==='string')panel.actual=event.model}
 else if(event.type==='text_delta'&&typeof event.text==='string'){panel.lines[reply()]+=event.text;panel.tool=null}
 else if(event.type==='text_replace'&&typeof event.text==='string')panel.lines[reply()]=event.text
 else if(event.type==='tool_start'&&typeof event.name==='string'){panel.lines.push(`\u2699 ${event.name}`);panel.tool=event.name;panel.detail='';panel.input='';panel.reply=null}
 else if(event.type==='tool_input'&&typeof event.delta==='string')panel.input=((panel.input??'')+event.delta).slice(0,200000)
 else if(event.type==='tool_exec'&&typeof event.name==='string'){panel.tool=event.name;panel.detail=detail(panel.input);panel.onTool?.(event.name,panel.input);panel.input='';record(panel.id,'tool',`${event.name} ${panel.detail}`)}
 else if(event.type==='done')panel.spent=event.usage
 else if(event.type==='service_tier'&&panel.speed&&typeof event.tier==='string')record(panel.id,'info',`Ran at ${event.tier} speed`)
 else if(event.type==='tool_done'&&event.error){panel.lines.push(`\u2717 ${event.name} failed`);record(panel.id,'fail',`${event.name} failed: ${typeof event.error==='string'?event.error:''}`);panel.reply=null}
 else if(event.type==='error'&&typeof event.message==='string'){panel.lines.push(`\u2717 ${event.message.split('\n')[0].slice(0,200)}`);record(panel.id,'fail',event.message);panel.reply=null}
}
// What an agent used today, for limits and the Usage tab.
function tally(panel,used){
 const d=new Date(), day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`
 if(panel.today?.day!==day)panel.today={day,tasks:0,tokensIn:0,tokensOut:0,ms:0}
 const t=panel.today, n=v=>Number.isFinite(v)&&v>0?v:0
 t.tasks++;t.ms+=n(Date.now()-panel.started);t.tokensIn+=n(used?.prompt_tokens??used?.input_tokens);t.tokensOut+=n(used?.completion_tokens??used?.output_tokens)
}
// Resolves with the exit code, or -1 when stopped. `show` is the line displayed for the message, or null for none.
export function chat(panel,text,{show=`\u276f ${text}`,cwd=process.cwd(),bin='jcode',spawnFn=spawn}={}){
 if(panel.proc)throw Error('busy')
 if(show!=null)panel.lines.push(show)
 panel.started=Date.now()
 panel.tool=null
 panel.spent=null
 panel.reply=null
 panel.thinking=true
 const args=['--provider',KEY_PROVIDERS[panel.provider]?.jcode??panel.provider,...modelArgs(panel),'--quiet','run','--ndjson',...effortArgs(panel),'-C',cwd]
 if(panel.session)args.push('--resume',panel.session)
 args.push('--',text)
 const proc=spawnFn(bin,args,{...speedEnv(panel),cwd,windowsHide:true,detached:process.platform!=='win32'})
 panel.proc=proc
 let buffer=''
 proc.stdout.setEncoding?.('utf8')
 proc.stdout.on('data',chunk=>{
  if(panel.proc!==proc)return
  buffer+=chunk
  let nl
  while((nl=buffer.indexOf('\n'))>=0){
   const raw=buffer.slice(0,nl).trim();buffer=buffer.slice(nl+1)
   if(raw){parseEvent(panel,raw);if(/"type":"(text_|tool_)/.test(raw))panel.thinking=false}
  }
 })
 proc.stderr?.on('data',()=>{})
 return new Promise(resolve=>{
  const finish=code=>{
   if(panel.proc!==proc)return resolve(-1)
   if(buffer.trim())parseEvent(panel,buffer.trim())
   panel.proc=null;panel.reply=null;panel.thinking=false
   if(code)panel.lines.push(`\u2717 jcode exited with code ${code}. Check that you are logged in for ${panel.provider}`)
   const k=n=>n>=1000?`${Math.round(n/1000)}k`:String(n), used=panel.spent
   record(panel.id,code?'fail':'done',`${code?`Failed with code ${code}`:'Finished'} in ${Math.round((Date.now()-panel.started)/1000)}s${used?.output_tokens!=null?`, ${k(used.prompt_tokens??used.input_tokens??0)} tokens in and ${k(used.output_tokens)} out`:''}`)
   tally(panel,used)
   resolve(code)
  }
  proc.on('close',finish)
  proc.on('error',()=>{panel.lines.push('\u2717 Could not start jcode. Is it installed and on PATH?');finish(1)})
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
  const end=()=>{proc.kill();resolve()}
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
export function stopChat(panel){
 // Still getting its folder ready: tell that step not to go on.
 if(!panel.proc){panel.halt=true;return false}
 const proc=panel.closing=panel.proc
 panel.ending=endProcess(proc).then(()=>{if(panel.closing===proc)panel.closing=null})
 panel.proc=null;panel.reply=null;panel.thinking=false
 panel.lines.push('\u25a0 stopped')
 record(panel.id,'stop','Stopped')
 return true
}
