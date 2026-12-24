// How fast tokens go by, and how long to hold back when that is over the user's limit.
import {rows,STEP} from './stats.js'
import {get} from './settings.js'
// The newest rows, up to `from`. A clock that was set back leaves rows in the future, which say nothing.
function*recent(id,from,now){
 for(let k=rows.length-1;k>=0&&rows[k].t+STEP>from;k--)if(rows[k].t<=now&&(!id||rows[k].id===id))yield rows[k]
}
// Tokens per second over the last `speedWindow` seconds. The oldest row counts for the part that is still inside.
export function speed(id,now=Date.now()){
 const secs=get('speedWindow'), from=now-secs*1000, sum={in:0,out:0}
 for(const r of recent(id,from,now)){
  const part=Math.min(1,(r.t+STEP-from)/STEP)
  sum.in+=(r.in??0)*part;sum.out+=(r.out??0)*part
 }
 return {in:sum.in/secs,out:sum.out/secs}
}
// When enough tokens have left the window. Rows leave it oldest first, each bit by bit over `STEP`.
function wait(id,limit,now){
 const span=get('speedWindow')*1000, most=limit*span/1000, counts=get('speedCounts'), used=new Map()
 for(const r of recent(id,now-span,now)){
  const n=(counts==='out'?0:r.in??0)+(counts==='in'?0:r.out??0)
  if(n>0)used.set(r.t,(used.get(r.t)??0)+n)
 }
 let newer=0
 for(const [t,n] of [...used].sort(([a],[b])=>b-a)){
  if(newer+n>most)return t+STEP*(1-(most-newer)/n)+span-now
  newer+=n
 }
 return 0
}
export function tooFast(id,now=Date.now()){
 const over=[['team','speedTeam'],...id?[['agent','speedAgent',id]]:[]].flatMap(([who,key,one])=>{
  const limit=get(key), ms=limit?wait(one,limit,now):0
  if(ms<=0)return []
  const s=speed(one,now), counts=get('speedCounts')
  return [{who,speed:counts==='both'?s.in+s.out:s[counts],limit,ms:Math.ceil(ms)}]
 })
 return over.sort((a,b)=>b.ms-a.ms)[0]??null
}
export function pausedFor(panel,now=Date.now()){
 const fast=tooFast(panel?.id,now)
 if(!fast)return null
 const s=Math.ceil(fast.ms/1000)
 return `waiting ${s<100?`${s}s`:`${Math.round(s/60)}m`}, ${fast.who==='team'?'team ':''}over ${fast.limit.toLocaleString('en-US')} tokens a second`
}
