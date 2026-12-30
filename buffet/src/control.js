// The commands that steer the whole team: the task board, the Chief, swarms, merging, limits and pooling.
// `run` returns undefined for a command it does not know. The Chief uses the same commands as the user.
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {addSub,busy,failure,findPanel,message,openPanel,orchestrators,said,stopAgent,subsOf,usageName} from './team.js'
import {addTask,clearDone,findTask,pauseTask,removeTask,resumeTask,retry,setPriority,swap} from './board.js'
import {accuracy,overall,span} from './forecast.js'
import {mergeAnswers,race} from './merge.js'
import {own} from './chat.js'
import {KEY_PROVIDERS,findKeyProvider,keyStatus,limitOf,loginCommand,parseTokens} from './keys.js'
import {diffOf,removeFolder,deliver,waiting} from './folders.js'
import {findModel} from './models.js'
import {record} from './log.js'
import {get,set} from './settings.js'
export function newControl(app){
 const {panels,config,engine,hint,fail,save,chief}=app, {board,forecast}=engine
 const task=id=>{const t=findTask(board,id);if(!t)throw Error(`There is no task ${id}. /tasks shows them`);return t}
 const agent=id=>{const p=panels.get(findPanel(panels,id));if(!p?.provider)throw Error(`There is no agent called ${id}`);return p}
 // The Chief plans and does not take tasks.
 const worker=id=>{const p=agent(id);if(p.chief)throw Error('The Chief plans tasks but does not do them. Pick another agent');return p}
 // What the user asks of the Chief is answered in its panel, so that has to be on screen.
 const showChief=()=>{if(chief.panel.closed)openPanel(panels,chief.panel)}
 const done=text=>{save();engine.pump();return hint(text)}
 // Hidden agents that work on one question. They are not in the team, so nothing else can give them work.
 const helpers=new Set()
 const helper=(model,name)=>{const p={id:name,provider:model.provider,model:model.id,lines:[],helper:true};helpers.add(p);return p}
 // Up to `count` different models, big ones first, from the plans that have usage left.
 function lineup(count){
  const ctx=engine.context(), open=['claude','openai'].filter(p=>[...panels.values()].some(o=>o.provider===p&&o.quota!==0)&&(ctx.forecast[p]?.left??100)>get('lowPlan'))
  const wish={claude:['opus','sonnet','haiku'],openai:['sol','terra','luna']}, list=[]
  for(let k=0;k<3;k++)for(const p of open){const m=findModel(wish[p][k]);if(m&&m.provider===p)list.push(m)}
  return list.slice(0,count)
 }
 let side
 const alone=()=>{if(side)throw Error(`A ${side.name} is still running. /stop on the Chief ends it`)}
 // Text added during a turn of the Chief would count as its own words, commands included.
 const say=async text=>{while(busy(chief.panel))await delay(50);chief.panel.lines.push(text)}
 async function together(name,question,job){
  const mine=side={name,off:false}
  showChief()
  chief.panel.lines.push(`❯ /${name} ${question}`);chief.panel.syncing=`${name}: starting`
  const stage=text=>{if(side===mine){chief.panel.syncing=`${name}: ${text}`;chief.panel.started??=Date.now()}}
  chief.panel.started=Date.now()
  record('You','user',`/${name} ${question}`)
  try{await job(stage,()=>mine.off)}
  catch(error){chief.panel.lines.push(`✗ The ${name} did not work: ${String(error?.message??error).slice(0,160)}`)}
  finally{helpers.clear();side=null;chief.panel.syncing=null;save()}
 }
 function stopSide(){
  if(!side)return false
  side.off=true
  for(const p of [...helpers,...(side.team??[])])stopAgent(panels,p)
  chief.panel.lines.push(`■ stopped the ${side.name}`)
  return true
 }
 const list={
  chief:text=>{if(!text){app.focus?.('Chief');return}showChief();chief.tell(text);hint(busy(chief.panel)&&chief.queue.length?'Your message to the Chief is next in line':'')},
  // Optional words first: /task p1 large @B1 Fix the login
  task:text=>{
   const opts={};let rest=text+' '
   for(let m;(m=/^(?:p([1-5])|(small|medium|large)|@(\S+)) +/i.exec(rest));rest=rest.slice(m[0].length)){
    if(m[1])opts.priority=+m[1];else if(m[2])opts.size=m[2].toLowerCase();else{const p=worker(m[3]);if(p.closed)return fail(`${p.id} is closed. /open ${p.id} first`);opts.agent=p.id}
   }
   rest=rest.trim()
   if(!rest)return fail('Say what to do, such as /task p1 large Fix the login page')
   const t=addTask(board,{title:rest.length>60?rest.slice(0,59).replace(/(?<=^[^]{30,})\s+\S*$/,'')+'…':rest,text:rest,...opts})
   return done(`Added ${t.id}. ${board.paused?'The board is paused. /go starts it':opts.agent?`${opts.agent} does it${busy(panels.get(opts.agent))?' when it is free':''}`:'Buffet gives it to the best free agent'}`)
  },
  move:text=>{
   const [id,to]=text.split(/ +(?:to )?/i), t=task(id)
   if(!to)return fail('Say who should do it, such as /move E3 A1, or /move E3 auto')
   const p=/^(auto|any)$/i.test(to)?null:worker(to)
   if(p?.closed)return fail(`${p.id} is closed. /open ${p.id} first`)
   if(p&&t.status==='running'&&t.agent===p.id&&!t.halt&&t.moving===undefined){t.pinned=true;return hint(`${p.id} is already working on ${t.id}`)}
   engine.move(t,p?.id??null)
   // One that has failed starts over there. Otherwise nothing would happen.
   if(t.status==='failed')list.retry(t.id)
   record('You','info',`${t.id} to ${p?.id??'whoever is free'}`)
   return done(p?`${t.id} goes to ${p.id}${busy(p)?', when it is free':''}`:`Buffet picks who does ${t.id}`)
  },
  swap:text=>{
   const ids=text.split(/ +(?:and )?/i)
   if(ids.length!==2)return fail('Say which two tasks, such as /swap E3 E4')
   const [a,b]=ids.map(task)
   // The board cannot swap a task that runs. Then stop it and trade who does it and how soon.
   if(a!==b&&[a,b].some(t=>t.status==='running')&&[a,b].every(t=>t.status!=='done')){
    const was=[a,b].map(t=>[t.status==='running'||t.pinned?t.agent:null,t.priority])
    for(const [t,[to,n]] of [[a,was[1]],[b,was[0]]]){setPriority(board,t.id,n);engine.move(t,to??null)}
   }else swap(board,a.id,b.id)
   return done(`Swapped ${a.id} and ${b.id}`)
  },
  priority:text=>{const [id,n]=text.replace(/ +to +/i,' ').split(/ +/), t=task(id);setPriority(board,t.id,Number(String(n).replace(/^p/i,'')));return done(`${t.id} has priority ${t.priority}`)},
  pause:text=>{
   if(!text){board.paused=true;return done('The board is paused. Running tasks finish. /go starts it again')}
   const t=task(text)
   if(t.status==='running'){engine.pause(t);return done(`${t.id} is stopping. /go ${t.id} puts it back in line`)}
   pauseTask(board,t.id)
   return done(`Paused ${t.id}. /go ${t.id} puts it back in line`)
  },
  go:text=>{if(!text){board.paused=false;return done('The board is running')}const t=task(text);if(t.halt)engine.unpause(t);else resumeTask(board,t.id);return done(`${t.id} is back in line`)},
  retry:text=>{
   const t=retry(board,task(text).id)
   // The Chief hears how the whole goal ended once more.
   for(const o of board.tasks)if(t.swarm&&o.swarm===t.swarm)delete o.told
   return done(`${t.id} will run again`)
  },
  drop:text=>{
   const t=task(text), next=t.status==='done'?[]:board.tasks.filter(o=>o.after.includes(t.id)).map(o=>o.id)
   removeTask(board,t.id);engine.release(t)
   return done(`Removed ${t.id}${next.length?`. ${next.join(', ')} no longer wait${next.length>1?'':'s'} for it`:''}`)
  },
  clean:()=>{const n=clearDone(board);return done(`Cleared ${n} finished task${n===1?'':'s'}`)},
  slots:text=>{const wrong=set('slots',text);return wrong?fail(wrong):done(`Up to ${get('slots')} task${get('slots')===1?' runs':'s run'} at once`)},
  eta:()=>{const o=overall(board,forecast,engine.lanes());return hint(o.total?`${Math.round(o.pct)}% done, ${o.done} of ${o.total} tasks${o.stuck?`, ${o.stuck} failed or on hold`:''}${o.ms>0?`, about ${span(o.ms)} left${board.paused?' once the board runs again':''} (${span(o.low)} to ${span(o.high)}${accuracy(forecast)?'':', a rough guess until 3 tasks have finished'})`:''}`:'No tasks on the board. /task adds one, or tell the Chief what you want')},
  ask:(text,by)=>{
   const [id,...words]=text.split(' '), p=agent(id), said_=words.join(' ').trim()
   if(!said_)return fail('Say what to ask, such as /ask B1 How far are you?')
   if(p.closed)return fail(`${p.id} is closed`)
   if(p.tasked==='Review')return fail(`${p.id} only shows a review. Ask another agent`)
   if(by==='Chief'&&busy(p))return fail(`${p.id} is busy${p.task?` with ${p.task}`:''}. Ask again when it is free`)
   if(p.chief)return list.chief(said_)
   const from=p.lines.length
   message(panels,p,said_,by==='Chief'?Object.assign((...a)=>engine.send(...a),{before:engine.send.before}):engine.send).then(how=>{if(by==='Chief'&&how==='done')app.answered?.(p,said(p.lines.slice(from+1)))}).catch(()=>{})
   return hint(`Asked ${p.id}`)
  },
  all:text=>{
   const tops=orchestrators(panels)
   if(!text)return fail('Say what to tell them, such as /all Stop and commit nothing')
   for(const p of tops)message(panels,p,text,engine.send).catch(()=>{})
   return hint(`Sent to ${tops.map(p=>p.id).join(', ')||'nobody, every agent is closed'}`)
  },
  swarm:(text,by)=>{
   const m=/^(?:(\d+)(?: +|$))?([\s\S]*)$/.exec(text)
   if(!m[2])return fail('Say what the swarm should do, such as /swarm 4 Add tests for every module')
   const n=Math.min(8,Math.max(2,Number(m[1])||4))
   showChief()
   chief.tell(`${m[2]}\n\n[Buffet: this is a swarm of up to ${n} agents working at once, added just for this goal. Split it into up to ${n+2} tasks that can run side by side in different files, plus one last task that depends on the others and checks the whole. Leave "agent" out.]`,{show:`❯ /swarm ${n} ${m[2]}`,swarm:n,from:by==='Chief'?'Buffet':'You'})
   return hint(`The Chief is splitting that for ${n} agents`)
  },
  merge:text=>{
   alone()
   if(!text)return fail('Ask something, such as /merge Which database fits this app?')
   const models=lineup(3);if(models.length<2)return fail('Merging needs two models with usage left')
   together('merge',text,async(stage,cancelled)=>{
    const out=await mergeAnswers({question:text,agents:models.map(m=>helper(m,m.name)),judge:helper(models[0],`${models[0].name} (judge)`),send:engine.send,onStage:stage,cancelled})
    if(cancelled())return
    await say(own(out.text||'')||'✗ No model answered')
    if(out.ok)app.later(`The user ran /merge "${text.slice(0,300)}". Merged answer:\n${out.text.slice(0,3000)}`)
    app.notify('The merged answer is ready',{text,go:'chat:Chief'})
   }).catch(error=>hint(error.message))
   return hint(`Asking ${models.map(m=>m.name).join(', ')}. The answer appears in the Chief's panel`)
  },
  race:text=>{
   alone()
   if(!text)return fail('Say what to build, such as /race Make the search faster')
   const models=lineup(2);if(models.length<2)return fail('A race needs two models with usage left')
   const top=orchestrators(panels).find(p=>subsOf(panels,p.id).length+2<=get('subs'))
   if(!top)return fail('A race needs an open orchestrator with room for two more agents')
   const team=models.map(m=>Object.assign(addSub(panels,top.id,m.provider,undefined,{model:m.id,job:'Race',folder:'own'}),{tucked:true,temp:'race',tasked:'Race'}))
   together('race',text,async(stage,cancelled)=>{
    side.team=team
    try{
     const out=await race({task:text,agents:team,judge:helper(models[0],`${models[0].name} (judge)`),send:(p,t,o={})=>engine.send(p,t,{...o,hold:team.includes(p)}),diffOf:p=>diffOf(p.id),
      keep:p=>deliver(p),discard:async()=>{},onStage:stage,cancelled})
     // Say why when nobody could start, such as outside a git project.
     const why=out.ok?'':team.map(p=>failure(p.lines)).find(Boolean)??''
     if(!cancelled()){await say(out.text);if(why)chief.panel.lines.push(`✗ ${why}`);app.later(`The user ran /race "${text.slice(0,300)}". Result:\n${out.text.slice(0,2000)}`);app.notify('The race is over',{text,go:'chat:Chief'})}
     // Work that is nowhere else stays, with its agent on screen, so the user can decide.
     for(const p of team){
      // Ask the folder itself, and keep it when that is not possible.
      if(!(out.ok&&p.id!==out.winner)&&(await waiting(p.id).catch(()=>['?'])).length){delete p.tucked;continue}
      await p.ending;await removeFolder(p.id);engine.forget(p.id)
     }
    }finally{for(const p of team)delete p.tasked}
   }).catch(error=>hint(error.message))
   return hint(`${models.map(m=>m.name).join(' and ')} each build it. The better one is kept`)
  },
  pool:text=>{
   const on=text.toLowerCase()
   if(!['on','off'].includes(on)){const plans=Object.entries(engine.context().forecast).filter(([,r])=>r).map(([p,r])=>`${usageName(p)} ${Math.round(r.left)}% left`).join(', ');return hint(`Pooling is ${get('pool')?'on':'off'}${plans?`. ${plans}`:''}. /pool ${get('pool')?'off':'on'} changes it`)}
   config.pool=on==='on';record('You','info',`pooling ${on}`)
   return done(get('pool')?'Claude and Codex usage is pooled. An agent whose plan runs low moves to the other one':'Pooling is off. Agents stay on their own plan')
  },
  limit:text=>{
   const [,id,amount]=/^(\S+)\s+(.+)$/.exec(text.trim())??[]
   if(!id||!amount)return fail('Say who and how much, such as /limit B1.1 200k, /limit B1.1 off, or /limit B1.1 reset')
   const p=agent(id), reset=/^(reset|default)$/i.test(amount), n=reset?null:parseTokens(amount)
   if(n===undefined||Number.isNaN(n))return fail('Give a number of tokens a day, such as 200k or 1.5m, or off')
   config.limits??={}
   // Off is a choice of its own, so a limit for everyone in the settings does not come back.
   if(reset)delete config.limits[p.id];else config.limits[p.id]=n||Infinity
   record('You','info',`${p.id} limit: ${amount}`)
   const most=limitOf(p,config)
   return done(most?`${p.id} gets no new turns after ${most.toLocaleString('en-US')} tokens a day. A turn that is already running ${get('limitStops')?'stops there':'can go over'}`:`${p.id} has no token limit`)
  },
  addkey:text=>{
   const name=findKeyProvider(text)
   if(!name)return fail(`Pick a provider: /addkey ${Object.keys(KEY_PROVIDERS).slice(0,6).join(', ')} and more`)
   const {bin,args}=loginCommand(name), typed=[bin,...args].join(' ')
   // jcode asks for the key in its own window and stores it. Buffet never sees it.
   if(process.platform!=='win32')return hint(`Run ${typed} in another terminal, then type /keys`)
   spawn('cmd.exe',['/d','/c','start','Add a key','cmd','/k',bin,...args],{stdio:'ignore',windowsHide:false}).on('error',()=>hint(`Run this in another terminal: ${typed}`))
   return hint(`Paste your ${KEY_PROVIDERS[name].label} key in the window that opened. Then type /keys here`)
  },
  keys:async()=>{hint('Checking your keys...');app.auth=await keyStatus();await app.loadKeys();hint('Keys are listed under Usage. /addkey NAME adds one')},
  notify:text=>{const wrong=set('notify',text);if(wrong)return fail('Say /notify on or /notify off');save();return hint(config.notify?'Buffet beeps when the team finishes or needs you':'Beeps are off')},
  // Saved teams: the same sub agents again with one command.
  saveteam:text=>{
   if(!/^[\w-]{1,30}$/.test(text))return fail('Name the team, such as /saveteam website')
   const subs=[...panels.values()].filter(p=>p.parent&&!p.temp).map(({parent,provider,model,effort,speed,job,folder})=>({parent,provider,model,effort,speed,job,folder}))
   if(!subs.length)return fail('There are no sub agents to save')
   config.teams={...config.teams,[text]:subs};save()
   return hint(`Saved ${subs.length} sub agents as ${text}. /loadteam ${text} adds them again`)
  },
  loadteam:text=>{
   const subs=Object.hasOwn(config.teams??{},text)?config.teams[text]:null
   if(!Array.isArray(subs))return fail(`Saved teams: ${Object.keys(config.teams??{}).join(', ')||'none yet. /saveteam NAME makes one'}`)
   let added=[]
   for(const s of subs)try{added.push(addSub(panels,s.parent,s.provider,undefined,s).id)}catch{}
   return done(added.length?`Added ${added.join(', ')}`:'Could not add that team. Its orchestrators may be full or closed')
  }
 }
 const names=Object.keys(list)
 return {names,stopSide,helpers,run(line,by){
  const m=/^\/(\S+)\s*([\s\S]*)$/.exec(line)
  if(!m||!Object.hasOwn(list,m[1]))return undefined
  try{return {value:list[m[1]](m[2].trim(),by)}}catch(error){return {value:fail(error.message)}}
 }}
}
