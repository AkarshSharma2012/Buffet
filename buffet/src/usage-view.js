// The Usage tab: how far along the work is, how long each plan lasts, and what every agent used today.
import {color,tint,size,fit} from './render.js'
import {accuracy,overall,runway,span} from './forecast.js'
import {get,show} from './settings.js'
import {pausedFor,speed} from './pace.js'
export const PLANS={claude:'Claude',openai:'Codex'}
// Cut a row to the width, so nothing wraps in a narrow panel.
export function trim(parts,width){
 const row=[];let room=Math.max(0,width)
 for(const [k,[text,sgr]] of parts.entries()){
  const more=parts.slice(k+1).some(p=>p[0]), whole=size(text)<=room-(more?1:0), cut=fit(whole?text:text+' ',room)
  if(cut)row.push([cut,sgr])
  room-=size(cut)
  if(!whole)break
 }
 return row
}
const bar=(pct,width,tone)=>{
 const n=Math.round(width*Math.min(100,Math.max(0,pct))/100)
 return [['█'.repeat(n),tone],['░'.repeat(width-n),color.edge]]
}
// The same colours as the bar on each agent's panel.
const tone=left=>left>50?color.good:left>20?color.warn:color.bad
export const tokens=n=>n<1000?`${n}`:n<999500?`${Math.round(n/1000)}k`:`${(n/1e6).toFixed(1).replace('.0','')}M`
export const short=n=>n>=1000?n<10000?`${+(n/1000).toFixed(1)}k`:tokens(n):n>=10?String(Math.round(n)):String(+n.toPrecision(2))
export const speedParts=s=>[['in ',color.dim],[`${short(s.in)}/s`,color.bright],[' out ',color.dim],[`${short(s.out)}/s`,color.bright]]
// The speed limits in words, or nothing when none counts these tokens.
export function limitText(way){
 const counts=get('speedCounts'), set=[['speedTeam','team'],['speedAgent','each agent']].filter(([key])=>get(key))
 return set.length&&[way,'both'].includes(counts)?`Limit: ${set.map(([key,who])=>`${who} ${show(key)}`).join(', ')}${counts==='both'?', in and out together':''}`:''
}
// How fast everyone goes right now, and the limits.
export function speedRows(panels,width){
 const row=(id,tint,s,held)=>[[id.padEnd(6)+' ',`1;${tint}`],...speedParts(s),...held?[[`  ${held}`,color.warn]]:[]], counts=get('speedCounts'), limit=limitText(counts==='in'?'in':'out')
 const agents=[...panels.values()].filter(p=>p.provider).map(p=>[p,speed(p.id)]).filter(([p,s])=>p.proc||p.syncing||s.in||s.out)
 return [[['Speed',color.bright],[`  average of the last ${show('speedWindow')}`,color.dim]],row('Team',color.brand,speed()),...agents.map(([p,s])=>row(p.id,tint(p),s,heldBack(p)&&p.syncing)),
  [[limit?`${limit}${counts==='both'?'':`, counts tokens ${counts}`}`:'No speed limit. The Settings tab can set one',limit?'':color.dim]]].map(r=>trim(r,width))
}
// An agent that waits for the speed limit says so in the same field as other waits.
export const heldBack=p=>!!p.syncing&&!!pausedFor(p)
const whole=n=>Number.isFinite(n)&&n>0?Math.round(n):0
const today=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
const plural=(n,name)=>`${n} ${name}${n===1?'':'s'}`

// After very short tasks a guess can be many times too long, and a number like 6425% helps nobody.
export const guessText=a=>`Guesses are usually ${a.typicalError>1?'more than 100':Math.round(a.typicalError*100)}% off`

function overallRows({state,board,slots},wide,now){
 const o=overall(board,state,slots,now), a=accuracy(state), rows=[], stuck=o.stuck?`${plural(o.stuck,'task')} failed, paused or held up, so not in the time left`:''
 if(!o.total)rows.push([['No tasks yet',color.dim]])
 else{
  rows.push([...bar(o.pct,wide,color.good),[` ${o.pct}% done`,''],[`  ${o.done} of ${plural(o.total,'task')}${o.running?`, ${o.running} running`:''}`,color.dim]])
  if(o.ms>0)rows.push([[`~${span(o.ms)} left${board.paused?' once resumed':''}`,''],[`  between ${span(o.low)} and ${span(o.high)}`,color.dim]])
 }
 if(stuck)rows.push([['! ',color.warn],[stuck,color.warn]])
 rows.push([[a?`${guessText(a)}, from the last ${a.samples} tasks`:'Time left is a rough guess until 3 tasks have finished',color.dim]])
 return rows
}
export function pace(r,now){
 if(!r.left)return ['used up',color.bad]
 if(r.lasts==='runs out')return [`lasts ~${span(r.emptyAt-now)} at this pace`,color.warn]
 return [{'resets first':'resets before it runs out',steady:'not going down right now',learning:'learning how fast it goes'}[r.lasts],color.dim]
}
function planRows(state,plans,wide,now){
 return Object.entries(PLANS).flatMap(([provider,name])=>{
  const r=plans[provider], head=[name.padEnd(7),`1;${tint({provider})}`]
  if(!r)return [[head,['no usage reported',color.dim]]]
  const reset=r.resetsAt==null?'':`, resets in ${span(r.resetsAt-now)}`
  return [[head,...bar(r.left,wide,tone(r.left)),[` ${Math.floor(r.left)}% left`,'']],
   [[' '.repeat(7),''],pace(r,now)],
   [[' '.repeat(7),''],[`${r.window}${reset}`,color.dim]]]
 })
}
function poolRows(pool,plans,wide){
 if(!pool)return [[['Off. Each agent uses only its own plan',color.dim]]]
 const known=Object.keys(PLANS).filter(p=>plans[p]).sort((a,b)=>plans[b].left-plans[a].left)
 if(!known.length)return [[['No plan reports its usage yet',color.dim]]]
 const [first,second]=known
 const note=!second?`Only ${PLANS[first]} reports its usage`:plans[first].left===plans[second].left?'Both have the same left':`${PLANS[first]} has more left`
 return [[[known.map(p=>`${PLANS[p]} ${Math.floor(plans[p].left)}% left`).join(', '),'']],[[note,color.dim]]]
}
function agentRows(panels,limits,now){
 const day=today(now), rows=[]
 for(const p of panels?.values()??[]){
  if(!p?.provider)continue
  const t=p.today?.day===day?p.today:{}, into=whole(t.tokensIn), out=whole(t.tokensOut), tasks=whole(t.tasks), cap=Object.hasOwn(limits??{},p.id)?whole(limits[p.id]):0
  if(!into&&!out&&!tasks&&!cap)continue
  const share=cap?(into+out)/cap:0
  rows.push([[p.id.padEnd(6)+' ',`1;${tint(p)}`],[plural(tasks,'task').padEnd(9),''],[`${tokens(into)} in, ${tokens(out)} out`.padEnd(20),color.dim],[span(whole(t.ms)),color.dim],
   ...cap?[[`  ${Math.floor(share*100)}% of ${tokens(cap)} limit`,share>=1?color.bad:share>=.8?color.warn:color.dim]]:[]])
 }
 return rows.length?rows:[[['No work yet today',color.dim]]]
}
// One warning when a plan first falls below the user's mark. `low` remembers which ones did, until they are above it again.
export function planWarning(low,provider,left){
 const at=get('warnAt')
 if(!(at&&left<at)){low.delete(provider);return}
 if(low.has(provider))return
 low.add(provider)
 return `${PLANS[provider]} has only ${Math.floor(left)}% of its plan left`
}
export function usageRows(ctx,width,now=Date.now()){
 const wide=Math.min(24,Math.max(4,width-34)), title=text=>[[text,color.bright]]
 const plans=Object.fromEntries(Object.keys(PLANS).map(p=>[p,runway(ctx.state,p,now)]))
 return [title('Overall'),...overallRows(ctx,wide,now),[],title('Plans'),...planRows(ctx.state,plans,wide,now),[],
  title('Pool'),...poolRows(ctx.pool,plans,wide),[],title('Agents today'),...agentRows(ctx.panels,ctx.limits,now)].map(row=>trim(row,width))
}
