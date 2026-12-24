#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startUI} from './ui.js'

const home = process.env.BUFFET_HOME || path.join(os.homedir(), '.buffet')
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
queue.id='Queue'
panels.set('Queue',queue)
import {dispatch,resumeReviews,postGoal,claimRemote} from './dispatch.js'
import {drain,restoreQueue} from './queue.js'
import {sharing} from './share.js'
import {localKey} from './github.js'
config.share=sharing(home,config)
import {undo} from './undo.js'
import {addSub,busy,closePanel,findPanel,message,openPanel,providerOf,restoreSubs,settings,stopAgent,subsOf,usageName} from './team.js'
import {discuss,newRoom,stopRoom} from './room.js'
import {EFFORTS,SPEEDS,findModel,loadModels,runsOn} from './models.js'
import {openLog,record} from './log.js'
import {deliver,names,ownFolder,removeFolder,useFolders,waiting} from './folders.js'
import {folderRepo,pollPRs} from './live.js'
for(const a of config.accounts){const p=panels.get(a.id);for(const k of ['model','effort','speed','job','folder'])delete p[k];Object.assign(p,settings(a))}
restoreSubs(panels,config.subs)
const room=newRoom()
panels.set('Chat',room)
for(const id of Array.isArray(config.closed)?config.closed:[])if(panels.has(id))closePanel(panels,panels.get(id))
import {COMMANDS,aim} from './commands.js'
import {endAll} from './chat.js'
let active
process.on('exit',()=>{endAll([...panels.values()].map(p=>p.proc??p.closing))})
const say=text=>{queue.lines.push(text);queue.status=text}
// Builds and reviews write to queue.lines, so everything there also reaches the log.
queue.lines.push=(...texts)=>{for(const text of texts)record('Buffet','info',text);return Array.prototype.push.apply(queue.lines,texts)}
const hint=text=>{queue.status=text}
function saveConfig(){
  const saved={...config};delete saved.share
  saved.subs=[...panels.values()].filter(p=>p.parent).map(({id,parent,provider,model,effort,speed,job,folder})=>({id,parent,provider,model,effort,speed,job,folder}))
  saved.accounts=config.accounts.map(a=>{const {provider,model,effort,speed,job,folder}=panels.get(a.id);return {...a,provider,model,effort,speed,job,folder}})
  saved.closed=[...panels.values()].filter(p=>p.closed===p.id).map(p=>p.id)
  fs.writeFileSync(file,JSON.stringify(saved,null,2),{mode:0o600})
}
useFolders(home,process.cwd())
const here=folderRepo(process.cwd())
const watchPRs=async()=>pollPRs(queue.live??={},[await here,config.repo])
hint('Type to chat. Press + to add a sub agent, / for commands')
const open=()=>[...panels.values()].filter(p=>p.provider&&!p.closed)
const nameOf=p=>p.room?'Team chat':p.provider?p.id:'Live'
function talkToTeam(text){
  if(!open().length)return hint('Every agent is closed. /open all brings them back')
  hint('The team is discussing. Each reply spends usage. Ctrl-C stops it')
  discuss(panels,room,text).then(how=>{if(how!=='queued'&&!room.talking)hint('')}).catch(()=>say('The team chat stopped because of an error'))
}
// Delete an agent's own folder, unless it holds work that is nowhere else.
async function drop(p,sure,way){
  try{
    await p.ending
    const left=sure?[]:await waiting(p.id)
    if(left.length){p.waiting=left.length;hint(`${p.id} has work that is not in the main folder: ${names(left)}. ${way}`);return false}
    await removeFolder(p.id);p.waiting=0
    return true
  }catch{hint(`Could not remove ${p.id}'s folder. Close programs that use it and try again`);return false}
}
let closing
function close(panel,sure){
  if(panel.closed)return hint(`${nameOf(panel)} is already closed`)
  const working=[panel,...subsOf(panels,panel.id)].filter(p=>p.provider&&busy(p))
  if(working.length&&!sure&&!(closing?.panel===panel&&Date.now()-closing.at<6000)){
    closing={panel,at:Date.now()}
    return hint(`${working.map(p=>p.id).join(', ')} still working. Close again to stop and close`)
  }
  closing=null
  if(panel.room)stopRoom(panels,room)
  closePanel(panels,panel);saveConfig()
  record('You','info',`closed ${nameOf(panel)}`)
  hint(`Closed ${nameOf(panel)}. /open ${nameOf(panel)==='Team chat'?'Chat':nameOf(panel)} brings it back`)
}
// Returns text to put on the prompt line when there is a next step, such as choosing an effort.
function submit(line,{focus}={}){
  if(panels.get(focus)?.room&&!line.startsWith('/'))return talkToTeam(line)
  if(panels.get(focus)?.room&&line==='/stop'&&room.talking){stopRoom(panels,room);return say('Stopped the team chat')}
  const agent=panels.get(focus)?.provider?panels.get(focus):open()[0]
  if(!line.startsWith('/')){
    if(!agent)return hint('Every agent is closed. /open all brings them back')
    hint(busy(agent)?`${agent.id} is busy. Your message is next in line. Ctrl-C stops it`:'')
    message(panels,agent,line).catch(()=>say(`${agent.id} could not take that message`))
    return
  }
  if(line==='/help'){
    queue.help=[...COMMANDS.map(c=>[[c.name,color.brand],[c.args?' '+c.args:'',color.dim],['  '+c.desc,'']]),[],[[`Settings: ${file}`,color.dim]],[[`Logs: ${logs}`,color.dim]]]
    delete queue.closed;queue.tab='Help'
    return hint('Commands are in the Live panel. Click a tab there to go back')
  }
  if(line==='/update'){
    hint('Updating usage, models and pull requests...')
    Promise.allSettled([usagePoll(),loadModels(),watchPRs()]).then(()=>{if(queue.status.startsWith('Updating'))hint('Usage, models and pull requests are up to date')})
    return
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
  if(line.startsWith('/discuss '))return talkToTeam(line.slice(9).trim())
  if(line==='/open all'){
    // Orchestrators first, so their sub agents have somewhere to go.
    for(const p of [...panels.values()].sort((a,b)=>!!a.parent-!!b.parent))if(p.closed)openPanel(panels,p)
    saveConfig()
    return hint('Everything is open again')
  }
  const move=/^\/(close|open) (\S+)( now)?$/.exec(line)
  if(move){
    const panel=panels.get(findPanel(panels,move[2]))
    if(!panel)return hint(`There is no panel called ${move[2]}`)
    if(move[1]==='close')return close(panel,!!move[3])
    if(panel.parent&&panels.get(panel.parent).closed)return hint(`Open ${panel.parent} first`)
    openPanel(panels,panel);saveConfig()
    return hint(`Opened ${nameOf(panel)}`)
  }
  const bringing=/^\/bring(?: (\S+))?$/.exec(line)
  if(bringing){
    const p=bringing[1]?panels.get(findPanel(panels,bringing[1])):agent
    if(!p?.provider||!ownFolder(p))return hint(`${p?.id??bringing[1]??'That'} works in the main folder already`)
    if(p.proc||p.syncing)return hint(`${p.id} is still working. Its files are copied when it finishes`)
    hint(`Copying ${p.id}'s work over...`)
    deliver(p).then(({ok,note})=>hint(note??`${p.id} has nothing new to copy`)).catch(()=>{})
    return
  }
  const set=/^\/(model|effort|speed|job|folder)(?: (.*))?$/.exec(line)
  if(set){
    const {id,rest}=aim(set[2]??'',panels,agent?.id), p=panels.get(id)
    if(!p?.provider)return hint(`Say which agent, such as /${set[1]} B1`)
    if(set[1]==='job'){
      delete p.setup
      if(rest)p.job=rest.slice(0,60);else delete p.job
      saveConfig();record('You','info',`${id} job: ${rest||'none'}`)
      return hint(rest?`${id} is now: ${p.job}`:`${id} has no job label`)
    }
    if(set[1]==='effort'){
      const level=rest.toLowerCase()
      if(level!=='auto'&&!EFFORTS.includes(level))return hint(`Pick an effort: auto, ${EFFORTS.join(', ')}`)
      if(level==='auto')delete p.effort;else p.effort=level
      saveConfig();record('You','info',`${id} effort: ${level}`)
      hint(p.setup?`Now type a job for ${id}, or press Enter to skip`:`${id} uses ${level} effort from its next message`)
      return p.setup?`/job ${id} `:undefined
    }
    if(set[1]==='folder'){
      const kind=rest.toLowerCase()
      if(!['own','shared'].includes(kind))return hint('Pick a folder: own or shared')
      if((kind==='own')===ownFolder(p))return hint(`${id} already uses ${kind==='own'?'its own folder':'the main folder'}`)
      if(busy(p))return hint(`${id} is working. Stop it first to change its folder`)
      const change=()=>{p.folder=kind;saveConfig();record('You','info',`${id} folder: ${kind}`);hint(`${id} uses ${kind==='own'?'its own copy of the project':'the main folder'} from its next message`)}
      if(kind==='own')return change()
      return drop(p,false,`/bring ${id} copies it over first`).then(gone=>{if(gone)change()})
    }
    if(set[1]==='speed'){
      const speed=rest.toLowerCase()
      if(p.provider!=='openai')return hint(`Jcode cannot change the speed of Claude agents yet, only Codex ones`)
      if(speed!=='standard'&&!Object.hasOwn(SPEEDS,speed))return hint(`Pick a speed: standard, ${Object.keys(SPEEDS).join(', ')}`)
      if(speed==='standard')delete p.speed;else p.speed=speed
      saveConfig();record('You','info',`${id} speed: ${speed}`)
      return hint(`${id} runs at ${speed} speed from its next message${p.speed?'. This uses up Codex usage sooner':''}`)
    }
    const model=findModel(rest)
    if(!model)return hint(`No model called ${rest||'that'}. Type /model and a space to see them`)
    if(model.provider!==p.provider){
      if(p.shared)return hint(`${id} uses a shared grant, so it has to stay on ${usageName(p.provider)}`)
      if(busy(p))return hint(`${id} is working. Stop it first to move it to ${usageName(model.provider)} usage`)
      // A conversation cannot move between providers.
      if(p.session)p.lines.push(`■ Now on ${model.name}. It starts fresh and does not remember the messages above`)
      delete p.session;delete p.briefed;delete p.seen;delete p.quota;delete p.speed
      p.provider=model.provider;usagePoll()
    }
    p.model=model.id;delete p.actual
    saveConfig();record('You','info',`${id} model: ${model.name}`)
    return hint(`${id} runs on ${model.name} and spends ${usageName(p.provider)} usage, from its next message`)
  }
  const add=/^\/add(?: (.+))?$/.exec(line)
  if(add){
    const parts=(add[1]??'').split(' '), last=findPanel(panels,parts.at(-1)), named=last&&panels.get(last).provider
    const want=(named?parts.slice(0,-1):parts).join(' '), model=findModel(want), provider=providerOf(want)??model?.provider
    if(!provider)return hint('Pick a model: /add sonnet, /add sol. Type /add and a space to see them')
    const parent=named?last:agent?.parent??agent?.id
    try{
      const sub=addSub(panels,parent,provider,undefined,{model:model?.id})
      sub.setup=true
      saveConfig();usagePoll()
      say(`Added ${sub.id} on ${runsOn(sub)}. It works for ${parent} and spends ${usageName(provider)} usage`)
      hint(`${queue.status}. Now pick its effort, or Esc to skip`)
      return `/effort ${sub.id} `
    }catch(error){return hint(`Could not add it: ${error.message}`)}
  }
  const remove=/^\/remove (\S+)( now)?$/.exec(line)
  if(remove){
    const id=findPanel(panels,remove[1])
    if(!panels.get(id)?.parent)return hint('Only sub agents can be removed, such as /remove A1.1')
    const p=panels.get(id)
    stopAgent(panels,p);hint(`Removing ${id}...`)
    return drop(p,!!remove[2],`/bring ${id} keeps it, /remove ${id} now deletes it`).then(gone=>{if(gone){panels.delete(id);saveConfig();say(`Removed ${id}`)}})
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
  // Builds need every account, so bring closed ones back.
  for(const a of config.accounts)if(panels.get(a.id).closed)openPanel(panels,panels.get(a.id))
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
import {color} from './render.js'
let logs
const usagePoll=()=>refresh([...panels.values()].filter(p=>p.provider)).catch(()=>{})
if(process.stdin.isTTY && process.stdout.isTTY){
 logs=openLog(home)
 startUI({config,home,panels,submit})
 loadModels().catch(()=>{})
 for(const p of panels.values())if(p.provider&&ownFolder(p))waiting(p.id).then(left=>{p.waiting=left.length}).catch(()=>{})
 usagePoll()
 setInterval(usagePoll,60000).unref()
 // Wait for each check to end before the next, so a slow connection cannot stack them up.
 const loop=()=>watchPRs().catch(()=>{}).finally(()=>setTimeout(loop,20000).unref())
 loop()
}
else console.log('BUFFET |',...panels.keys())
