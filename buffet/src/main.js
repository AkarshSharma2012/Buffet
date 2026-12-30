#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {startUI} from './ui.js'
import {SETTINGS,changed,get,resetSettings,useSettings} from './settings.js'
import {change} from './settings-view.js'
import {loadConfig,saveMerged} from './config.js'
import {planWarning} from './usage-view.js'

const home = process.env.BUFFET_HOME || path.join(os.homedir(), '.buffet')
fs.mkdirSync(home,{recursive:true,mode:0o700})
const file = path.join(home,'config.json')
let config, trouble
try{({config,trouble}=loadConfig(file))}
catch(error){console.error(`Buffet cannot open ${file} (${error.code??error.message}). Close the program that uses it and try again.`);process.exit(1)}
useSettings(config)
// The Chief comes first, so it is the one you talk to when Buffet opens.
const panels = new Map([['Chief',{id:'Chief',chief:true,provider:'claude',effort:'medium',lines:[]}],...config.accounts.filter(a=>a.id!=='Chief').map(a=>[a.id,{...a,left:a.total,lines:[]}])])
let queue
try{queue=restoreQueue(home,config.repo)}catch(e){queue={waiting:new Map(),save(){throw e},lines:[],blocked:true};trouble??='The list of waiting pull requests could not be read, so builds are off'}
queue.id='Queue'
panels.set('Queue',queue)
import {dispatch,resumeReviews,postGoal,claimRemote} from './dispatch.js'
import {drain,restoreQueue,switchQueue} from './queue.js'
import {sharing} from './share.js'
import {localKey} from './github.js'
config.share=sharing(home,config)
import {receipt,undo} from './undo.js'
import {paid} from './router.js'
import {addSub,busy,closePanel,findPanel,message,openPanel,orchestrators,providerOf,restoreSubs,settings,stopAgent,subsOf,usageName} from './team.js'
import {discuss,newRoom,stopRoom} from './room.js'
import {EFFORTS,SPEEDS,findModel,loadModels,runsOn,setKeyModels} from './models.js'
import {openLog,record} from './log.js'
import {mark,openStats,saveStats} from './stats.js'
import {deliver,names,ownFolder,removeFolder,useFolders,waiting} from './folders.js'
import {folderRepo,pollPRs} from './live.js'
import {newBoard} from './board.js'
import {openChats,nameOf as chatName} from './chats.js'
import {skills,skillPrompt} from './skills.js'
import {newForecast,readWindows,sample} from './forecast.js'
import {newEngine} from './engine.js'
import {newChief} from './chief.js'
import {newControl} from './control.js'
import {newPhones} from './phone.js'
import {answered} from './team.js'
import {roomy,startDesktop,wanted} from './desktop.js'
import {KEY_PROVIDERS,keyModels,keyStatus,limitOf} from './keys.js'
for(const a of config.accounts){const p=panels.get(a.id);for(const k of ['model','effort','speed','job','folder'])delete p[k];Object.assign(p,settings(a))}
{
  const p=panels.get('Chief'), saved=config.chief??{}
  if(saved.provider==='openai'||Object.hasOwn(KEY_PROVIDERS,saved.provider??''))p.provider=saved.provider
  else if(!saved.provider&&!config.accounts.some(a=>a.provider==='claude'))p.provider=config.accounts[0]?.provider??'claude'
  Object.assign(p,{model:findModel(p.provider==='claude'?'sonnet':'terra')?.id},settings(saved))
}
restoreSubs(panels,config.subs)
for(const s of Array.isArray(config.subs)?config.subs:[]){const p=panels.get(s?.id);if(p&&s.temp){p.temp=String(s.temp).slice(0,20);p.tucked=!!s.tucked}}
const room=newRoom()
panels.set('Chat',room)
for(const id of Array.isArray(config.closed)?config.closed:[])if(panels.has(id))closePanel(panels,panels.get(id))
import {COMMANDS,aim} from './commands.js'
import {endAll} from './chat.js'
let active
process.on('exit',()=>{active?.abort();endAll([...panels.values(),...control.helpers].map(p=>p.proc??p.closing));writeState();if(writing||unsaved)saveConfig()})
const say=text=>{queue.lines.push(text);queue.status=text}
// Builds and reviews write to queue.lines, so everything there also reaches the log.
queue.lines.push=(...texts)=>{for(const text of texts)record('Buffet','info',text);return Array.prototype.push.apply(queue.lines,texts)}
const hint=text=>{queue.status=text}
// A hint about something that did not happen. The Chief gets to see these.
const fail=text=>{queue.failed=true;hint(text)}
function snapshot(){
  const saved={...config};delete saved.share
  saved.subs=[...panels.values()].filter(p=>p.parent).map(({id,parent,provider,model,effort,speed,job,folder,temp,tucked})=>({id,parent,provider,model,effort,speed,job,folder,temp,tucked}))
  saved.today=Object.fromEntries([...panels.values()].filter(p=>p.today).map(p=>[p.id,p.today]))
  const {provider,model,effort,speed,job}=panels.get('Chief');saved.chief={provider,model,effort,speed,job}
  saved.accounts=config.accounts.map(a=>{const {provider,model,effort,speed,job,folder}=panels.get(a.id);return {...a,provider,model,effort,speed,job,folder}})
  saved.closed=[...panels.values()].filter(p=>p.closed===p.id).map(p=>p.id)
  return JSON.parse(JSON.stringify(saved))
}
function saveConfig(){
  const mine=snapshot()
  try{saveMerged(file,known,mine);known=mine;unsaved=false}
  catch{if(!unsaved)hint('Could not save your settings. Trying again');unsaved=true;again??=setTimeout(()=>{again=null;saveConfig()},5000).unref()}
}
let unsaved, again
// Token limits count the whole day, also across restarts.
for(const [id,t] of Object.entries(config.today??{}))if(panels.has(id)&&typeof t?.day==='string')panels.get(id).today=t
let known=snapshot()
useFolders(home,process.cwd())
// Tasks belong to the folder Buffet runs in. What it learned about time and usage is shared by all of them.
const read=name=>{try{return JSON.parse(fs.readFileSync(name,'utf8'))}catch{return undefined}}
const boardFile=path.join(home,`board-${createHash('sha256').update(path.resolve(process.cwd())).digest('hex').slice(0,10)}.json`), forecastFile=path.join(home,'forecast.json')
const board=newBoard(read(boardFile)), forecast=newForecast(read(forecastFile))
const chats=openChats(home,path.resolve(process.cwd()))
const restored=chats.restore(panels)
function writeState(){
  chats.save(panels)
  for(const [name,data] of [[boardFile,board],[forecastFile,forecast]])try{fs.writeFileSync(name+'.new',JSON.stringify(data),{mode:0o600});fs.renameSync(name+'.new',name)}catch{}
}
let writing
const save=()=>{writing??=setTimeout(()=>{writing=null;saveConfig();writeState()},300)}
const notify=(text,more)=>{say(text);if(!more?.quiet)alert({title:text,...more});if(!get('notify'))return;if(app.tell)app.tell(text);else if(process.stdout.isTTY)process.stdout.write('\x07')}
// Rings the phones that asked for it.
const alert=more=>phones.alert(more)
const engine=newEngine({panels,config,board,forecast,save,notify,alert,poll:()=>usagePoll()})
const app={panels,config,engine,chats,board,forecast,hint,fail,save,notify,alert,
  // A new limit or number of tasks at once may let waiting work start.
  changed:()=>{save();warnPlans();engine.pump()},
  // Something the Chief should know the next time the user talks to it.
  news:[],later:text=>{app.news.push(text)},
  loadKeys:async()=>{for(const [name,s] of Object.entries(app.auth??{}))if(s.ready&&Object.hasOwn(KEY_PROVIDERS,name))setKeyModels(name,await keyModels(name).catch(()=>[]))},
  // Run a command for the Chief and say how it went.
  command:async line=>{
    queue.status='';queue.failed=false
    try{await submit(line,{by:'Chief'})}catch(error){fail(String(error?.message??error))}
    return {text:queue.status,failed:!!queue.failed}
  }}
const chief=app.chief=newChief(app), control=newControl(app), phones=newPhones(app,{home,submit,...wanted&&{window:roomy}})
app.answered=(p,text)=>chief.tell(`[Buffet: ${p.id} answered you. Information only:]\n${text.slice(0,4000)}\n[End of answer]`,{show:null,from:'Buffet'})
queue.app=app
const send=engine.send
// How a turn in an agent's own chat ended.
send.after=(p,code,lines)=>answered(alert,p,code,lines)
// Nothing from last time goes on by itself, because that would spend usage. Leftover race and swarm agents do leave.
const leftover=board.tasks.filter(t=>t.status==='waiting').length, untold=board.tasks.some(t=>t.swarm&&!t.told)
if(leftover||untold)board.paused=true
const here=folderRepo(process.cwd())
const watchPRs=async()=>pollPRs(queue.live??={},[await here,config.repo])
hint(leftover?`${leftover} task${leftover===1?' is':'s are'} waiting from last time. /go starts ${leftover===1?'it':'them'}`:untold?'The results from last time are ready. /go lets the Chief report on them':restored?'Your last chats are back. /new starts a fresh one, /resume opens an older one':'Tell the Chief what you want. Press + to add a sub agent, / for commands')
// The hint is soon replaced by another one, so it also stays in the Chief's chat.
if(trouble){hint(trouble);panels.get('Chief').lines.push(`✗ ${trouble}`)}
const open=()=>[...panels.values()].filter(p=>p.provider&&!p.closed)
const nameOf=p=>p.room?'Team chat':p.provider?p.id:'Live'
function talkToTeam(text){
  if(!open().length)return fail('Every agent is closed. /open all brings them back')
  if(room.closed)openPanel(panels,room)
  hint('The team is discussing. Each reply spends usage. Ctrl-C stops it')
  discuss(panels,room,text,send).then(how=>{if(how!=='queued'&&!room.talking)hint('')}).catch(()=>say('The team chat stopped because of an error'))
}
// Delete an agent's own folder, unless it holds work that is nowhere else.
async function drop(p,sure,way){
  // Nothing may start in the folder while it goes away.
  p.locked=true
  try{
    await p.ending
    const left=sure?[]:await waiting(p.id)
    if(left.length){p.waiting=left.length;fail(`${p.id} has work that is not in the main folder: ${names(left)}. ${way}`);engine.unlock(p);return false}
    await removeFolder(p.id);p.waiting=0
    return true
    // Still locked: the caller says what comes next.
  }catch{fail(`Could not remove ${p.id}'s folder. Close programs that use it and try again`)}
  engine.unlock(p)
  return false
}
const money=provider=>paid({provider})?'. That key costs money, so it only gets tasks when it is picked by name or no plan has usage left':''
let closing
function close(panel,sure){
  if(panel.closed)return hint(`${nameOf(panel)} is already closed`)
  const working=[panel,...subsOf(panels,panel.id)].filter(p=>p.provider&&busy(p))
  if(working.length&&!sure&&!(closing?.panel===panel&&Date.now()-closing.at<6000)){
    closing={panel,at:Date.now()}
    return fail(`${working.map(p=>p.id).join(', ')} still working. Close again to stop and close`)
  }
  closing=null
  if(panel.room)stopRoom(panels,room)
  closePanel(panels,panel);saveConfig()
  record('You','info',`closed ${nameOf(panel)}`)
  hint(`Closed ${nameOf(panel)}. /open ${nameOf(panel)==='Team chat'?'Chat':nameOf(panel)} brings it back`)
}
// Returns text to put on the prompt line when there is a next step, such as choosing an effort.
function submit(line,{focus,by}={}){
  // Back on the prompt line, so what was typed is not lost. A click on Chief opens it, and Enter then sends this.
  if(!line.startsWith('/')&&!open().length){fail('Every agent is closed. /open all brings them back');return line}
  if(panels.get(focus)?.room&&!line.startsWith('/'))return talkToTeam(line)
  // From the team chat it never stops an agent that works on something else.
  if(panels.get(focus)?.room&&line==='/stop'){
    if(stopRoom(panels,room))return say('Stopped the team chat')
    if(active){active.abort();return say('Stopping build...')}
    return hint('The team chat is quiet')
  }
  const agent=panels.get(focus)?.provider?panels.get(focus):open()[0]
  if(!line.startsWith('/')){
    if(agent.tasked==='Review')return fail(`${agent.id} only shows a review. Write to another agent`)
    if(agent.chief){chief.tell(line);return hint(chief.queue.length?'The Chief is busy. Your message is next in line. Ctrl-C stops it':'')}
    hint(busy(agent)?`${agent.id} is busy. Your message is next in line. Ctrl-C stops it`:'')
    message(panels,agent,line,send).catch(()=>say(`${agent.id} could not take that message`))
    return
  }
  if(line!=='/settings reset')queue.resetting=0
  const steered=control.run(line,by)
  if(steered)return steered.value
  const phone=/^\/phone(?: (.*))?$/.exec(line)
  if(phone)return by?fail('Only the user decides which phones may connect'):phones.command(phone[1]??'')
  if(line==='/help'){
    queue.help=[...COMMANDS.map(c=>[[c.name,color.brand],[c.args?' '+c.args:'',color.dim],['  '+c.desc,'']]),[],[[`Settings: ${file}`,color.dim]],[[`Logs: ${logs}`,color.dim]]]
    delete queue.closed
    return hint('Commands are in the Live panel. Click a tab there to go back')
  }
  if(line==='/update'){
    hint('Updating usage, models and pull requests...')
    Promise.allSettled([usagePoll(),loadModels(),watchPRs()]).then(([usage,models])=>{
      const bad=[!usage.value&&'usage',!models.value&&'models',queue.live?.repos?.some(r=>r.error)&&'pull requests'].filter(Boolean)
      if(queue.status.startsWith('Updating'))hint(bad.length?`Could not update ${bad.join(' and ')}. The rest is up to date`:'Usage, models and pull requests are up to date')
    })
    return
  }
  if(line==='/new'){
    if(!agent)return
    if(agent.chief)chief.clear()
    save();writeState()
    stopAgent(panels,agent);delete agent.session;delete agent.briefed;delete agent.carry;agent.lines=[]
    return say(`Fresh conversation in ${agent.id}`)
  }
  const older=/^\/resume(?: (\S+))?$/.exec(line)
  if(older){
    if(!agent)return fail('Every agent is closed. /open all brings them back')
    if(!older[1])return hint(chats.any(agent,new Set(open().filter(o=>o!==agent).map(o=>o.session)))?'Type /resume and a space to pick an older chat':`There are no older chats for ${agent.id}`)
    if(busy(agent))return fail(`${agent.id} is working. Stop it first`)
    writeState()
    const chat=chats.resume(agent,older[1])
    if(typeof chat==='string')return fail(chat)
    if(agent.chief&&!chat.same)app.later(`Buffet was closed and now runs in ${process.cwd()}. This conversation began in ${chat.project}. Use full paths, and rely on the current task list and agents, not the earlier ones.`)
    save()
    return say(`${agent.id} is back in ${chatName(chat.session)}: ${chat.title.slice(0,60)}`)
  }
  const repo=/^\/repo ([\w-]+\/[\w.-]+)$/.exec(line)
  if(repo){
    if(active)return say('Wait for the current goal to finish, or /stop first')
    config.repo=repo[1]
    switchQueue(queue,home,config.repo)
    saveConfig()
    watchPRs().catch(()=>{})
    return say(`Repo set to ${config.repo}. Use /build GOAL to start a team run`)
  }
  if(line.startsWith('/set ')){
    const {wrong,text,key}=change(line.slice(5))
    if(wrong)return fail(wrong)
    if(key){app.changed();record('You','info',text)}
    return hint(text)
  }
  if(line==='/settings reset'){
    const count=SETTINGS.filter(s=>changed(s.key)).length
    if(!count)return hint('Every setting is as it was at the start')
    if(!(Date.now()-queue.resetting<30000)){queue.resetting=Date.now();hint(`Put ${count} setting${count===1?'':'s'} back to normal? Enter does it, Esc leaves`);return line}
    queue.resetting=0;resetSettings();app.changed();record('You','info','reset every setting')
    return hint('Every setting is back to normal')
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
    if(!panel)return fail(`There is no panel called ${move[2]}`)
    if(move[1]==='close')return close(panel,!!move[3])
    if(panel.parent&&panels.get(panel.parent).closed)return fail(`Open ${panel.parent} first`)
    openPanel(panels,panel);delete panel.tucked;saveConfig()
    return hint(`Opened ${nameOf(panel)}`)
  }
  const bringing=/^\/bring(?: (\S+))?$/.exec(line)
  if(bringing){
    const p=bringing[1]?panels.get(findPanel(panels,bringing[1])):agent
    if(!p?.provider)return fail(`There is no agent called ${bringing[1]??'that'}`)
    if(!ownFolder(p))return hint(`${p.id} works in the main folder already`)
    if(p.proc||p.syncing)return hint(`${p.id} is still working. Its files are copied when it finishes`)
    hint(`Copying ${p.id}'s work over...`)
    deliver(p).then(({ok,note})=>hint(note??`${p.id} has nothing new to copy`)).catch(()=>{})
    return
  }
  const set=/^\/(model|effort|speed|job|folder)(?: (.*))?$/.exec(line)
  if(set){
    const {id,rest}=aim(set[2]??'',panels,agent?.id), p=panels.get(id)
    if(!p?.provider)return fail(`Say which agent, such as /${set[1]} B1`)
    if(set[1]==='job'){
      delete p.setup
      if(rest)p.job=rest.slice(0,60);else delete p.job
      saveConfig();record('You','info',`${id} job: ${rest||'none'}`)
      return hint(rest?`${id} is now: ${p.job}`:`${id} has no job label`)
    }
    if(set[1]==='effort'){
      const level=rest.toLowerCase()
      if(level!=='auto'&&!EFFORTS.includes(level))return fail(`Pick an effort: auto, ${EFFORTS.join(', ')}`)
      if(level==='auto')delete p.effort;else p.effort=level
      saveConfig();record('You','info',`${id} effort: ${level}`)
      hint(p.setup?`Now type a job for ${id}, or press Enter to skip`:`${id} uses ${level} effort from its next message`)
      return p.setup?`/job ${id} `:undefined
    }
    if(set[1]==='folder'){
      const kind=rest.toLowerCase()
      if(!['own','shared'].includes(kind))return fail('Pick a folder: own or shared')
      if((kind==='own')===ownFolder(p))return hint(`${id} already uses ${kind==='own'?'its own folder':'the main folder'}`)
      if(busy(p))return fail(`${id} is working. Stop it first to change its folder`)
      const change=()=>{p.folder=kind;saveConfig();record('You','info',`${id} folder: ${kind}`);hint(`${id} uses ${kind==='own'?'its own copy of the project':'the main folder'} from its next message`)}
      if(kind==='own')return change()
      return drop(p,false,`/bring ${id} copies it over first`).then(gone=>{if(gone){change();engine.unlock(p)}})
    }
    if(set[1]==='speed'){
      const speed=rest.toLowerCase()
      if(p.provider!=='openai')return fail(`Jcode cannot change the speed of Claude agents yet, only Codex ones`)
      if(speed!=='standard'&&!Object.hasOwn(SPEEDS,speed))return fail(`Pick a speed: standard, ${Object.keys(SPEEDS).join(', ')}`)
      if(speed==='standard')delete p.speed;else p.speed=speed
      saveConfig();record('You','info',`${id} speed: ${speed}`)
      return hint(`${id} runs at ${speed} speed from its next message${p.speed?'. This uses up Codex usage sooner':''}`)
    }
    const model=findModel(rest)
    if(!model)return fail(`No model called ${rest||'that'}. Type /model and a space to see them`)
    if(model.provider!==p.provider){
      if(p.shared)return hint(`${id} uses a shared grant, so it has to stay on ${usageName(p.provider)}`)
      if(busy(p))return fail(`${id} is working. Stop it first to move it to ${usageName(model.provider)} usage`)
      if(by==='Chief'&&Object.hasOwn(KEY_PROVIDERS,model.provider))return fail('Only the user can move an agent to an API key')
      // A conversation cannot move between providers.
      if(p.session)p.lines.push(`■ Now on ${model.name}. It starts fresh and does not remember the messages above`)
      delete p.session;delete p.briefed;delete p.seen;delete p.quota;delete p.speed
      p.provider=model.provider;usagePoll()
    }
    p.model=model.id;delete p.actual
    saveConfig();record('You','info',`${id} model: ${model.name}`)
    return hint(`${id} runs on ${model.name} and spends ${usageName(p.provider)} usage, from its next message${money(p.provider)}`)
  }
  const add=/^\/add(?: (.+))?$/.exec(line)
  if(add){
    const parts=(add[1]??'').split(' '), last=findPanel(panels,parts.at(-1)), named=last&&panels.get(last).provider
    const want=(named?parts.slice(0,-1):parts).join(' '), model=findModel(want), provider=providerOf(want)??model?.provider
    if(!provider)return fail('Pick a model: /add sonnet, /add sol. Type /add and a space to see them')
    // The Chief has no sub agents of its own, so the best place is an orchestrator on the same plan.
    const tops=orchestrators(panels).filter(p=>subsOf(panels,p.id).length<get('subs'))
    const parent=named?last:agent&&!agent.chief&&agent.tasked!=='Review'?agent.parent??agent.id:(tops.find(p=>p.provider===provider)??tops[0])?.id
    if(!parent)return fail('Say who it works for, such as /add sonnet B1')
    try{
      const sub=addSub(panels,parent,provider,undefined,{model:model?.id})
      if(by==='Chief'&&!['claude','openai'].includes(provider)){panels.delete(sub.id);return fail('Only the user can add agents that spend an API key')}
      sub.setup=!by
      saveConfig();usagePoll()
      say(`Added ${sub.id} on ${runsOn(sub)}. It works for ${parent} and spends ${usageName(provider)} usage${money(provider)}`)
      hint(`${queue.status}. Now pick its effort, or Esc to skip`)
      return `/effort ${sub.id} `
    }catch(error){return fail(`Could not add it: ${error.message}`)}
  }
  const remove=/^\/remove (\S+)( now)?$/.exec(line)
  if(remove){
    const id=findPanel(panels,remove[1])
    if(!panels.get(id)?.parent)return fail('Only sub agents can be removed, such as /remove A1.1')
    const p=panels.get(id)
    stopAgent(panels,p);hint(`Removing ${id}...`)
    return drop(p,!!remove[2],`/bring ${id} keeps it, /remove ${id} now deletes it`).then(gone=>{if(gone){engine.forget(id);saveConfig();say(`Removed ${id}`)}})
  }
  const stopping=/^\/stop (\S+)$/.exec(line)
  if(stopping&&panels.get(findPanel(panels,stopping[1]))?.room)return stopRoom(panels,room)?say('Stopped the team chat'):fail('The team chat is quiet')
  // The panel of a review only shows it. The review itself is part of the build.
  if(active&&(stopping?panels.get(findPanel(panels,stopping[1])):line==='/stop'&&agent)?.tasked==='Review'){active.abort();return say('Stopping build...')}
  if(stopping&&panels.get(findPanel(panels,stopping[1]))?.provider!=null){
    const p=panels.get(findPanel(panels,stopping[1]))
    if(!p.chief)return stopAgent(panels,p)?say(`Stopped ${p.id}`):fail(`${p.id} is not doing anything`)
    if(by)return fail('That would stop you')
  }else if(stopping)return fail(`There is no agent called ${stopping[1]}`)
  if(line==='/stop'||stopping){
    // Whoever writes in the team chat right now is not at work on anything else.
    if(!stopping&&room.talking&&room.speaker===agent?.id){stopRoom(panels,room);return say('Stopped the team chat')}
    if(stopping||agent?.chief){
      const agent=panels.get('Chief')
      chief.clear();const side=control.stopSide()
      if(stopAgent(panels,agent)||side)return say('Stopped the Chief. Tasks on the board go on. /pause holds them')
      const running=board.tasks.filter(t=>t.status==='running').map(t=>t.id)
      if(stopping&&!running.length)return fail('The Chief is not doing anything')
      if(running.length&&(stopping||!room.talking&&!active))return say(`The Chief is not doing anything. ${running.join(', ')} still running: /pause ${running[0]} stops it`)
    }
    if(agent&&!stopping&&room.speaker!==agent.id&&stopAgent(panels,agent))return say(`Stopped ${agent.id}`)
    if(stopRoom(panels,room))return say('Stopped the team chat')
    if(active){active.abort();return say('Stopping build...')}
    return say('Nothing is running')
  }
  if(line.startsWith('/share ')){
    queue.lines.push('Team grants only. Never share subscription logins.')
    return config.share.command(line).then(value=>{
      if(line.startsWith('/share give ')){
        queue.invite=value
        setTimeout(()=>delete queue.invite,30000).unref()
      }else say(String(value))
    }).catch(()=>{queue.failed=true;say('Sharing failed. The guide says what it needs')})
  }
  const revert=/^\/undo (\d+)$/.exec(line)
  if(line==='/key')return say('Public claim key: '+localKey(home).publicKey)
  const resume=line==='/reviews'
  const post=/^\/post (.+)$/.exec(line), remote=/^\/claim (\d{1,9})$/.exec(line), build=/^\/build (.+)$/.exec(line)
  const known=COMMANDS.find(c=>c.name===line.split(' ')[0])
  const [word,...request]=line.slice(1).split(' '), skill=!known&&skills().get(word.toLowerCase())
  if(skill){
    if(!agent)return fail('Every agent is closed. /open all brings them back')
    if(agent.tasked==='Review')return fail(`${agent.id} only shows a review. Write to another agent`)
    const text=skillPrompt(skill,request.join(' ').trim(),agent.chief)
    if(agent.chief)chief.tell(text,{show:`❯ ${line}`})
    else message(panels,agent,text,send).catch(()=>say(`${agent.id} could not take that message`))
    return hint(`${agent.id} is using the ${skill.name} skill`)
  }
  if(!resume&&!revert&&!post&&!remote&&!build){
    fail(known?`Use it like this: ${known.name} ${known.args}`:`Unknown command ${line.split(' ')[0]}. Type / to see commands`)
    // Back on the prompt line, because it may be a long message that starts with a path.
    return line
  }
  if(active)return say('A build is running. /stop cancels it')
  // The list says how many builds may still start, so without it none can.
  if(queue.blocked&&!revert)return fail('Builds are off, because the list of waiting pull requests could not be read')
  if(!config.repo)return say('Set a repo first: /repo OWNER/NAME')
  if(resume&&!queue.reviews?.size)return say('No reviews to resume in this session')
  if(revert&&!fs.existsSync(receipt(home,config.repo,revert[1])))return fail(`Buffet did not merge #${revert[1]} on this computer, so it cannot undo it`)
  // Builds need every account, so bring closed ones back.
  for(const a of config.accounts)if(panels.get(a.id).closed)openPanel(panels,panels.get(a.id))
  active=new AbortController()
  say(post?'Planning and posting tasks...':remote?`Claiming #${remote[1]}...`:resume?'Resuming reviews...':revert?`Reverting #${revert[1]}...`:`Planning: ${build[1]}`)
  queue.building=post?`Posting: ${post[1]}`:remote?`Task #${remote[1]}`:resume?'Reviews':revert?`Undo #${revert[1]}`:`Build: ${build[1]}`
  const launch=resume?resumeReviews:post?postGoal:remote?claimRemote:dispatch
  const work=revert?undo(home,config.repo,revert[1],active.signal):launch({finish:ctx=>drain(ctx,home),config,panels,home,goal:post?post[1]:build?.[1],n:remote&&Number(remote[1]),signal:active.signal})
  work
    .then(()=>{const text=post?'The tasks are posted':revert?`Reverted #${revert[1]}`:resume?'Reviews finished':'Build finished';say(text);alert({title:text,text:line})})
    .catch(error=>{
      const stopped=active.signal.aborted
      active.abort()
      if(stopped)return say('Stopped the build')
      const reason=String(error?.message||'error').split('\n')[0].replace(/[^\w .:#/-]/g,'').slice(0,80)
      say(`Stopped: ${reason}. Check jcode login, gh auth, budget and repo`)
      alert({title:'A build stopped',text:reason,urgent:true})
    })
    .finally(()=>{active=null;delete queue.building;watchPRs().catch(()=>{})})
}
import {refresh} from './usage.js'
import {color} from './render.js'
let logs
const low=new Set()
function warnPlans(){
  for(const p of panels.values())if(['claude','openai'].includes(p.provider)&&p.quota!=null){const text=planWarning(low,p.provider,p.quota);if(text)notify(text)}
}
async function usagePoll(){
  const usage=await refresh([...panels.values()].filter(p=>p.provider)).catch(()=>null)
  if(usage)for(const [provider,windows] of Object.entries(readWindows(usage)))if(windows.length)sample(forecast,provider,windows)
  for(const p of panels.values())if(['claude','openai'].includes(p.provider)&&p.quota!=null)mark(p.provider,'left',p.quota)
  warnPlans()
  return !!usage
}
if(wanted||process.stdin.isTTY && process.stdout.isTTY){
 logs=openLog(home)
 openStats(home)
 process.once('exit',()=>saveStats(true))
 setInterval(()=>{for(const p of panels.values())if(p.proc)mark(p.id,'busy',1);saveStats()},5000).unref()
 if(wanted)startDesktop(app,{submit,touch:phones.touch})
 else{process.stdin.on('data',phones.touch);startUI({config,home,panels,submit})}
 chats.warm()
 loadModels(undefined,error=>{if(error.code==='ENOENT')say('jcode is not installed or not on PATH, and agents need it. Install it, run "jcode login", then start Buffet again')}).catch(()=>{})
 keyStatus().then(auth=>{app.auth=auth;return app.loadKeys()}).catch(()=>{})
 for(const p of panels.values())if(p.provider&&ownFolder(p))waiting(p.id).then(left=>{p.waiting=left.length}).catch(()=>{})
 engine.pump()
 phones.resume()
 setInterval(engine.pump,5000).unref()
 // Wait for each check to end before the next, so a slow connection cannot stack them up. A new setting counts within a second.
 const every=(key,run)=>{
  let at=-Infinity, on=false
  const go=()=>{if(on||performance.now()-at<get(key)*1000)return;on=true;run().catch(()=>{}).finally(()=>{on=false;at=performance.now()})}
  go();setInterval(go,1000).unref()
 }
 every('usageEvery',usagePoll);every('prEvery',watchPRs)
}
else console.log('BUFFET |',...panels.keys())
