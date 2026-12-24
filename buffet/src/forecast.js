// How far along the work is, how long it still takes, and how long each plan lasts.
// Every number comes from finished tasks and usage readings. When there are too few, the result says so.
export {usageRows} from './usage-view.js'
import {get} from './settings.js'
const MIN=60000, HOUR=60*MIN, KEEP=400, READINGS=600
const PRIOR={small:'minSmall',medium:'minMedium',large:'minLarge'}
const EFFORT={low:.7,medium:1,high:1.4,xhigh:1.8,max:2.5}
const pick=(table,key,other)=>Object.hasOwn(table,key??'')?table[key]:other
const clamp=(n,low,high)=>Math.min(high,Math.max(low,n))
const list=x=>Array.isArray(x)?x:[]
const word=x=>typeof x==='string'&&x?x.slice(0,80):undefined
const count=x=>Number.isFinite(x)&&x>0?Math.round(x):0
// A task longer than 30 days is a broken clock, not work.
const length=x=>Number.isFinite(x)&&x>0&&x<=30*24*HOUR?x:undefined

export function span(ms){
 if(!Number.isFinite(ms))return 'unknown'
 const s=ms>0?Math.max(1,Math.round(ms/1000)):0, m=Math.round(s/60), h=Math.round(m/60)
 if(s<60)return `${s}s`
 if(m<60)return `${m}m`
 if(m<1440)return `${Math.floor(m/60)}h${m%60?` ${m%60}m`:''}`
 return `${Math.floor(h/24)}d${h%24?` ${h%24}h`:''}`
}

// What is kept about one finished task, or null when it cannot be used.
function entry(x,now){
 const ms=length(x?.ms), at=Number.isFinite(x?.at)?x.at:now
 if(!ms||!Object.hasOwn(PRIOR,x.size??'')||!Number.isFinite(at))return null
 return {size:x.size,kind:word(x.kind),model:word(x.model),effort:word(x.effort),provider:word(x.provider),ms,tokensIn:count(x.tokensIn),tokensOut:count(x.tokensOut),
  ok:x.ok!==false,guess:length(x.guess?.ms??x.guess),at}
}
function readings(windows){
 const kept=new Map()
 for(const w of list(windows)){
  const name=word(w?.name)
  if(!name||!Number.isFinite(w.used))continue
  const used=clamp(w.used,0,100)
  if(!(kept.get(name)?.used>=used))kept.set(name,{name,used,resetsAt:Number.isFinite(w.resetsAt)?w.resetsAt:null})
 }
 return [...kept.values()].slice(0,10)
}
export function newForecast(saved){
 const state={history:list(saved?.history).map(x=>entry(x)).filter(Boolean).slice(-KEEP),samples:{claude:[],openai:[]}}
 for(const provider of Object.keys(state.samples)){
  state.samples[provider]=list(saved?.samples?.[provider]).filter(s=>Number.isFinite(s?.at))
   .map(s=>({at:s.at,windows:readings(s.windows)})).filter(s=>s.windows.length).sort((a,b)=>a.at-b.at).slice(-READINGS)
 }
 return state
}
export function learn(state,done,now=Date.now()){
 const e=entry({...done,at:now})
 if(!e)return null
 state.history.push(e)
 state.history.splice(0,state.history.length-KEEP)
 return e
}

// The value that share `q` of the total weight lies below, read between neighbours.
function quantile(items,q){
 const total=items.reduce((n,i)=>n+i.w,0)
 let sum=0,last
 for(const i of items){
  const at=(sum+i.w/2)/total
  if(at>=q)return last?last.v+(i.v-last.v)*(q-last.at)/(at-last.at):i.v
  sum+=i.w;last={at,v:i.v}
 }
 return last.v
}
const median=values=>quantile(values.toSorted((a,b)=>a-b).map(v=>({v,w:1})),.5)
const mix=(a,b,share)=>Math.exp(Math.log(a)*share+Math.log(b)*(1-share))
export function guess(state,{size,kind,model,effort}={}){
 const start=get(pick(PRIOR,size,PRIOR.medium))*MIN*pick(EFFORT,effort,1), wanted=Object.hasOwn(PRIOR,size??'')?size:'medium'
 // A failed task says nothing about how long a finished one takes.
 const like=list(state?.history).filter(h=>h.ok&&h.size===wanted), n=like.length
 if(!n)return {ms:start,low:start/2,high:start*2,samples:0,basis:'starting guess, no finished tasks like this yet'}
 const items=like.map((h,k)=>({v:h.ms,w:(h.model===(model||undefined)?3:1)*(h.effort===(effort||undefined)?2:1)*(h.kind===(kind||undefined)?1.5:1)*.5**((n-1-k)/20)})).sort((a,b)=>a.v-b.v)
 const mid=quantile(items,.5), ms=n<3?mix(mid,start,n/3):mid
 // A handful of tasks always looks more alike than the next one will be, so the range starts wide.
 const sure=n/(n+3), low=ms*mix(Math.min(1,quantile(items,.2)/mid),.5,sure), high=ms*mix(Math.max(1,quantile(items,.8)/mid),2,sure)
 return {ms,low,high,samples:n,basis:n<3?`${n} finished task${n===1?'':'s'} like this and a starting guess`:`${n} finished tasks like this`}
}

const known=task=>{
 const g=task.guess, ms=length(g?.ms)
 if(!ms)return guess(null,task)
 return {ms,low:clamp(length(g.low)??ms/2,1,ms),high:Math.max(ms,length(g.high)??ms*2),basis:g.basis??'an earlier guess'}
}
// Expected total time once `spent` has already passed. Finish times follow a log-logistic curve through the
// guess and its range, so a late task gets a later finish instead of zero or negative time left.
function finish(g,spent,q){
 const edge=q<.5?g.ms/g.low:g.high/g.ms, k=clamp(Math.log(4)/Math.log(Math.max(edge,1.0001)),.5,12)
 return g.ms*((1+(spent/g.ms)**k)/(1-q)-1)**(1/k)
}
export function progress(task,now=Date.now()){
 if(task.status==='done')return {pct:100,ms:0,low:0,high:0,basis:'done'}
 const g=known(task), spent=Number.isFinite(task.started)?Math.max(0,now-task.started)||0:0
 // A retried task starts from zero again.
 if(task.bestOf!=null&&task.bestOf!==task.started)delete task.best
 const best=Number.isFinite(task.best)?clamp(task.best,0,99):0
 if(task.status!=='running')return {pct:task.status==='waiting'?0:best,ms:g.ms,low:g.low,high:g.high,basis:g.basis}
 const {done,total}=task.steps??{}, part=Number.isFinite(done)&&Number.isFinite(total)&&total>0?clamp(done/total,0,1):0
 const x=spent/g.ms, byTime=Math.min(94,95*x/Math.cbrt(1+x**3)), trust=Math.sqrt(part)
 const pct=Math.max(best,Math.min(99,Math.floor(part*100*trust+byTime*(1-trust))))
 task.best=pct;task.bestOf=task.started
 const pace=part?(spent||g.ms*part)*(1-part)/part:0, left=(q,slack)=>pace*slack*trust+Math.max(0,finish(g,spent,q)-spent)*(1-trust)
 // Even with every step ticked there is an answer to write.
 const least=Math.max(5000,spent*.05), ms=Math.max(least,left(.5,1))
 return {pct,ms,low:clamp(left(.2,.6),least/2,ms),high:Math.max(ms*1.2,left(.8,1.6)),
  basis:part?`${Math.min(done,total)} of ${total} steps in ${span(spent)}`:x>1?'taking longer than expected':g.basis}
}

// Median miss as a share of the real time: 0.25 means guesses are usually 25% off.
export function accuracy(state){
 const recent=list(state?.history).filter(h=>h.ok&&h.guess).slice(-30)
 return recent.length<3?null:{samples:recent.length,typicalError:median(recent.map(h=>Math.abs(h.ms-h.guess)/h.ms))}
}

// Run the waiting tasks through the free slots on paper and return when the last one ends.
function schedule(running,waiting,slots){
 const active=running.map(r=>({...r})), open=new Set([...running,...waiting].map(t=>t.id)), queue=[...waiting]
 let time=0
 while(active.length||queue.length){
  for(let k=0;k<queue.length&&active.length<slots;){
   const t=queue[k]
   if(t.after.some(id=>open.has(id))||t.agent&&active.some(a=>a.agent===t.agent)){k++;continue}
   active.push({...t,end:time+t.ms});queue.splice(k,1)
  }
  if(!active.length)break
  time=Math.min(...active.map(a=>a.end))
  for(let k=active.length;k--;)if(active[k].end<=time)open.delete(active.splice(k,1)[0].id)
 }
 return time
}
// The highest percent seen for a set of tasks, so the number on screen never goes back while they run.
const shown=new WeakMap()
export function overall(board,state,slots,now=Date.now()){
 // Earlier jobs that are over do not count towards the current one.
 const tasks=list(board?.tasks).filter(t=>!(['done','failed'].includes(t.status)&&t.ended<board.since)), ids=new Set(tasks.map(t=>t.id)), lanes=Number.isFinite(slots)?Math.max(1,Math.floor(slots)):1
 const done=tasks.filter(t=>t.status==='done'), running=tasks.filter(t=>t.status==='running')
 // What can still finish. Anything behind a failed or paused task, or in a circle, never joins this set.
 const can=new Set([...done,...running].map(t=>t.id)), after=t=>list(t.after).filter(id=>ids.has(id))
 let left=tasks.filter(t=>t.status==='waiting'), before
 const waiting=[]
 do{
  before=left.length
  left=left.filter(t=>{if(!after(t).every(id=>can.has(id)))return true;can.add(t.id);waiting.push(t)})
 }while(left.length<before)
 const memo=new Map(), expect=t=>{
  const key=JSON.stringify([t.size,t.kind,t.model,t.effort])
  if(!memo.has(key))memo.set(key,guess(state,t))
  return memo.get(key)
 }
 // Finished work counts by what Buffet expects now, like the rest. The old guess would shrink its share as guesses improve.
 const weigh=t=>expect(t).ms, needs=new Map()
 for(const t of waiting)for(const id of after(t))needs.set(id,[...needs.get(id)??[],t.id])
 const behind=id=>{const seen=new Set(needs.get(id));for(const x of seen)for(const y of needs.get(x)??[])seen.add(y);return seen.size}
 const queue=waiting.map(t=>({id:t.id,after:after(t),agent:t.pinned?t.agent:undefined,priority:t.priority??3,behind:behind(t.id),added:t.added??0,g:expect(t)}))
  .sort((a,b)=>a.priority-b.priority||b.behind-a.behind||a.added-b.added)
 const live=running.map(t=>({id:t.id,agent:t.agent,p:progress(t,now),weight:weigh(t)}))
 const run=key=>schedule(live.map(l=>({id:l.id,agent:l.agent,end:l.p[key]})),queue.map(q=>({...q,ms:q.g[key]})),lanes)
 // The range is every task being quick against every task being slow, so it is wide on purpose.
 const ms=run('ms'), low=Math.min(ms,run('low')), high=Math.max(ms,run('high'))
 // Failed, paused and held up tasks are work that is not done, so they count, but nobody knows when they finish.
 const held=tasks.filter(t=>!can.has(t.id)), total=tasks.length, sum=(items,f)=>items.reduce((n,i)=>n+f(i),0)
 const finished=sum(done,weigh), all=finished+sum(live,l=>l.weight)+sum(queue,q=>q.g.ms)+sum(held,weigh)
 const names=[...ids].join(), was=shown.get(board), same=was?.ids===names&&was.done<=done.length&&was.stuck===held.length
 const pct=!total?0:done.length===total?100:Math.max(same?was.pct:0,Math.min(99,Math.floor(100*(finished+sum(live,l=>l.weight*l.p.pct/100))/all)))
 if(board)shown.set(board,{ids:names,done:done.length,stuck:held.length,pct:Math.min(99,pct)})
 return {pct,ms,low,high,done:done.length,total,running:live.length,stuck:held.length}
}

export function sample(state,provider,windows,now=Date.now()){
 const kept=readings(windows)
 if(!Object.hasOwn(state.samples,provider??'')||!kept.length||!Number.isFinite(now))return false
 // Readings from the future mean the clock was set back. They would block new ones.
 const past=state.samples[provider]=state.samples[provider].filter(s=>s.at<=now)
 if(past.length&&now-past.at(-1).at<20000)return false
 past.push({at:now,windows:kept})
 past.splice(0,past.length-READINGS)
 return true
}
export function runway(state,provider,now=Date.now()){
 const recent=(Object.hasOwn(state?.samples??{},provider??'')?state.samples[provider]:[]).filter(s=>s.at<=now&&s.at>=now-90*MIN), last=recent.at(-1)
 if(!last)return null
 // A window that has reset since the last reading is unknown until the next one.
 const found=last.windows.filter(w=>w.resetsAt==null||w.resetsAt>now).map(w=>{
  let first={...w,at:last.at}, n=1, next=first
  for(const s of recent.slice(0,-1).reverse()){
   const old=s.windows.find(o=>o.name===w.name)
   // Readings wobble in the sixth decimal, which is not a reset.
   if(!old||old.used>next.used+.01||old.resetsAt!=null&&old.resetsAt<=next.at)break
   first=next={...old,at:s.at};n++
  }
  const left=100-w.used, hours=(last.at-first.at)/HOUR, rise=w.used-first.used>.01?w.used-first.used:0, enough=n>=3&&hours>=5/60
  const perHour=enough?rise/hours:null, empty=!left?last.at:perHour>0?Math.max(now,last.at+left/perHour*HOUR):null
  const runsOut=empty!=null&&(w.resetsAt==null||empty<w.resetsAt)
  return {left,window:w.name,perHour,emptyAt:runsOut?empty:null,resetsAt:w.resetsAt,lasts:runsOut?'runs out':perHour>0?'resets first':enough?'steady':'learning'}
 })
 return found.sort((a,b)=>(a.emptyAt??Infinity)-(b.emptyAt??Infinity)||a.left-b.left)[0]??null
}
// Two accounts of one plan cannot be told apart here, so they count as unknown, like in usage.js.
export function readWindows(json){
 const read=alias=>{
  const matches=list(json?.providers).filter(p=>typeof p?.provider_name==='string'&&alias.test(p.provider_name)&&!p.error)
  const limits=matches.length===1?list(matches[0].limits):[]
  // One unreadable limit could be the one that runs out first.
  if(!limits.every(l=>word(l?.name)&&Number.isFinite(l.usage_percent)))return []
  return readings(limits.map(l=>({name:l.name,used:l.usage_percent,resetsAt:typeof l.resets_at==='string'?Date.parse(l.resets_at):null})))
 }
 return {claude:read(/^(Anthropic|Claude)(?: |$)/i),openai:read(/^(OpenAI|Codex)(?: |$)/i)}
}
