// Buffet's own control over who works on what and whose usage it spends. jcode only runs the single turns.
// Tasks wait on the board. The engine gives each to the best free agent, follows it, and learns how long work takes.
import {addSub,busy,message,said,stopAgent,subsOf,talk,usageName} from './team.js'
import {addPlan,moveTask,findTask,ready,readSteps,removeTask} from './board.js'
import {guess,learn,runway} from './forecast.js'
import {choose,poolMove,strength} from './router.js'
import {limitOf,overLimit} from './keys.js'
import {findModel,modelName,runsOn} from './models.js'
import {ownFolder,removeFolder,waiting,work} from './folders.js'
import {record} from './log.js'
const PLANS=['claude','openai'], TRIES=2
export const today=(t=Date.now())=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
export function newEngine({panels,config,board,forecast,save=()=>{},poll=async()=>{},turn=work,notify=()=>{}}){
 const engine={board,forecast,record:{},goals:new Map()}
 const slots=()=>Math.min(16,Math.max(1,Number(config.slots)||4))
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
  if(overLimit(p,config)){
   if(opts.show!==null)p.lines.push(opts.show??`❯ ${text}`)
   p.lines.push(`✗ ${p.id} reached its limit of ${limitOf(p,config).toLocaleString('en-US')} tokens for today. /limit ${p.id} changes it`)
   record(p.id,'fail','Reached its token limit')
   return 1
  }
  const move=config.pool&&!p.shared&&poolMove(p,context())
  if(move)shift(p,move,move.why)
  if(p.carry&&!p.session)text=p.carry+text
  delete p.carry
 // Windows cannot start a program with more than about 32,000 characters.
 if(text.length>29000)text=`${text.slice(0,20000)}\n(cut short)\n${text.slice(-8000)}`
  const code=await turn(p,text,opts)
  save()
  return code
 }
 const prompt=t=>`[Task ${t.id} from the Buffet task board, priority ${t.priority} of 5]
Do only this task. Other agents work on this project too, so leave files outside the task alone. If it has more than one step, keep a to-do list with your todo tool and update it as you go, because Buffet shows the user your progress from it. Finish with a short report: what you did, what you checked, and anything unfinished.

${t.title}
${t.text}`.trim()
 async function run(t,p,why){
  const now=Date.now(), track={}
  Object.assign(t,{status:'running',agent:p.id,why,started:now,ended:undefined,steps:undefined,best:undefined,note:undefined,tries:t.tries+1})
  t.guess=guess(forecast,{size:t.size,kind:t.kind,model:p.model,effort:p.effort})
  p.tasked='Board';p.task=t.id;p.label=t.title;p.reported=false
  p.onTool=(name,input)=>{const s=readSteps(track,name,input);if(s){t.steps={done:s.done,total:s.total};t.note=s.current}}
  record(p.id,'task',`${t.id} ${t.title} (${why})`)
  const from=p.lines.length, before=p.today?.day===today()?{...p.today}:{tokensIn:0,tokensOut:0}, left=p.quota, provider=p.provider
  const others=()=>board.tasks.filter(o=>o.status==='running'&&panels.get(o.agent)?.provider===provider).length
  const crowd=others()
  let code
  try{
   code=await talk(panels,p,prompt(t),engine.send,{show:`❯ ${t.id}: ${t.title}`,by:'Board'})
   // The work clashed with someone else's. The next turn gets both versions, so let it settle that once.
   if(code===0&&p.waiting&&ownFolder(p))code=await talk(panels,p,`Your changes for ${t.id} clash with newer ones in the main folder. Sort that out so both sides' intent is kept, then report.`,engine.send,{show:`❯ ${t.id}: sort out the clash`,by:'Board'})
   if(code===0&&p.waiting){code=1;t.note='its files still clash with the main folder'}
  }catch(error){code=1;t.note=String(error?.message??error).slice(0,120)}
  const report=[said(p.lines.slice(from+1)),p.outcome].filter(Boolean).join('\n')
  delete p.tasked;delete p.task;delete p.onTool
  t.ended=Date.now();t.result=report.slice(-8000)
  const key=runsOn(p)
  for(const k of [p.id,key]){const r=engine.record[k]??={ok:0,failed:0};if(code!==-1)r[code===0?'ok':'failed']++}
  if(!board.tasks.includes(t)){}
  else if(code===0){delete t.moving;t.status='done';p.reported=true;if(t.steps)t.steps.done=t.steps.total}
  else if(t.moving!==undefined){const to=t.moving;delete t.moving;t.status='waiting';t.tries=0;moveTask(board,t.id,to)}
  else if(code===-1)t.status='paused'
  else{
   t.note??=p.lines.findLast(l=>l.startsWith('✗'))?.slice(2)??'it ended with an error'
   t.status=t.tries<TRIES&&!t.pinned?'waiting':'failed'
   if(t.status==='failed')notify(`${t.id} failed`)
  }
  // Old results leave the board by themselves, unless something still depends on them.
  const old=board.tasks.filter(o=>o.status==='done'&&!board.tasks.some(w=>w.status!=='done'&&w.after.includes(o.id)))
  for(const o of old.slice(0,Math.max(0,old.length-100)))removeTask(board,o.id)
  save()
  await poll()
  if(code===0){
   const used=k=>Math.max(0,(p.today?.[k]??0)-(before[k]??0))
   learn(forecast,{size:t.size,kind:t.kind,model:p.model,effort:p.effort,provider,ms:t.ended-t.started,tokensIn:used('tokensIn'),tokensOut:used('tokensOut'),ok:true,guess:t.guess.ms,
    ...left!=null&&p.quota!=null&&p.provider===provider&&left>=p.quota&&{cost:(left-p.quota)/Math.max(1,(crowd+others()+1)/2)}})
  }
  if(p.queued?.length)message(panels,p,'',engine.send)
  await settle(t)
  engine.pump()
 }
 // Give waiting tasks to free agents until every slot is used.
 engine.pump=()=>{
  if(board.paused)return
  const free=()=>slots()-board.tasks.filter(t=>t.status==='running').length
  for(const t of ready(board)){
   if(free()<1)return
   const pick=choose(t,panels,context())
   if(pick)run(t,pick.agent,pick.why).catch(error=>{t.status='failed';t.note=String(error?.message??error).slice(0,120);save()})
  }
 }
 // When the last task of a goal ends, whoever planned it hears about it.
 async function settle(t){
  const goal=t.swarm&&engine.goals.get(t.swarm)
  if(!goal||goal.told)return
  const mine=board.tasks.filter(o=>o.swarm===t.swarm)
  const stuck=o=>o.status==='waiting'&&o.after.some(id=>{const d=findTask(board,id);return !d||['failed','paused'].includes(d.status)||stuck(d)})
  if(mine.some(o=>o.status==='running'||o.status==='waiting'&&!stuck(o)))return
  goal.told=true
  if(goal.temp?.length)await dismiss(goal.temp)
  goal.done?.(mine)
 }
 // Swarm workers leave when the goal is over, unless they still hold work.
 async function dismiss(ids){
  for(const id of ids){
   const p=panels.get(id)
   if(!p||busy(p)||board.tasks.some(t=>t.agent===id&&t.pinned&&!['done','failed'].includes(t.status)))continue
   try{await p.ending;if((await waiting(id)).length){delete p.tucked;continue}await removeFolder(id)}catch{delete p.tucked;continue}
   panels.delete(id)
  }
  save()
 }
 engine.stopTask=t=>{const p=panels.get(t.agent);if(t.status==='running'&&p)stopAgent(panels,p)}
 engine.move=(t,to)=>{
  if(t.status!=='running'){moveTask(board,t.id,to);engine.pump();return}
  t.moving=to;engine.stopTask(t)
 }
 engine.plan=(items,extra,done)=>{
  let n=1;while(engine.goals.has(`G${n}`)||board.tasks.some(t=>t.swarm===`G${n}`))n++
  const id=`G${n}`, {tasks,errors}=addPlan(board,items,{...extra,swarm:id})
  if(tasks.length)engine.goals.set(id,{done})
  save()
  return {id,tasks,errors}
 }
 // Extra hands for one goal, on whichever plan has more left and in the size the tasks need.
 engine.recruit=(goal,tasks,count)=>{
  const tops=[...panels.values()].filter(p=>p.provider&&!p.parent&&!p.chief&&!p.closed), temp=[]
  if(!tops.length)return temp
  const ctx=context(), left=p=>ctx.forecast[p]?.left??[...panels.values()].find(o=>o.provider===p&&o.quota!=null)?.quota??50
  const plans=PLANS.filter(p=>left(p)>5&&[...panels.values()].some(o=>o.provider===p))
  const taken=Object.fromEntries(plans.map(p=>[p,0]))
  const wanted=tasks.toSorted((a,b)=>a.priority-b.priority)
  for(let k=0;k<count&&plans.length;k++){
   const plan=plans.toSorted((a,b)=>left(b)-12*taken[b]-(left(a)-12*taken[a]))[0], size=wanted[k%wanted.length]?.size??'medium'
   const family={claude:{small:'haiku',medium:'sonnet',large:'opus'},openai:{small:'luna',medium:'terra',large:'sol'}}[plan][size]
   const parent=tops.toSorted((a,b)=>(b.provider===plan)-(a.provider===plan)||subsOf(panels,a.id).length-subsOf(panels,b.id).length).find(o=>subsOf(panels,o.id).length<8)
   if(!parent)break
   const sub=addSub(panels,parent.id,plan,undefined,{model:findModel(family)?.id,job:`Swarm ${goal}`})
   sub.tucked=true;sub.temp=goal;taken[plan]++;temp.push(sub.id)
  }
  const g=engine.goals.get(goal);if(g)g.temp=temp
  save()
  return temp
 }
 engine.slots=slots
 engine.context=context
 engine.about=p=>`${modelName(p.model)||runsOn(p)}, ${strength(p.model,p.provider).name}, ${usageName(p.provider)}`
 return engine
}
