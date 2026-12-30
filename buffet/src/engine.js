// Buffet's own control over who works on what and whose usage it spends. jcode only runs the single turns.
// Tasks wait on the board. The engine gives each to the best free agent, follows it, and learns how long work takes.
import {addSub,busy,failure,message,orchestrators,said,stopAgent,subsOf,talk,usageName} from './team.js'
import {addPlan,moveTask,findTask,ready,readSteps,removeTask} from './board.js'
import {guess,learn,runway} from './forecast.js'
import {choose,poolMove,strength} from './router.js'
import {limitHit,overLimit,teamFull} from './keys.js'
import {ease} from './chat.js'
import {pausedFor} from './pace.js'
import {get,useSettings} from './settings.js'
import {findModel,modelName,runsOn} from './models.js'
import {ownFolder,removeFolder,setAside,waiting,work} from './folders.js'
import {record} from './log.js'
const PLANS=['claude','openai'], TRIES=2
export const today=(t=Date.now())=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function newEngine({panels,config,board,forecast,save=()=>{},poll=async()=>{},turn=work,notify=()=>{},alert=()=>{}}){
 useSettings(config)
 const engine={board,forecast,record:{}}
 let held=''
 // A swarm runs all of its agents at once, whatever the setting.
 const slots=()=>Math.min(16,Math.max(get('slots'),[...panels.values()].filter(p=>p.temp&&p.tucked&&p.temp!=='race').length))
 // The forecast follows the window that fills fastest. The hard stop is the fullest one, so count that too.
 const plan=(p,now)=>{
  const r=runway(forecast,p,now), quota=[...panels.values()].find(o=>o.provider===p&&!o.shared&&o.quota!=null)?.quota
  if(quota==null)return r
  return r?{...r,left:Math.min(r.left,quota)}:{left:quota,window:null,perHour:null,emptyAt:null,resetsAt:null,lasts:'learning'}
 }
 const context=(now=Date.now())=>({forecast:Object.fromEntries(PLANS.map(p=>[p,plan(p,now)])),record:engine.record,
  busy,limited:p=>overLimit(p,config,now)})
 // Move an agent to the other plan. Its chat cannot move, so it gets the end of it to read.
 function shift(p,{provider,family},why){
  const model=findModel(family), old=runsOn(p)
  if(model?.provider!==provider)return false
  const chat=said(p.lines.slice(-60)).slice(-5000)
  p.provider=provider;p.model=model.id
  for(const k of ['session','briefed','seen','quota','speed','actual'])delete p[k]
  const next=[...panels.values()].find(o=>o.provider===provider&&o.quota!=null);if(next)p.quota=next.quota
  if(chat)p.carry=`[You are taking over from ${old}, which ran low on usage. The end of its conversation, for reference only:]\n${chat}\n[End of the earlier conversation]\n\n`
  p.lines.push(`■ Pool: moved from ${old} to ${model.name}. ${why}`)
  record(p.id,'info',`Pool moved it to ${model.name}: ${why}`)
  save()
  return true
 }
 // Every turn of every agent goes through here, so limits and pooling hold no matter who asked for it.
 engine.send=async(p,text,opts={})=>{
  const show=()=>{if(opts.show!==null)p.lines.push(opts.show??`❯ ${text}`);opts={...opts,show:null}}
  const over=()=>{
   const why=limitHit(p,config)
   if(why){show();p.lines.push(`✗ ${why}`);record(p.id,'fail',why)}
   return why
  }
  if(over())return 2
  engine.send.before(p)
  if(pausedFor(p)){
   show();p.halt=false;p.started=Date.now()
   if(!await ease(p))return -1
   // The others may have used up the day meanwhile.
   if(over())return 2
  }
  if(p.carry&&!p.session)text=p.carry+text
  // Windows cannot start a program with more than about 32,000 characters, and quotes count twice.
  const long=t=>t.length+(t.match(/["\\]/g)?.length??0)>29000, whole=text
  for(let n=20000;long(text)&&n>0;n-=2000)text=`${whole.slice(0,n)}\n(cut short)\n${whole.slice(-n*.4)}`
  // Asked after every model request. Saving then keeps the count for the day right when Buffet closes in the middle of a turn.
  const code=await turn(p,text,{...opts,full:p=>{save();return get('limitStops')?limitHit(p,config):null}})
  // Without a session nobody has read it yet.
  if(p.session)delete p.carry
  save()
  return code
 }
 engine.send.before=p=>{
  const move=get('pool')&&!p.shared&&poolMove(p,context())
  if(move)shift(p,move,move.why)
 }
 // The unfinished files of a task that someone else does now, or that nobody does any more, leave its agent's folder.
 engine.release=async t=>{
  const p=panels.get(t.held)
  delete t.held
  if(!p?.waiting||busy(p))return
  p.locked=true
  try{
   const file=await setAside(p.id,`${t.id}-${p.id}`)
   if(file)p.lines.push(`■ Its unfinished work on ${t.id} was set aside in ${file}`)
   p.waiting=0
  }catch(error){record(p.id,'fail',`Could not set its work on ${t.id} aside: ${error?.message}`)}
  finally{unlock(p);engine.pump()}
 }
 const unlock=engine.unlock=p=>{delete p.locked;if(p.queued?.length)message(panels,p,'',engine.send).catch(()=>{})}
 // How many tasks can really run at once: each agent does one at a time.
 engine.lanes=()=>Math.max(1,Math.min(slots(),[...panels.values()].filter(p=>p.provider&&!p.chief&&!p.closed&&p.tasked!=='Review').length))
 engine.forget=id=>{panels.delete(id);if(config.limits)delete config.limits[id]}
 const prompt=t=>`[Task ${t.id} from the Buffet task board, priority ${t.priority} of 5]
Do only this task. Other agents work on this project too, so leave files outside the task alone. If it has more than one step, keep a to-do list with your todo tool and update it as you go, because Buffet shows the user your progress from it. Finish with a short report: what you did, what you checked, and anything unfinished.

${t.title}
${t.text}`.trim()
 async function run(t,p,why){
  const now=Date.now(), track={}
  Object.assign(t,{status:'running',agent:p.id,why,started:now,ended:undefined,steps:undefined,best:undefined,note:undefined,tries:t.tries+1})
  t.guess=guess(forecast,{size:t.size,kind:t.kind,model:p.model,effort:p.effort})
  if(t.held&&t.held!==p.id)engine.release(t)
  if(ownFolder(p))t.held=p.id
  p.tasked='Board';p.task=t.id;p.label=t.title;p.reported=false
  p.onTool=(name,input)=>{const s=readSteps(track,name,input);if(s){t.steps={done:s.done,total:s.total};t.note=s.current}}
  // Waiting for the speed limit is not work, so the progress and what Buffet learns leave it out.
  p.onWait=ms=>{t.started+=ms;if(t.bestOf!=null)t.bestOf+=ms}
  record(p.id,'task',`${t.id} ${t.title} (${why})`)
  const from=p.lines.length, before=p.today?.day===today()?{...p.today}:{tokensIn:0,tokensOut:0}, provider=p.provider
  // One that is stopped while its files are copied has only finished when all of them arrived.
  const turn=async(text,show)=>{const mine=(p.run??0)+1, code=await talk(panels,p,text,engine.send,{show,by:'Board'});return p.run!==mine&&(code!==0||p.waiting)?-1:code}
  let code, reason
  try{
   code=await turn(prompt(t),`❯ ${t.id}: ${t.title}`)
   // The work clashed with someone else's. The next turn gets both versions, so let it settle that once.
   if(code===0&&p.waiting&&ownFolder(p))code=await turn(`Your changes for ${t.id} clash with newer ones in the main folder. Sort that out so both sides' intent is kept, then report.`,`❯ ${t.id}: sort out the clash`)
   // Doing the whole task again would not settle that.
   if(code===0&&p.waiting&&ownFolder(p)){code=1;t.tries=TRIES;reason=`its files still clash with the main folder. They are safe with ${p.id}`}
  }catch(error){code=1;reason=String(error?.message??error).slice(0,120)}
  const report=[said(p.lines.slice(from+1)),p.outcome].filter(Boolean).join('\n')
  delete p.tasked;delete p.task;delete p.onTool;delete p.onWait
  t.ended=Date.now();t.result=report.slice(-8000)
  const key=runsOn(p)
  for(const k of [p.id,key]){const r=engine.record[k]??={ok:0,failed:0};if(code!==-1&&code!==2)r[code===0?'ok':'failed']++}
  if(!board.tasks.includes(t)){}
  else if(code===0){delete t.moving;delete t.held;t.status='done';p.reported=true;if(t.steps)t.steps.done=t.steps.total;if(!t.swarm)alert({title:`${t.id} is done`,text:t.title,go:`task:${t.id}`})}
  else if(t.moving!==undefined){const to=t.moving;delete t.moving;t.status=t.halt?'paused':'waiting';t.tries=0;moveTask(board,t.id,to)}
  // A stop is no try either.
  else if(code===-1){t.status='paused';t.tries--}
  // At the limit for the day. It goes on when there is room again, and this was no try.
  else if(code===2){t.status='waiting';t.tries--}
  else{
   t.note=reason??failure(p.lines.slice(from))??'it ended with an error'
   t.status=t.tries<TRIES&&!t.pinned?'waiting':'failed'
   if(t.status==='failed')notify(`${t.id} failed`,{text:`${t.title}. ${t.note}`,go:`task:${t.id}`,urgent:true})
  }
  // Only what is over has an end and a result.
  if(!['done','failed'].includes(t.status)){delete t.ended;delete t.result}
  delete t.halt
  // Old results leave the board by themselves, unless something still depends on them.
  const old=board.tasks.filter(o=>o.status==='done'&&(!o.swarm||o.told)&&!board.tasks.some(w=>w.status!=='done'&&w.after.includes(o.id)))
  for(const o of old.slice(0,Math.max(0,old.length-100)))removeTask(board,o.id)
  save()
  await poll()
  if(code===0){
   const used=k=>Math.max(0,(p.today?.[k]??0)-(before[k]??0))
   learn(forecast,{size:t.size,kind:t.kind,model:p.model,effort:p.effort,provider,ms:t.ended-t.started,tokensIn:used('tokensIn'),tokensOut:used('tokensOut'),ok:true,guess:t.guess.ms})
  }
  if(p.queued?.length)message(panels,p,'',engine.send)
  engine.pump()
 }
 // Give waiting tasks to free agents until every slot is used.
 engine.pump=()=>{
  sweep()
  if(board.paused)return
  settle()
  const free=()=>slots()-board.tasks.filter(t=>t.status==='running').length, next=ready(board)
  // An agent with nothing left on its plan would never be picked, so move it first.
  if(get('pool')&&next.length)for(const p of panels.values())if(p.provider&&!p.chief&&!p.closed&&p.quota===0&&!busy(p))engine.send.before(p)
  for(const t of next){
   if(free()<1)return
   if(t.pinned&&(!panels.has(t.agent)||panels.get(t.agent).closed)){record('Buffet','info',`${t.agent} is not there, so Buffet picks who does ${t.id}`);moveTask(board,t.id,null)}
   // Files left from one task must not end up in the next, so only that task may go on there.
   const ctx={...context(),busy:p=>busy(p)||p.waiting>0&&t.held!==p.id}
   const pick=(!t.pinned&&panels.has(t.held)&&choose({...t,pinned:true,agent:t.held},panels,ctx))||choose(t,panels,ctx)
   // Say why a task you gave to one agent does not start. Otherwise it looks like nothing happens.
   const mine=!pick&&t.pinned&&panels.get(t.agent), other=mine&&board.tasks.find(o=>o.held===mine.id&&!['done','failed'].includes(o.status))
   // That one goes to someone else, so its files leave now. Two swapped tasks would wait for each other for good.
   if(other?.pinned&&other.agent!==mine.id&&!busy(mine))engine.release(other)
   const idle=!pick&&!mine&&![...panels.values()].some(p=>p.provider&&!p.chief&&!p.closed&&busy(p))
   t.note=!pick&&teamFull()?'team limit for today reached':mine?.waiting>0&&t.held!==mine.id?other?`after ${other.id} on ${mine.id}`:`needs /bring ${mine.id}`
    :mine&&overLimit(mine,config)?`${mine.id} is at its limit`:mine?.quota===0?`${mine.id} is out of usage`:idle?'no agent can take it':undefined
   if(pick)run(t,pick.agent,pick.why).catch(error=>{t.status='failed';t.note=String(error?.message??error).slice(0,120);save()})
  }
  // Nothing runs and nothing can start until the user does something.
  const stuck=!board.tasks.some(t=>t.status==='running')&&next.find(t=>t.status==='waiting'&&t.note), why=stuck?`${stuck.id} cannot start: ${stuck.note}`:''
  if(why&&why!==held)alert({title:'The team is stuck',text:why,go:`task:${stuck.id}`,urgent:true,key:why})
  held=why
 }
 // A goal is over when none of its tasks can still run. Then whoever planned it hears the results.
 function settle(){
  const known=new Map(), look=t=>t.status==='waiting'&&t.after.some(id=>{const d=findTask(board,id);return d&&(d.status==='failed'||stuck(d))})
  const stuck=t=>{if(!known.has(t))known.set(t,look(t));return known.get(t)}
  // After /drop or /retry a goal that was over can go on. How it ends is news once more.
  for(const t of board.tasks)if(t.told&&t.status==='waiting'&&!stuck(t))for(const o of board.tasks)if(o.swarm===t.swarm)delete o.told
  for(const goal of new Set(board.tasks.filter(t=>t.swarm&&!t.told).map(t=>t.swarm))){
   const mine=board.tasks.filter(t=>t.swarm===goal)
   if(mine.some(t=>['running','paused'].includes(t.status)||t.status==='waiting'&&!stuck(t)))continue
   for(const t of mine)t.told=true
   save();sweep()
   engine.over?.(mine)
  }
 }
 // Extra agents leave when their goal or race is over, also one from before a restart. With work left they show up instead.
 async function sweep(){
  const gone=[...panels.values()].filter(p=>p.temp&&p.tucked&&!busy(p)&&!board.tasks.some(t=>t.swarm===p.temp&&!t.told))
  // Removing them takes a while, and none may get new work meanwhile.
  for(const p of gone)p.locked=true
  for(const p of gone){
   try{await p.ending;if(!(await waiting(p.id)).length){await removeFolder(p.id);engine.forget(p.id);save();continue}}catch{}
   delete p.tucked;unlock(p);save()
  }
 }
 engine.stopTask=t=>{
  const p=panels.get(t.agent)
  if(t.status!=='running'||!p)return
  if(p.syncing?.startsWith('copying'))throw Error(`${t.id} is finished and its files are being copied right now`)
  // Messages from the user wait there too, and they still count.
  const next=p.queued;stopAgent(panels,p);p.queued=next
 }
 // An agent takes a few seconds to stop. A task that is moved meanwhile stays paused, and /go takes the pause back.
 engine.pause=t=>{engine.stopTask(t);t.halt=true}
 engine.unpause=t=>{delete t.halt;if(t.moving===undefined)t.moving=t.pinned?t.agent:null}
 engine.move=(t,to)=>{
  if(t.status!=='running'){moveTask(board,t.id,to);engine.pump();return}
  engine.stopTask(t);t.moving=to
 }
 engine.plan=(items,extra)=>{
  let n=1;while(board.tasks.some(t=>t.swarm===`G${n}`)||[...panels.values()].some(p=>p.temp===`G${n}`))n++
  const id=`G${n}`, {tasks,errors}=addPlan(board,items,{...extra,swarm:id})
  save()
  return {id,tasks,errors}
 }
 // Extra hands for one goal, on whichever plan has more left and in the size the tasks need.
 engine.recruit=(goal,tasks,count)=>{
  const tops=orchestrators(panels), temp=[]
  if(!tops.length)return temp
  const ctx=context(), left=p=>ctx.forecast[p]?.left??[...panels.values()].find(o=>o.provider===p&&o.quota!=null)?.quota??50
  const plans=PLANS.filter(p=>left(p)>get('lowPlan')&&[...panels.values()].some(o=>o.provider===p))
  const taken=Object.fromEntries(plans.map(p=>[p,0]))
  const wanted=tasks.toSorted((a,b)=>a.priority-b.priority)
  for(let k=0;k<count&&plans.length;k++){
   const plan=plans.toSorted((a,b)=>left(b)-12*taken[b]-(left(a)-12*taken[a]))[0], size=wanted[k%wanted.length]?.size??'medium'
   const family={claude:{small:'haiku',medium:'sonnet',large:'opus'},openai:{small:'luna',medium:'terra',large:'sol'}}[plan][size]
   const parent=tops.toSorted((a,b)=>(b.provider===plan)-(a.provider===plan)||subsOf(panels,a.id).length-subsOf(panels,b.id).length).find(o=>subsOf(panels,o.id).length<get('subs'))
   if(!parent)break
   const sub=addSub(panels,parent.id,plan,undefined,{model:findModel(family)?.id,job:`Swarm ${goal}`})
   sub.tucked=true;sub.temp=goal;taken[plan]++;temp.push(sub.id)
  }
  save()
  return temp
 }
 engine.slots=slots
 engine.context=context
 engine.about=p=>`${modelName(p.model)||runsOn(p)}, ${strength(p.model,p.provider).name}, ${usageName(p.provider)}`
 return engine
}
