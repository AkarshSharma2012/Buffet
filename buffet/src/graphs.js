// The Graphs tab: small charts of what comes in, what goes out and how fast. Every chart has its own scale.
import {color,tint,size,fit} from './render.js'
import {bars,DAY} from './stats.js'
import {limitText,short,tokens,trim} from './usage-view.js'
import {get} from './settings.js'
export const RANGES={'10 min':600000,'1 hour':3600000,'1 day':DAY}
// A range picked with the buttons holds until the setting for it changes.
export const rangeOf=g=>g?.range&&(!g.from||g.from===get('graphRange'))?g.range:get('graphRange')
const wide=row=>row.reduce((n,[t])=>n+size(t),0)
const pad=(row,width)=>[...row,[' '.repeat(Math.max(0,width-wide(row))),'']]
// The top of a scale: the next round number above the highest bar.
const above=n=>{const base=10**Math.floor(Math.log10(n));return [1,1.5,2,3,4,5,6,8,10].map(k=>k*base).find(k=>k>=n*.999)}
// One row of a column. Anything above zero shows, however small.
const tile=(value,top,row,height)=>{
 const level=value>0?Math.max(1,Math.round(Math.min(1,value/top)*height*8)):0
 return ' ▁▂▃▄▅▆▇█'[Math.min(8,Math.max(0,level-(height-1-row)*8))]
}
function chart({name,note,values,top,unit='',tone,whole,limit},width,height,since,extra){
 const peak=Math.max(0,...values.filter(Number.isFinite)), max=top??(peak?whole?Math.ceil(peak):above(peak):1), each=Math.max(1,Math.floor((width-6)/values.length)), W=each*values.length
 const rows=[trim([[name,color.bright],['  '+(peak||top?note:'nothing yet'),color.dim]],width)]
 if(extra)rows.push(trim([[limit??'',color.warn]],width))
 for(let r=0;r<height;r++)rows.push([[(r?'':peak||top?short(max)+unit:'').padStart(5),color.dim],[r?'│':'┤',color.edge],
  [values.map(v=>tile(v,max,r,height).repeat(each>2?each-1:each)+(each>2?' ':'')).join(''),tone]])
 const start=fit(`${since} ago `,Math.max(0,W-4)), line=Math.max(0,W-size(start)-4)
 rows.push([['    0',color.dim],['└',color.edge],[start,color.dim],['─'.repeat(line),color.edge],[W>=4?' now':'',color.dim]])
 return rows.map(row=>pad(row,width))
}
const add=(list,key)=>list.reduce((n,b)=>n+(b[key]??0),0)
// Plan readings come once a minute, so carry each one over the bars until the next.
function levels(list,key,step){
 let last=null, age=0
 return list.map(b=>{if(b[key]!=null){last=b[key];age=0}else if((age+=step)>300000)last=null;return last})
}
// What there is to draw, in at most `room` bars. The phone draws the same charts.
export function graphData(graph,room,now=Date.now()){
 const range=rangeOf(graph), agent=graph?.agent
 const {step,list,agents,most}=bars(RANGES[range],room,{id:agent,now}), minutes=step/60000
 const rate=key=>list.map(b=>(b[key]??0)/minutes), total=key=>add(list,key), into=total('in')
 const charts=[
  {key:'graphIn',limit:limitText('in'),name:'Tokens in per minute',note:`${tokens(into)}${into?`, ${Math.round(100*total('cached')/into)}% from cache`:''}`,values:rate('in'),tone:color.into},
  {key:'graphOut',limit:limitText('out'),name:'Tokens out per minute',note:`${tokens(total('out'))} in all`,values:rate('out'),tone:color.out},
  {key:'graphMsgs',name:'Messages per minute',note:`${total('msgs')} in all`,values:rate('msgs'),tone:color.other},
  {key:'graphTools',name:'Commands per minute',note:`${total('tools')} in all`,values:rate('tools'),tone:color.other},
  {key:'graphSpeed',limit:limitText('out'),name:'Writing speed',note:`${short(total('timed')/(total('ms')/1000||1))} tokens a second on average`,values:list.map(b=>b.timed>0&&b.ms>200?b.timed/(b.ms/1000):null),tone:color.out},
  {key:'graphWait',name:'Wait for an answer',note:`${short(total('wait')/(total('waits')||1)/1000)}s on average`,values:list.map(b=>b.waits?b.wait/b.waits/1000:null),unit:'s',tone:color.into},
  {key:'graphBusy',name:'Agents working',note:`up to ${most} at once`,values:list.map(b=>(b.busy??0)/(step/10000)),whole:true,tone:color.other},
  {key:'graphFails',name:'Errors',note:`${total('fails')} in all`,values:list.map(b=>b.fails??0),whole:true,tone:color.bad},
  ...agent?[]:[['claude','Claude'],['openai','Codex']].flatMap(([id,name])=>{
   const values=levels(list,id,step), left=values.findLast(v=>v!=null)
   return left==null?[]:[{key:'graphPlans',name:`${name} plan left`,note:`${left}% at the last check`,values,top:100,unit:'%',tone:tint({provider:id})}]
  })].filter(c=>get(c.key))
 const busiest=!get('graphAgents')?[]:agents.filter(a=>a.in||a.out).sort((a,b)=>(b.in??0)-(a.in??0)), most1=Math.max(1,...busiest.map(a=>a.in??0))
 return {range,charts,busiest,most:most1}
}
export function graphRows(panels,graph,width,height,now=Date.now()){
 const cols=width>=135?3:width>=78?2:1, W=Math.floor((width-(cols-1)*3)/cols), {range,charts,busiest,most:most1}=graphData(graph,Math.max(6,W-6),now)
 const lines=Array.from({length:Math.ceil(charts.length/cols)},(_,k)=>charts.slice(k*cols,k*cols+cols)), noted=lines.filter(l=>l.some(c=>c.limit)).length, rows=[]
 const tall=get('graphHeight')||Math.max(3,Math.min(8,Math.floor((height-busiest.length-3-noted)/lines.length)-3))
 if(!lines.length)rows.push(trim([['Every graph is off. The Settings tab turns them on',color.dim]],width),[])
 for(const line of lines){
  const drawn=line.map(c=>chart(c,W,tall,range,line.some(c=>c.limit)))
  for(let r=0;r<drawn[0].length;r++)rows.push(drawn.flatMap((d,i)=>i?[['   ',''],...d[r]]:d[r]))
  rows.push([])
 }
 if(busiest.length){
  rows.push(trim([['Tokens by agent',color.bright],['  bars show tokens in',color.dim]],width))
  const room=Math.max(4,Math.min(40,width-36))
  for(const a of busiest)rows.push(trim([[fit(a.id,7).padEnd(8),`1;${tint(panels.get(a.id))}`],['█'.repeat(Math.max(1,Math.round(room*(a.in??0)/most1))).padEnd(room),color.into],[` ${tokens(a.in??0)} in, ${tokens(a.out??0)} out`,color.dim]],width))
 }
 return rows
}
// Two small lines for the All tab. Empty when no agent has used tokens in the last 10 minutes.
export function sparkRows(width,now=Date.now()){
 const most=width-30
 if(most<6||!get('sparks'))return []
 const {list}=bars(600000,most,{now})
 if(!add(list,'in')&&!add(list,'out'))return []
 return [['Tokens in  ','in',color.into],['Tokens out ','out',color.out]].map(([name,key,tone])=>{
  const top=Math.max(1,...list.map(b=>b[key]??0))
  return [[name,color.dim],[list.map(b=>tile(b[key],top,0,1)).join(''),tone],[` ${tokens(add(list,key))} in 10 min`,color.dim]]
 })
}
