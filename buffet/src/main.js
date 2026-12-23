#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startUI} from './ui.js'

const home = path.join(os.homedir(), '.buffet')
fs.mkdirSync(home,{recursive:true,mode:0o700})
const file = path.join(home,'config.json')
if (!fs.existsSync(file)) fs.writeFileSync(file,JSON.stringify({
  repo:'', accounts:[{id:'A1',provider:'openai',account:'default',total:30},
    {id:'B1',provider:'claude',account:'default',total:30}],
  budget:20, maxOpen:5, limit:3, reviewers:2, requireCI:true
},null,2),{mode:0o600,flag:'wx'})
const config = JSON.parse(fs.readFileSync(file,'utf8'))
const panels = new Map(config.accounts.map(a=>[a.id,{...a,left:a.total,lines:[`Chat with ${a.provider} here. Tab switches panels.`]}]))
const queue = restoreQueue(home,config.repo)
queue.lines.push(file)
panels.set('Queue',queue)
import {dispatch,resumeReviews,postGoal,claimRemote} from './dispatch.js'
import {drain,restoreQueue} from './queue.js'
import {sharing} from './share.js'
import {localKey} from './github.js'
config.share=sharing(home,config)
import {undo} from './undo.js'
import {chat,stopChat} from './chat.js'
import {COMMANDS} from './commands.js'
let active
process.on('exit',()=>{for(const p of panels.values())p.proc?.kill()})
const say=message=>{queue.lines.push(message);queue.status=message}
if(!config.repo)say('Type to chat. Set a test repo with /repo OWNER/NAME before /build')
else say(`Repo ${config.repo}. Type to chat, /build GOAL for a team PR run`)
function submit(line,{focus}={}){
  const agent=panels.get(focus)?.provider?panels.get(focus):panels.get(config.accounts[0]?.id)
  if(!line.startsWith('/')){
    if(!agent)return say('No agents configured')
    if(agent.proc)return say(`${agent.id} is still replying. Ctrl-C to stop it`)
    say(`Sent to ${agent.id}`)
    chat(agent,line).then(()=>{if(queue.status===`Sent to ${agent.id}`)queue.status=''})
    return
  }
  if(line==='/help'){
    queue.lines.push('Commands:',...COMMANDS.map(c=>`${c.name} ${c.args} — ${c.desc}`))
    return say('Commands listed in the Queue panel. Type / to see suggestions')
  }
  if(line==='/new'){
    if(!agent)return
    stopChat(agent);delete agent.session;agent.lines=['New conversation']
    return say(`Fresh conversation in ${agent.id}`)
  }
  const repo=/^\/repo ([\w-]+\/[\w.-]+)$/.exec(line)
  if(repo){
    if(active)return say('Wait for the current goal to finish, or /stop first')
    config.repo=repo[1]
    const saved={...config};delete saved.share
    fs.writeFileSync(file,JSON.stringify(saved,null,2),{mode:0o600})
    return say(`Repo set to ${config.repo}. Use /build GOAL to start a team run`)
  }
  if(line==='/stop'){
    if(agent&&stopChat(agent))return say(`Stopped ${agent.id}`)
    if(active){active.abort();return say('Stopping build...')}
    return say('Nothing is running')
  }
  if(line.startsWith('/share ')){
    queue.lines.push('Team grants only. Never share subscription logins.')
    return config.share.command(line).then(value=>{
      if(line.startsWith('/share give ')){
        queue.invite=value
        setTimeout(()=>delete queue.invite,30000).unref()
      }else queue.lines.push(value)
    }).catch(()=>queue.lines.push('Sharing failed'))
  }
  const revert=/^\/undo (\d+)$/.exec(line)
  if(line==='/key')return say('Public claim key: '+localKey(home).publicKey)
  const resume=line==='/resume'
  const post=/^\/post (.+)$/.exec(line), remote=/^\/claim (\d{1,9})$/.exec(line), build=/^\/build (.+)$/.exec(line)
  if(active)return say('A build is running. /stop cancels it')
  if(!resume&&!revert&&!post&&!remote&&!build)return say(`Unknown command ${line.split(' ')[0]}. Type / to see commands`)
  if(!config.repo)return say('Set a repo first: /repo OWNER/NAME')
  if(resume&&!queue.reviews?.size)return say('No reviews to resume in this session')
  active=new AbortController()
  say(post?'Planning and posting tasks...':remote?`Claiming #${remote[1]}...`:resume?'Resuming reviews...':revert?`Reverting #${revert[1]}...`:`Planning: ${build[1]}`)
  const launch=resume?resumeReviews:post?postGoal:remote?claimRemote:dispatch
  const work=revert?undo(home,config.repo,revert[1],active.signal):launch({finish:ctx=>drain(ctx,home),config,panels,home,goal:post?post[1]:build?.[1],n:remote&&Number(remote[1]),signal:active.signal})
  work
    .then(()=>say('Build finished'))
    .catch(error=>{
      active.abort()
      const reason=error?.name==='AbortError'?'stopped':String(error?.message||'error').split('\n')[0].replace(/[^\w .:#/-]/g,'').slice(0,80)
      say(`Stopped: ${reason}. Check jcode login, gh auth, budget and repo`)
    })
    .finally(()=>active=null)
}
import {refresh} from './usage.js'
if(process.stdin.isTTY && process.stdout.isTTY){
 const poll=()=>refresh(config.accounts.map(a=>panels.get(a.id))).catch(()=>{})
 startUI({config,home,panels,submit})
 poll()
 setInterval(poll,60000).unref()
}
else console.log('BUFFET |',...panels.keys())
