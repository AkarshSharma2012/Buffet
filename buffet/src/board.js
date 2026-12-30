// The task board: what is to be done, in which order and by whom. Pure state, so nothing here starts an agent.
// The board is saved to disk and agents write plans for it, so both are read as untrusted.
import {color,tint,size,fit} from './render.js'
import {get} from './settings.js'
const OPEN=200, TITLE=120, TEXT=20000
const SIZES=['small','medium','large'], KINDS=['code','design','research','test','review','write','other']
const STATUSES=['waiting','running','done','failed','paused']
const flat=(value,most)=>typeof value==='string'?[...value.slice(0,most*8).replace(/[\x00-\x1f\x7f-\x9f\s]+/g,' ').trim().slice(0,most*2)].slice(0,most).join('').trim():''
// A NUL would stop the agent's process from starting.
const body=value=>typeof value==='string'?value.replace(/\0/g,'').trim():''
const pickOf=(list,value,other)=>{const v=typeof value==='string'?value.trim().toLowerCase():'';return list.includes(v)?v:other}
const numeric=value=>typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN
const clampPriority=value=>{const n=numeric(value);return Number.isNaN(n)?get('priority'):Math.min(5,Math.max(1,Math.round(n)))}
const agentOf=value=>typeof value==='string'&&/^[a-z]{1,3}\d{1,3}(\.\d{1,3})?$/i.test(value.trim())?value.trim().toUpperCase():undefined
const listOf=value=>value==null||value===''?[]:Array.isArray(value)?value:[value]
const number=id=>Number(id.slice(1))
const isTime=value=>Number.isFinite(value)&&value>=0

export function findTask(board,id){
 const n=/^\s*e?(\d{1,9})\s*$/i.exec(String(id))?.[1]
 return n&&board.tasks.find(t=>t.id===`E${Number(n)}`)||undefined
}
function need(board,id){
 const task=findTask(board,id)
 if(!task)throw Error(`There is no task ${flat(String(id),20)}`)
 return task
}
const refuse=(task,what)=>{if(task.status==='running')throw Error(`${task.id} is running. Stop it before you ${what}`)}
const open=board=>board.tasks.filter(t=>t.status!=='done').length
// Whether `id` waits for `target`, directly or through other tasks.
function waitsFor(byId,id,target){
 const seen=new Set(), next=[id]
 while(next.length){
  const at=next.pop()
  if(at===target)return true
  if(!seen.has(at)){seen.add(at);next.push(...byId.get(at)?.after??[])}
 }
 return false
}
const index=board=>new Map(board.tasks.map(t=>[t.id,t]))
const deps=(board,after)=>[...new Set(listOf(after).map(id=>need(board,id).id))]

export function newBoard(saved,now=Date.now()){
 const board={tasks:[],next:1,paused:saved?.paused===true,...isTime(saved?.since)&&{since:saved.since}}, wanted=new Map(), byId=new Map()
 for(const s of Array.isArray(saved?.tasks)?saved.tasks:[]){
  const id=typeof s?.id==='string'&&/^E[1-9]\d{0,8}$/.test(s.id)?s.id:null, title=flat(s?.title,TITLE), text=body(s?.text)||title
  if(!id||!title||byId.has(id)||text.length>TEXT||!STATUSES.includes(s.status))continue
  // Its agent process ended with the last session, so the work starts over.
  // A pause or a move that was still waiting for the agent to stop counts all the same.
  const status=s.status==='running'?s.halt===true?'paused':'waiting':s.status, to=s.status==='running'&&s.moving!==undefined, agent=agentOf(to?s.moving:s.agent), pinned=!!agent&&(to||s.pinned===true), steps=s.steps, guess=s.guess
  const task={id,title,text,priority:clampPriority(s.priority),size:pickOf(SIZES,s.size,'medium'),kind:pickOf(KINDS,s.kind,'other'),after:[],status,
   ...agent&&(pinned||status!=='waiting')&&{agent},...pinned&&{pinned},...s.told===true&&{told:true},...agentOf(s.held)&&{held:agentOf(s.held)},
   added:isTime(s.added)?s.added:now,tries:Number.isSafeInteger(s.tries)&&s.tries>0?s.tries-(s.status==='running'):0}
  for(const [key,most] of [['swarm',20],['note',500],...task.agent?[['why',200]]:[]]){const v=flat(s[key],most);if(v)task[key]=v}
  if(body(s.result))task.result=body(s.result).slice(0,TEXT)
  if(['done','failed'].includes(status)){
   for(const key of ['started','ended'])if(isTime(s[key]))task[key]=s[key]
   if(Number.isSafeInteger(steps?.total)&&steps.total>0&&Number.isSafeInteger(steps.done)&&steps.done>=0)task.steps={done:Math.min(steps.done,steps.total),total:steps.total}
  }
  if(['ms','low','high'].every(k=>isTime(guess?.[k])))task.guess={ms:guess.ms,low:guess.low,high:guess.high}
  board.tasks.push(task);byId.set(id,task);wanted.set(id,listOf(s.after))
 }
 // A hand-edited file can hold a loop, and nothing in a loop could ever start.
 for(const task of board.tasks)for(const id of new Set(wanted.get(task.id)))if(byId.has(id)&&!waitsFor(byId,id,task.id))task.after.push(id)
 board.next=Math.max(Number.isSafeInteger(saved?.next)&&saved.next>0&&saved.next<1e9?saved.next:1,...board.tasks.map(t=>number(t.id)+1))
 return board
}
export function addTask(board,{title,text,priority,size,kind,after,agent,swarm}={},now=Date.now()){
 const words=body(text), name=flat(title,TITLE)||flat(words,TITLE)
 if(!name)throw Error('Say what the task is')
 if(words.length>TEXT)throw Error(`The task is too long. Keep it under ${TEXT} characters, or put the details in a file`)
 if(open(board)>=OPEN)throw Error(`The board is full at ${OPEN} open tasks. Finish or remove some first`)
 const who=agentOf(agent)
 if(agent!=null&&agent!==''&&!who)throw Error(`There is no agent called ${flat(String(agent),20)}`)
 const wait=deps(board,after), group=flat(swarm,20)
 const task={id:`E${board.next}`,title:name,text:words||name,priority:clampPriority(priority),size:pickOf(SIZES,size,get('size')),kind:pickOf(KINDS,kind,'other'),
  after:wait,status:'waiting',...who&&{agent:who,pinned:true},...group&&{swarm:group},added:now,tries:0}
 // With nothing else open this starts a new job, so progress counts from here.
 if(!board.tasks.some(t=>['waiting','running','paused'].includes(t.status)))board.since=now
 board.next++
 board.tasks.push(task)
 return task
}
const unpin=task=>{delete task.agent;delete task.pinned;delete task.why}
export function moveTask(board,id,agentId){
 const task=need(board,id)
 refuse(task,'move it')
 if(task.status==='done')throw Error(`${task.id} is already done`)
 if(agentId==null){unpin(task);return task}
 const agent=agentOf(agentId)
 if(!agent)throw Error(`There is no agent called ${flat(String(agentId),20)}`)
 unpin(task)
 return Object.assign(task,{agent,pinned:true})
}
export function setPriority(board,id,priority){
 const task=need(board,id), n=numeric(priority)
 if(!Number.isInteger(n)||n<1||n>5)throw Error('Priority goes from 1, the most urgent, to 5')
 task.priority=n
 return task
}
export function swap(board,idA,idB){
 const a=need(board,idA), b=need(board,idB)
 if(a===b)throw Error('Choose two different tasks to swap')
 for(const t of [a,b]){
  refuse(t,'swap it')
  if(t.status==='done')throw Error(`${t.id} is already done`)
 }
 const was=[a,b].map(({agent,pinned,why,priority})=>({priority,...agent&&{agent},...pinned&&{pinned},...why&&{why}}))
 for(const [t,other] of [[a,was[1]],[b,was[0]]]){unpin(t);Object.assign(t,other)}
 return [a,b]
}
export function editTask(board,id,{title,text,size,kind,after}={}){
 const task=need(board,id), change={}
 // The agent already has the old words, so a change now would be lost without a sign.
 if(text!==undefined||after!==undefined){
  refuse(task,'change it')
  if(task.status==='done')throw Error(`${task.id} is already done. Retry it or add a new task`)
 }
 if(title!==undefined&&!(change.title=flat(title,TITLE)))throw Error('The title cannot be empty')
 if(text!==undefined&&!(change.text=body(text)))throw Error('The task cannot be empty')
 if(change.text?.length>TEXT)throw Error(`The task is too long. Keep it under ${TEXT} characters, or put the details in a file`)
 if(size!==undefined&&!(change.size=pickOf(SIZES,size)))throw Error('Size is small, medium or large')
 if(kind!==undefined&&!(change.kind=pickOf(KINDS,kind)))throw Error(`Kind is one of ${KINDS.join(', ')}`)
 if(after!==undefined){
  change.after=deps(board,after)
  const byId=index(board), loop=change.after.find(d=>waitsFor(byId,d,task.id))
  if(loop===task.id)throw Error(`${task.id} cannot wait for itself`)
  if(loop)throw Error(`${loop} already waits for ${task.id}`)
 }
 return Object.assign(task,change)
}
export function removeTask(board,id){
 const task=need(board,id)
 refuse(task,'remove it')
 board.tasks=board.tasks.filter(t=>t!==task)
 for(const t of board.tasks)t.after=t.after.filter(d=>d!==task.id)
 return task
}
export function retry(board,id){
 const task=need(board,id)
 refuse(task,'retry it')
 if(!['failed','done'].includes(task.status))throw Error(`${task.id} has not run yet`)
 // `best` is the highest percent shown so far. A new attempt starts from nothing.
 for(const key of ['started','ended','steps','best','result','note'])delete task[key]
 if(!task.pinned)unpin(task)
 task.status='waiting'
 return task
}
export function pauseTask(board,id){
 const task=need(board,id)
 refuse(task,'pause it')
 if(!['waiting','paused'].includes(task.status))throw Error(`${task.id} has already ${task.status==='done'?'finished':'failed'}`)
 task.status='paused'
 return task
}
export function resumeTask(board,id){
 const task=need(board,id)
 if(task.status!=='paused')throw Error(`${task.id} is not paused`)
 task.status='waiting'
 return task
}
export function clearDone(board){
 // Results the Chief has not heard about yet stay.
 const gone=new Set(board.tasks.filter(t=>t.status==='done'&&(!t.swarm||t.told)).map(t=>t.id))
 board.tasks=board.tasks.filter(t=>!gone.has(t.id))
 for(const t of board.tasks)t.after=t.after.filter(d=>!gone.has(d))
 return gone.size
}
const holding=(byId,task)=>(task.after??[]).filter(id=>byId.has(id)&&byId.get(id).status!=='done')
export const blockedBy=(board,task)=>holding(index(board),task)
const byAge=(a,b)=>a.priority-b.priority||a.added-b.added||number(a.id)-number(b.id)
export function ready(board){
 const byId=index(board), next=new Map()
 for(const t of board.tasks)if(t.status!=='done')for(const id of t.after)next.set(id,[...next.get(id)??[],t.id])
 const count=id=>{
  const seen=new Set(), left=[...next.get(id)??[]]
  while(left.length){const at=left.pop();if(!seen.has(at)){seen.add(at);left.push(...next.get(at)??[])}}
  return seen.size
 }
 return board.tasks.filter(t=>t.status==='waiting'&&!holding(byId,t).length).map(t=>[t,count(t.id)])
  .sort(([a,x],[b,y])=>a.priority-b.priority||y-x||byAge(a,b)).map(([t])=>t)
}

// Every block of JSON that begins with `start`, and the text without them. A block ends at the first fence where its JSON is whole,
// because a task can have fences in its own text. One that is wrong ends at a fence that starts or ends its line.
export function blocks(text,start){
 const found=[]
 let rest='', left=String(text??'')
 for(let m;m=start.exec(left);){
  const body=left.slice(m.index+m[0].length), whole=[...body.matchAll(/```/g)].find(f=>{try{JSON.parse(body.slice(0,f.index));return true}catch{return false}})
  const end=whole??/^[^\S\n]*```|```[^\S\n]*$/m.exec(body)
  if(!end)break
  found.push(body.slice(0,end.index));rest+=left.slice(0,m.index);left=body.slice(end.index+end[0].length)
 }
 return {found,rest:rest+left}
}
export function parsePlan(text){
 const items=[], errors=[]
 const {found,rest}=blocks(text,/^[^\S\n]*```tasks[^\S\n]*\n/m)
 for(const json of found){
  let list
  try{list=JSON.parse(json)}catch{errors.push('The tasks block was not valid JSON.');continue}
  for(const item of listOf(list)){
   const title=flat(item?.title,TITLE), task=body(item?.task)
   if(!task){errors.push(`The task ${title?`"${title}"`:'without a title'} was empty.`);continue}
   const word=v=>typeof v==='string'||typeof v==='number'?flat(String(v),60):'', ref=word(item.ref), after=listOf(item.after).map(word).filter(Boolean)
   items.push({...ref&&{ref},title:title||flat(task,TITLE),task,...Object.fromEntries(['size','kind','priority','agent'].filter(k=>item[k]!=null&&item[k]!=='').map(k=>[k,item[k]])),...after.length&&{after}})
  }
 }
 if(/^[^\S\n]*```tasks\b/m.test(rest))errors.push('The tasks block had no end, so it was not read.')
 return {items,errors,rest:rest.trim()}
}
export function addPlan(board,items,extra={},now=Date.now()){
 const tasks=[], errors=[], refs=new Map(), key=ref=>String(ref).trim().toLowerCase(), called=item=>`"${flat(item?.title,TITLE)||flat(item?.task,40)||'untitled'}"`
 let left=[]
 for(const item of Array.isArray(items)?items:[]){
  if(!body(item?.task)){errors.push(`The task ${called(item)} was empty.`);continue}
  if(item.ref!=null&&refs.has(key(item.ref))){errors.push(`${called(item)} was not added: two tasks have the ref ${flat(String(item.ref),20)}.`);continue}
  // null until it is on the board. A name in the block wins over a task id that looks the same.
  if(item.ref!=null)refs.set(key(item.ref),null)
  left.push(item)
 }
 const old=new Set(board.tasks.map(t=>t.id))
 const find=ref=>refs.has(key(ref))?refs.get(key(ref)):/^\s*e\d+\s*$/i.test(String(ref))&&old.has(findTask(board,ref)?.id)?findTask(board,ref).id:undefined
 left=left.filter(item=>{
  const missing=listOf(item.after).find(ref=>find(ref)===undefined)
  if(missing!==undefined)errors.push(`${called(item)} was not added: it waits for ${flat(String(missing),20)}, which is not in the plan or on the board.`)
  return missing===undefined
 })
 // Each pass adds what waits only for tasks already added. When a pass adds nothing, the rest wait for each other.
 for(let more=true;more&&left.length;){
  more=false
  const later=[]
  for(const [n,item] of left.entries()){
   const after=listOf(item.after).map(find)
   if(after.includes(null)){later.push(item);continue}
   if(open(board)>=OPEN){errors.push(`The board is full at ${OPEN} open tasks, so ${later.length+left.length-n} were not added.`);return {tasks,errors}}
   try{
    const given=Object.fromEntries(['title','size','kind','priority','agent'].filter(k=>item[k]!=null).map(k=>[k,item[k]]))
    const task=addTask(board,{...extra,...given,text:item.task,after},now)
    if(item.ref!=null)refs.set(key(item.ref),task.id)
    tasks.push(task);more=true
   }catch(error){errors.push(`${called(item)} was not added: ${error.message}.`)}
  }
  left=later
 }
 for(const item of left)errors.push(`${called(item)} was not added: the tasks it waits for wait for each other, or could not be added.`)
 return {tasks,errors}
}

const parsed=value=>{if(typeof value!=='string')return value;try{return JSON.parse(value)}catch{return undefined}}
const objects=value=>listOf(parsed(value)).map(parsed).filter(v=>v&&typeof v==='object'&&!Array.isArray(v))
function state(status){
 const s=typeof status==='string'?status.trim().toLowerCase().replace(/[ -]/g,'_'):''
 return ['completed','complete','done','finished'].includes(s)?'done':s==='in_progress'?'going':['cancelled','canceled'].includes(s)?'gone':s==='pending'?'todo':undefined
}
const nameOf=value=>typeof value==='string'?value.trim():''
const stepOf=item=>{
 const name=nameOf(item.name??item.content), id=typeof item.id==='string'?item.id:undefined
 return name||id?{...id&&{id},name,state:state(item.status)??'todo'}:null
}
const same=(a,b)=>a.id&&b.id?a.id===b.id:a.name===b.name
const merge=(list,items)=>{for(const step of items.map(stepOf))if(step&&!list.some(s=>same(s,step)))list.push(step);return list}
// Follows the agent's own to-do list. Jcode takes a whole list ("phases" or the older "todos") or changes to the
// one it has, and refuses a call that mixes them. Items go by name, or by id in older calls.
export function readSteps(tracker,toolName,rawJsonInput){
 if(!/^todo(s|_?read|_?write)?$/i.test(String(toolName)))return null
 const input=parsed(rawJsonInput)
 if(!input||typeof input!=='object'||Array.isArray(input))return null
 const has=key=>input[key]!=null&&!(typeof input[key]==='string'&&['','null'].includes(input[key].trim()))
 const whole=['phases','todos'].filter(has), changes=['update','add','remove','cancel'].some(has)
 let list=Array.isArray(tracker.list)?tracker.list:[]
 if(whole.length===1&&!changes&&Array.isArray(parsed(input[whole[0]]))){
  const items=objects(input[whole[0]])
  list=merge([],whole[0]==='todos'?items:items.flatMap(phase=>objects(phase.lanes).flatMap(lane=>objects(lane.items))))
 }else if(!whole.length&&changes){
  const find=ref=>list.find(s=>ref.id!=null?s.id===ref.id:!!nameOf(ref.name)&&s.name===nameOf(ref.name))
  // Names mean what they meant before this call, so look all of them up before renaming any.
  const updates=objects(input.update).map(u=>[find(u),u])
  const gone=[...objects(input.cancel).map(find),...listOf(parsed(input.remove)??input.remove).map(r=>find({name:r})??find({id:r}))]
  for(const [step,u] of updates)if(step){step.state=state(u.status)??step.state;step.name=nameOf(u.rename_to??u.content)||step.name}
  list=merge([...list],objects(input.add)).filter(s=>!gone.includes(s))
 }
 tracker.list=list
 const real=list.filter(s=>s.state!=='gone')
 // An update to a list written before this task says nothing about how long that list is.
 return real.length?{done:real.filter(s=>s.state==='done').length,total:real.length,current:flat(real.find(s=>s.state==='going')?.name,200)||null}:null
}

const wide=row=>row.reduce((n,[t])=>n+size(t),0)
function clip(row,width){
 const out=[]
 let room=width
 for(const [text,sgr] of row){const t=fit(text,room);room-=size(t);if(t)out.push([t,sgr])}
 return out
}
function bar(share,cells,tone){
 // A full bar means finished, so rounding must not fill it early.
 const n=share>=1?cells:Math.min(cells-1,Math.max(share>0?1:0,Math.round(share*cells)))
 return [['█'.repeat(n),tone],['░'.repeat(cells-n),color.edge]]
}
const took=ms=>{const s=Math.max(0,Math.floor(ms/1000));return s<60?`${s}s`:s<3600?`${Math.floor(s/60)}m ${s%60}s`:`${Math.floor(s/3600)}h ${Math.floor(s%3600/60)}m`}
function timeLeft(ms){
 if(ms<60000)return `~${Math.max(1,Math.ceil(ms/1000))}s left`
 const m=Math.round(ms/60000), h=Math.floor(m/60)
 return m<60?`~${m}m left`:h<24?`~${h}h ${m%60}m left`:`~${Math.floor(h/24)}d ${h%24}h left`
}
// What to show at the right, longest first, so a narrow panel can take a shorter one.
function status(task,holds,failed,now,look){
 if(task.status==='running'){
  const seen=look?.(task), pct=Number.isFinite(seen?.pct)?Math.min(99,Math.max(0,Math.floor(seen.pct))):null
  if(pct===null)return [[[isTime(task.started)?took(now-task.started):'running',color.dim]]]
  const short=[[`${pct}%`.padStart(3),color.bright]], full=isTime(seen.ms)?[...short,[' '+timeLeft(seen.ms),color.dim]]:short
  return [[...bar(pct/100,8,color.good),[' ',''],...full],full,short]
 }
 if(task.status==='done')return [...isTime(task.started)&&task.ended>=task.started?[[[`done in ${took(task.ended-task.started)}`,color.dim]]]:[],[['done',color.dim]]]
 if(task.status==='failed')return [[['failed',color.bad]]]
 if(task.status==='paused')return [[['paused',color.dim]]]
 if(!holds.length)return [...task.note?[[[task.note,color.warn]]]:[],[['next',color.brand]]]
 const tone=holds.some(id=>failed.has(id))?color.bad:color.dim
 return [...holds.length<4?[[[`after ${holds.join(', ')}`,tone]]]:[],[[`after ${holds[0]}${holds.length>1?` +${holds.length-1}`:''}`,tone]]]
}
// Names of colours, not colours, because the theme can change.
const ICONS={running:['●','good'],waiting:['○','dim'],paused:['─','dim'],failed:['×','bad'],done:['√','good']}
export function boardRows(board,panels,width,now=Date.now(),look){
 width=Math.max(0,Math.floor(width)||0)
 const all=board.tasks, byId=index(board)
 if(!all.length)return ['No tasks yet. /task and what you want done adds one.','/chief and a bigger goal has the chief split it up and hand it out.'].map(t=>clip([[t,color.dim]],width))
 const of=(name,order=byAge)=>all.filter(t=>t.status===name).sort(order), next=ready(board)
 const shown=[...of('running'),...next,...of('waiting').filter(t=>!next.includes(t)),...of('paused'),...of('failed'),...of('done',(a,b)=>(b.ended??0)-(a.ended??0)||number(b.id)-number(a.id)).slice(0,5)]
 const done=all.filter(t=>t.status==='done').length, failed=new Set(all.filter(t=>t.status==='failed').map(t=>t.id))
 const words=[[`${done} of ${all.length} done`,color.bright],...board.paused?[[', paused',color.warn]]:[]], cells=Math.min(40,width-wide(words)-2)
 const rows=[clip(cells>=4?[...bar(done/all.length,cells,color.good),['  ',''],...words]:words,width)]
 const idWidth=Math.max(...shown.map(t=>t.id.length))
 for(const task of shown){
  const [icon,shade]=ICONS[task.status], tone=color[shade], ends=status(task,holding(byId,task),failed,now,look)
  const head=[[icon+' ',tone],[task.id.padEnd(idWidth)+' ',color.bright],[`P${task.priority} `,task.priority===1?color.warn:color.dim]]
  const space=width-wide(head), room=(end,who)=>space-wide(end)-1-who
  // Give the title at least 12 cells: first shorten the state, then leave the agent out.
  const who=task.agent?task.agent.length+1:0, end=ends.find(e=>room(e,who)>=12)??ends.at(-1), show=who&&room(end,who)>=12
  const title=fit(task.title,Math.max(0,room(end,show?who:0))), agent=show?[[task.agent+' ',tint(panels.get(task.agent))]]:[]
  const gap=Math.max(1,space-size(title)-wide(agent)-wide(end))
  rows.push(clip([...head,[title,task.status==='done'?color.dim:''],[' '.repeat(gap),''],...agent,...end],width))
 }
 return rows
}
