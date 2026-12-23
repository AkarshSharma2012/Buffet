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
const panels = new Map(config.accounts.map(a=>[a.id,{...a,left:a.total,lines:[]}]))
const queue = restoreQueue(home,config.repo)
panels.set('Queue',queue)
import {dispatch,resumeReviews,postGoal,claimRemote} from './dispatch.js'
import {drain,restoreQueue} from './queue.js'
import {sharing} from './share.js'
import {localKey} from './github.js'
config.share=sharing(home,config)
import {undo} from './undo.js'
import {addSub,busy,findPanel,message,providerOf,restoreSubs,stopAgent,usageName} from './team.js'
import {folderRepo,pollPRs} from './live.js'
restoreSubs(panels,config.subs)
import {COMMANDS} from './commands.js'
import {endAll} from './chat.js'
let active
process.on('exit',()=>{endAll([...panels.values()].map(p=>p.proc??p.closing))})
const say=text=>{queue.lines.push(text);queue.status=text}
const hint=text=>{queue.status=text}
function saveConfig(){
  const saved={...config};delete saved.share
  saved.subs=[...panels.values()].filter(p=>p.parent).map(({id,parent,provider})=>({id,parent,provider}))
  fs.writeFileSync(file,JSON.stringify(saved,null,2),{mode:0o600})
}
const here=folderRepo(process.cwd())
const watchPRs=async()=>pollPRs(queue.live??={},[await here,config.repo])
hint('Type to chat. Press + to add a sub agent, / for commands')
function submit(line,{focus}={}){
  const agent=panels.get(focus)?.provider?panels.get(focus):panels.get(config.accounts[0]?.id)
  if(!line.startsWith('/')){
    if(!agent)return say('No agents configured')
    hint(busy(agent)?`${agent.id} is busy. Your message is next in line. Ctrl-C stops it`:'')
    message(panels,agent,line).catch(()=>say(`${agent.id} could not take that message`))
    return
  }
  if(line==='/help'){
    queue.lines.push('Commands:',...COMMANDS.map(c=>`- **${c.name}**${c.args?' '+c.args:''}: ${c.desc}`))
    queue.lines.push(`Settings: ${file}`)
    return say('Commands listed in the Queue panel. Type / to see suggestions')
  }
  if(line==='/new'){
    if(!agent)return
    stopAgent(panels,agent);delete agent.session;delete agent.briefed;agent.lines=[]
    return say(`Fresh conversation in ${agent.id}`)
  }
  const repo=/^\/repo ([\w-]+\/[\w.-]+)$/.exec(line)
  if(repo){
    if(active)return say('Wait for the current goal to finish, or /stop first')
    config.repo=repo[1]
    saveConfig()
    watchPRs().catch(()=>{})
    return say(`Repo set to ${config.repo}. Use /build GOAL to start a team run`)
  }
  const add=/^\/add(?: (\S+))?(?: (\S+))?$/.exec(line)
  if(add){
    const provider=providerOf(add[1])
    if(!provider)return hint('Pick whose usage it spends: /add claude or /add codex')
    const parent=add[2]?findPanel(panels,add[2]):agent?.parent??agent?.id
    try{
      const sub=addSub(panels,parent,provider)
      saveConfig();usagePoll()
      return say(`Added ${sub.id}. It works for ${parent} and spends ${usageName(provider)} usage`)
    }catch(error){return hint(`Could not add it: ${error.message}`)}
  }
  const remove=/^\/remove (\S+)$/.exec(line)
  if(remove){
    const id=findPanel(panels,remove[1])
    if(!panels.get(id)?.parent)return hint('Only sub agents can be removed, such as /remove A1.1')
    stopAgent(panels,panels.get(id));panels.delete(id);saveConfig()
    return say(`Removed ${id}`)
  }
  if(line==='/stop'){
    if(agent&&stopAgent(panels,agent))return say(`Stopped ${agent.id}`)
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
  queue.building=post?`Posting: ${post[1]}`:remote?`Task #${remote[1]}`:resume?'Reviews':revert?`Undo #${revert[1]}`:`Build: ${build[1]}`
  const launch=resume?resumeReviews:post?postGoal:remote?claimRemote:dispatch
  const work=revert?undo(home,config.repo,revert[1],active.signal):launch({finish:ctx=>drain(ctx,home),config,panels,home,goal:post?post[1]:build?.[1],n:remote&&Number(remote[1]),signal:active.signal})
  work
    .then(()=>say('Build finished'))
    .catch(error=>{
      active.abort()
      const reason=error?.name==='AbortError'?'stopped':String(error?.message||'error').split('\n')[0].replace(/[^\w .:#/-]/g,'').slice(0,80)
      say(`Stopped: ${reason}. Check jcode login, gh auth, budget and repo`)
    })
    .finally(()=>{active=null;delete queue.building;watchPRs().catch(()=>{})})
}
import {refresh} from './usage.js'
const usagePoll=()=>refresh([...panels.values()].filter(p=>p.provider)).catch(()=>{})
if(process.stdin.isTTY && process.stdout.isTTY){
 startUI({config,home,panels,submit})
 usagePoll()
 setInterval(usagePoll,60000).unref()
 // Wait for each check to end before the next, so a slow connection cannot stack them up.
 const loop=()=>watchPRs().catch(()=>{}).finally(()=>setTimeout(loop,20000).unref())
 loop()
}
else console.log('BUFFET |',...panels.keys())
