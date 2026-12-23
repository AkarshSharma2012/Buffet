// Direct conversation with one agent, like a normal jcode prompt.
// Each panel keeps its own jcode session so follow-ups have context.
import {spawn,spawnSync} from 'node:child_process'
import {modelArgs} from './builder.js'
export function parseEvent(panel,raw){
 let event
 try{event=JSON.parse(raw)}catch{return}
 const reply=()=>{
  if(panel.reply==null){panel.lines.push('');panel.reply=panel.lines.length-1}
  return panel.reply
 }
 if(['start','session'].includes(event.type)&&typeof event.session_id==='string')panel.session=event.session_id
 else if(event.type==='text_delta'&&typeof event.text==='string'){panel.lines[reply()]+=event.text;panel.tool=null}
 else if(event.type==='text_replace'&&typeof event.text==='string')panel.lines[reply()]=event.text
 else if(event.type==='tool_start'&&typeof event.name==='string'){panel.lines.push(`\u2699 ${event.name}`);panel.tool=event.name;panel.reply=null}
 else if(event.type==='tool_done'&&event.error){panel.lines.push(`\u2717 ${event.name} failed`);panel.reply=null}
 else if(event.type==='error'&&typeof event.message==='string'){panel.lines.push(`\u2717 ${event.message.split('\n')[0].slice(0,200)}`);panel.reply=null}
}
// Resolves with the exit code, or -1 when stopped. `show` is the line displayed for the message, or null for none.
export function chat(panel,text,{show=`\u276f ${text}`,cwd=process.cwd(),bin='jcode',spawnFn=spawn}={}){
 if(panel.proc)throw Error('busy')
 if(show!=null)panel.lines.push(show)
 panel.started=Date.now()
 panel.tool=null
 panel.reply=null
 panel.thinking=true
 const args=['--provider',panel.provider,...modelArgs(panel.provider),'--quiet','run','--ndjson','-C',cwd]
 if(panel.session)args.push('--resume',panel.session)
 args.push('--',text)
 const proc=spawnFn(bin,args,{cwd,windowsHide:true,detached:process.platform!=='win32'})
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
 if(!panel.proc)return false
 const proc=panel.closing=panel.proc
 panel.ending=endProcess(proc).then(()=>{if(panel.closing===proc)panel.closing=null})
 panel.proc=null;panel.reply=null;panel.thinking=false
 panel.lines.push('\u25a0 stopped')
 return true
}
