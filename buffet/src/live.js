// What is running now, and the pull requests on GitHub. Display only: never merge or claim from this.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {color,tint,size,fit} from './render.js'
import {runsOn} from './models.js'
import {subsOf} from './team.js'
import {events,logRows} from './log.js'
import {boardRows} from './board.js'
import {overall,progress,span,usageRows} from './forecast.js'
import {keyRows,limitOf} from './keys.js'
import {graphRows,sparkRows} from './graphs.js'
import {hasWork,speedRows} from './usage-view.js'
import {pausedFor} from './pace.js'
const exec=promisify(execFile)
const DAY=86400000
export const repoFrom=url=>/github\.com[:/]([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(String(url).trim())?.[1]
export async function folderRepo(cwd,run=exec){
 try{return repoFrom((await run('git',['-C',cwd,'remote','get-url','origin'],{timeout:5000,windowsHide:true})).stdout)}catch{return undefined}
}
export function describe(pr){
 if(pr.state==='MERGED')return {icon:'●',tone:color.brand,text:'merged'}
 const checks=pr.statusCheckRollup??[]
 const result=c=>c.conclusion||(c.status&&c.status!=='COMPLETED'?'':c.state)||''
 const bad=checks.filter(c=>['FAILURE','ERROR','TIMED_OUT','CANCELLED','ACTION_REQUIRED','STARTUP_FAILURE'].includes(result(c))).length
 const going=checks.filter(c=>['','PENDING','EXPECTED'].includes(result(c))).length
 if(bad)return {icon:'×',tone:color.bad,text:`${bad} failed`}
 if(pr.mergeable==='CONFLICTING')return {icon:'×',tone:color.bad,text:'conflicts'}
 if(going)return {icon:'●',tone:color.warn,text:`checks ${checks.length-going}/${checks.length}`}
 if(pr.isDraft)return {icon:'○',tone:color.dim,text:'draft'}
 if(pr.reviewDecision==='CHANGES_REQUESTED')return {icon:'×',tone:color.warn,text:'changes asked'}
 if(pr.reviewDecision==='APPROVED')return {icon:'●',tone:color.good,text:'approved'}
 return checks.length?{icon:'●',tone:color.good,text:'passed'}:{icon:'○',tone:color.dim,text:'open'}
}
const FIELDS='number,title,state,isDraft,statusCheckRollup,reviewDecision,mergeable,mergedAt'
export async function pollPRs(live,repos,run=exec,now=Date.now()){
 const get=async(repo,state,limit)=>JSON.parse((await run('gh',['pr','list','-R',repo,'--state',state,'--limit',limit,'--json',FIELDS],{timeout:20000,maxBuffer:8000000,windowsHide:true})).stdout)
 live.repos=await Promise.all([...new Set(repos.filter(Boolean).map(r=>r.toLowerCase()))].map(async key=>{
 const repo=repos.find(r=>r?.toLowerCase()===key)
 try{
 const [open,merged]=await Promise.all([get(repo,'open','20'),get(repo,'merged','5')])
 return {repo,prs:[...open,...merged.filter(p=>now-Date.parse(p.mergedAt)<DAY)]}
 }catch(error){
 const old=live.repos?.find(r=>r.repo===repo)
 return {repo,prs:old?.prs??[],error:/resolve to a Repository|404|Not Found/i.test(error?.stderr??'')?'not found, or no access':'GitHub did not answer'}
 }
 }))
}
export const elapsed=ms=>{const s=Math.max(0,Math.floor(ms/1000));return s<60?`${s}s`:s<3600?`${Math.floor(s/60)}m ${s%60}s`:`${Math.floor(s/3600)}h ${Math.floor(s%3600/60)}m`}
export function doing(p){
 if(p.syncing)return p.syncing
 if(p.delegated?.size)return `waiting for ${[...p.delegated].join(', ')}`
 const work=p.thinking?'thinking':p.tool?`${p.tool} ${p.detail??''}`.trim():'writing'
 return p.tasked==='Chat'?'in team chat':work
}
export function stateOf(p,now=Date.now()){
 if(p.proc||p.syncing||p.delegated?.size)return {icon:'●',text:doing(p),time:p.started?elapsed(now-p.started):'',tone:color.good,active:true}
 const held=hasWork(p)&&pausedFor(p,now)
 if(held)return {icon:'!',text:held,time:'',tone:color.warn}
 if(p.quota===0)return {icon:'×',text:'out of usage',time:'',tone:color.bad}
 if(p.waiting)return {icon:'!',text:`${p.waiting} file${p.waiting===1?'':'s'} to bring over`,time:'',tone:color.warn}
 if(p.reported)return {icon:'√',text:'reported back',time:'',tone:color.good}
 return {icon:'○',text:'idle',time:'',tone:color.dim}
}
const what=p=>p.job||((p.tasked||p.reported)&&p.label)||''
const pad=(row,width)=>[...row,[' '.repeat(Math.max(0,width-row.reduce((n,[t])=>n+size(t),0))),'']]
const split=(left,right,width)=>{
 const used=left.reduce((n,[t])=>n+size(t),0), end=fit(right[0],Math.max(0,width-used-1))
 return [...left,[' '.repeat(Math.max(1,width-used-size(end))),''],[end,right[1]]]
}
const tops=panels=>[...panels.values()].filter(p=>p.provider&&!p.parent&&!p.chief&&!p.closed)
// Work flows down a bright arrow. A finished report points back up.
const link=p=>p.tasked&&p.tasked!=='Chat'?['━►',color.brand]:p.reported?['◄─',color.good]:['─►',color.edge]
// You talk to the Chief, and the Chief steers everyone below.
function youRow(panels,width,now){
 const chief=panels.get('Chief'), you=['You',`1;${color.brand}`]
 if(!chief||chief.closed)return [you]
 const s=stateOf(chief,now), on=s.active
 return split([you,[on?' ━► ':' ─► ',on?color.brand:color.edge],['Chief ',`1;${tint(chief)}`],[fit(runsOn(chief),Math.max(0,width-32)),color.dim]],[`${s.icon} ${s.text}${s.time?' '+s.time:''}`,s.tone],width)
}
export function treeRows(panels,width,now=Date.now()){
 const rows=[youRow(panels,width,now)], list=tops(panels)
 const add=(p,lead,last)=>{
  const s=stateOf(p,now), [arrow,tone]=p.parent?link(p):p.proc||p.delegated?.size?['━►',color.brand]:['─►',color.edge]
  const head=[[lead+(last?'└':'├'),color.edge],[arrow+' ',tone],[p.id+' ',`1;${tint(p)}`]]
  const room=width-size(lead)-size(p.id)-5, time=s.time?' '+s.time:'', status=fit(`${s.icon} ${s.text}`,Math.max(6,Math.min(room-size(time),room>>1)))+time
  rows.push(split([...head,[fit(what(p)||runsOn(p),Math.max(0,room-size(status)-1)),what(p)?'':color.dim]],[status,s.tone],width))
 }
 list.forEach((p,k)=>{
  const last=k===list.length-1, subs=subsOf(panels,p.id)
  add(p,'',last)
  subs.forEach((q,n)=>add(q,last?'   ':'│  ',n===subs.length-1))
 })
 if(!list.length)rows.push([[fit('No open agents. /open A1 brings one back',width),color.dim]])
 return rows
}
// The full map: boxes joined by arrows, you on the left and sub agents on the right. Cards shrink as
// the team grows. Null when even the small ones do not fit.
export function mapRows(panels,width,height,now=Date.now()){
 const list=tops(panels), W=Math.min(46,(width-16)>>1)
 const high=list.reduce((n,p)=>n+Math.max(1,subsOf(panels,p.id).length),0), step=[5,4,3].find(n=>high*n<=height+(n===5))
 if(W<28||!step||!list.length)return null
 const tall=Math.min(4,step)
 const card=(p,line)=>{
  const s=stateOf(p,now), edge=s.active?tint(p):color.edge, inner=W-4
  if(line===0){const t=fit(` ${p.id} ${what(p)} `.replace(/ +/g,' '),W-4);return [['╭─',edge],[t,`1;${tint(p)}`],['─'.repeat(W-3-size(t))+'╮',edge]]}
  if(line===tall-1)return [['╰'+'─'.repeat(W-2)+'╯',edge]]
  const body=tall===3?split([[fit(`${s.icon} ${s.text}`,inner-size(runsOn(p))-size(s.time)-3),s.tone],[s.time?' '+s.time:'',color.dim]],[runsOn(p),color.dim],inner)
   :line===1?split([[fit(`${runsOn(p)} · ${p.effort??'auto'} effort${p.speed?` · ${p.speed}`:''}`,inner),'']],[p.quota==null?'':`${p.quota}%`,color.dim],inner)
   :split([[fit(`${s.icon} ${s.text}`,inner-size(s.time)-1),s.tone]],[s.time,color.dim],inner)
  return [['│ ',edge],...pad(body,inner),[' │',edge]]
 }
 const rows=[]
 list.forEach((p,k)=>{
  const subs=subsOf(panels,p.id), blocks=Math.max(1,subs.length), on=p.proc||p.delegated?.size
  for(let r=0;r<blocks*step;r++){
   const b=Math.floor(r/step), line=r%step, first=k===0, last=k===list.length-1, row=[]
   // The line from you down to every orchestrator.
   if(r===1)row.push([first?'You ':'    ',`1;${color.brand}`],[first?(last?'─':'┬'):last?'└':'├',color.edge],[on?'━► ':'─► ',on?color.brand:color.edge])
   else row.push([first&&r<1||last&&r>1?'        ':'    │   ',color.edge])
   row.push(...(r<tall?card(p,r):[[' '.repeat(W),'']]))
   if(subs.length){
    const only=blocks===1, mine=line===1&&subs[b], under=r>1&&r<(blocks-1)*step+1
    if(mine){const [arrow,tone]=link(mine);row.push([b?'   '+(b===blocks-1?'└':'├'):only?'────':'───┬',color.edge],[arrow==='◄─'?'◄──':arrow==='━►'?'━━►':'──►',tone],[' ',''])}
    else row.push([under?'   │    ':'        ',color.edge])
    if(line<tall)row.push(...card(subs[b],line))
   }
   rows.push(row)
  }
 })
 if(step>tall)rows.pop()
 return rows
}
export function prRows(live,width,most=Infinity){
 const repos=live?.repos, rows=[]
 if(!repos)return [[['Checking GitHub…',color.dim]]]
 if(!repos.length)return [[[fit('Set a repo with /repo OWNER/NAME',width),color.dim]]]
 for(const {repo,prs,error} of repos){
  rows.push([[fit(repo,width),color.dim]])
  if(error)rows.push([[fit(`× ${error}`,width),color.bad]])
  else if(!prs.length)rows.push([[fit('No open pull requests',width),color.dim]])
  for(const pr of prs.slice(0,most)){
   const d=describe(pr), head=`#${pr.number} `
   rows.push(split([[`${d.icon} `,d.tone],[head,color.bright],[fit(pr.title,Math.max(4,width-size(head)-size(d.text)-3)),'']],[d.text,d.tone],width))
  }
  if(prs.length>most)rows.push([[fit(`+${prs.length-most} more in the PRs tab`,width),color.dim]])
 }
 return rows
}
export const TABS=['All','Tasks','Team','Usage','Graphs','PRs','Log','Settings']
// How the board looks right now: the whole of it, and one running task.
export const totals=(app,now=Date.now())=>app?.board.tasks.length?overall(app.board,app.forecast,app.engine.lanes(),now):null
export const taskNow=(app,id,now=Date.now())=>{const t=id&&app?.board.tasks.find(t=>t.id===id);return t?.status==='running'?{...progress(t,now),task:t}:null}
export const leftText=(o,paused)=>paused?'paused':o.ms>0?`~${span(o.ms)} left`:''
// What the Live panel shows for its current tab. `tail` rows stay at the newest line.
export function liveRows(panels,queue,width,height,now=Date.now()){
 const title=text=>[[text,color.bright]], tab=queue.tab??'All'
 const build=queue.building?[[['● ',color.good],[fit(queue.building,width-2),'']]]:[]
 const room=panels.get('Chat')
 const talking=room?.talking?[[['↔ ',color.brand],[fit(`Team chat${room.speaker?`: ${room.speaker} is writing`:''}`,width-2),'']]]:[]
 if(tab==='Help')return {rows:queue.help??[]}
 const app=queue.app, look=t=>progress(t,now)
 if(tab==='Tasks')return {rows:app?boardRows(app.board,panels,width,now,look):[]}
 if(tab==='Usage')return {rows:app?[...speedRows(panels,width),[],...usageRows({state:app.forecast,panels,board:app.board,slots:app.engine.lanes(),pool:!!app.config.pool,limits:Object.fromEntries([...panels.values()].filter(p=>p.provider).map(p=>[p.id,limitOf(p,app.config)]).filter(([,n])=>n))},width,now),[],title('API keys'),...keyRows(app.auth,width)]:[]}
 if(tab==='Graphs')return {rows:graphRows(panels,queue.graph,width,height,now)}
 if(tab==='PRs')return {rows:prRows(queue.live,width)}
 if(tab==='Log')return {rows:events.length?logRows(panels,width):[[['Nothing yet',color.dim]]],tail:true}
 const extra=[...talking,...build], full=tab==='Team'&&mapRows(panels,width,height-extra.length-4,now)
 const top=[...(full||treeRows(panels,width,now)),...extra], spark=tab==='All'&&height>=14?sparkRows(width,now):[]
 if(spark.length)top.push([],...spark)
 if(tab==='All'&&app?.board.tasks.length)top.push([],title('Tasks'),...boardRows(app.board,panels,width,now,look).slice(0,Math.max(4,height>>2)))
 if(tab==='All')top.push([],title('Pull requests'),...prRows(queue.live,width,height>=30?6:3))
 const space=height-top.length-2
 if(space>=2)top.push([],title('Log'),...(events.length?logRows(panels,width,events.slice(-space)):[[['Nothing yet',color.dim]]]))
 return {rows:top}
}
