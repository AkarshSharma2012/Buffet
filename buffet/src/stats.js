// What happens over time, for the Graphs tab: one row of counts per agent every 10 seconds.
// Kept for a day, also across restarts. Rows hold numbers and agent names, never what was said.
import fs from 'node:fs'
import path from 'node:path'
export const STEP=10000, DAY=86400000
// A day has 25 hours when the clock goes back, and the count for today needs all of them.
const oldest=now=>Math.min(now-DAY,new Date(now).setHours(0,0,0,0)-1)
const KEYS=['in','cached','out','timed','msgs','tools','fails','ms','wait','waits','busy','left']
export const rows=[]
let file, saved=0
function row(id,now){
 const t=Math.floor(now/STEP)*STEP
 for(let k=rows.length-1;k>=0&&rows[k].t>=t;k--)if(rows[k].t===t&&rows[k].id===id)return rows[k]
 const made={t,id}
 rows.push(made)
 while(rows[0].t<oldest(now)){rows.shift();saved=Math.max(0,saved-1)}
 return made
}
// Who else wants to know about new counts. The speed limits do.
export const heard=[]
export function count(id,more,now=Date.now()){
 for(const hear of heard)hear(id,more,now)
 const r=row(id,now)
 for(const [k,n] of Object.entries(more))if(n)r[k]=(r[k]??0)+n
}
// For a level, such as whether an agent is working, where the newest reading replaces the one before.
export function mark(id,key,value,now=Date.now()){row(id,now)[key]=value}
// Tokens in and out of all agents since `from`.
export function total(from,now=Date.now()){
 let sum=0
 for(let k=rows.length-1;k>=0&&rows[k].t>=from;k--)if(rows[k].t<=now)sum+=(rows[k].in??0)+(rows[k].out??0)
 return sum
}
const line=r=>JSON.stringify(r)+'\n'
export function openStats(home,now=Date.now()){
 file=path.join(home,'graphs.jsonl')
 let old
 try{old=fs.readFileSync(file,'utf8').split('\n').filter(Boolean)}catch{return}
 const kept=old.flatMap(text=>{
  let r;try{r=JSON.parse(text)}catch{return []}
  return typeof r?.id==='string'&&r.t>oldest(now)&&r.t<now+DAY?[{t:r.t,id:r.id.slice(0,40),...Object.fromEntries(KEYS.filter(k=>Number.isFinite(r[k])).map(k=>[k,r[k]]))}]:[]
 })
 const newer=rows.splice(0)
 for(const r of kept.concat(newer))rows.push(r)
 saved=kept.length
 // Only the last day is of use, so the file cannot grow without end.
 if(kept.length<old.length)try{fs.writeFileSync(file,kept.map(line).join(''),{mode:0o600})}catch{}
}
// Adds finished rows to the file. Pass true when quitting to add the unfinished one too.
export function saveStats(all,now=Date.now()){
 if(!file)return
 let to=saved
 while(to<rows.length&&(all||rows[to].t+STEP<=now))to++
 // A full disk or locked file must not stop the agents. The rows wait for the next time.
 if(to>saved)try{fs.appendFileSync(file,rows.slice(saved,to).map(line).join(''),{mode:0o600});saved=to}catch{}
}
// Totals per bar for the last `span` ms, in at most `most` bars. Bars start at round times, so they stay
// put while time passes. `id` picks one agent.
let last={}
export function bars(span,most,{id,now=Date.now()}={}){
 // ponytail: a full day of ten busy agents takes a while to add up, so that is redone at most a twentieth
 // of the time. Keep running totals per bar if it ever has to be exact to the second.
 const key=[span,most,id].join(), begun=performance.now()
 if(last.key===key&&begun-last.at<last.cost*20)return last.value
 const step=[1,2,3,6,12,30,60,90,180,360].map(n=>n*STEP).find(s=>span%s===0&&span/s<=most)??span
 const n=span/step, start=(Math.floor(now/step)+1)*step-span
 const list=Array.from({length:n},()=>({})), agents=new Map(), busy=new Map()
 for(let k=rows.length-1;k>=0&&rows[k].t>=start;k--){
  const r=rows[k], bar=list[Math.floor((r.t-start)/step)]
  if(!bar)continue
  if(r.left!=null){bar[r.id]??=r.left;continue}
  if(id&&r.id!==id)continue
  if(r.busy)busy.set(r.t,(busy.get(r.t)??0)+1)
  const mine=agents.get(r.id)??agents.set(r.id,{id:r.id}).get(r.id)
  for(const key of KEYS)if(r[key]){bar[key]=(bar[key]??0)+r[key];mine[key]=(mine[key]??0)+r[key]}
 }
 const value={step,list,agents:[...agents.values()],most:Math.max(0,...busy.values())}, cost=performance.now()-begun
 last=cost>5?{key,at:begun+cost,cost,value}:{}
 return value
}
