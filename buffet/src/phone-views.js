// What the phone shows for Tasks, Map, Usage, Graphs, Log, PRs and Settings: the numbers behind the same
// tabs on the computer, so the app can draw them in its own way.
import {accuracy,overall,runway,span} from './forecast.js'
import {graphData,RANGES} from './graphs.js'
import {KEY_PROVIDERS,limitOf} from './keys.js'
import {describe,stateOf} from './live.js'
import {own} from './chat.js'
import {events,icons} from './log.js'
import {speed} from './pace.js'
import {SETTINGS,changed,get,show} from './settings.js'
import {blockedBy,findTask} from './board.js'
import {ownFolder} from './folders.js'
import {guessText,limitText,pace,PLANS,short,tokens} from './usage-view.js'
const time=t=>new Date(t).toTimeString().slice(0,8)
const agentsOf=app=>[...app.panels.values()].filter(p=>p.provider&&!p.closed)
const day=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
// Half an emoji at the end would show as a question mark.
export const oneLine=text=>text.replace(/\s+/g,' ').trim().slice(0,160).replace(/[\ud800-\udbff]$/,'')
// The last thing said in a chat. A mark in front stays, so the app can tell who said it. Tools and arrows are only
// Buffet's notes. A phone asks all the time, so this looks no further back than its chat goes.
function lastSaid({lines}){
 for(const l of lines.slice(-150).reverse()){
  const row=/^[⚙→←].*$/.test(l)?'':String(l).split('\n').find(r=>r.trim()&&!/^\s*```/.test(r))
  // Only the first sign of a line is a mark. One further on belongs to the answer, so it gets a space here too.
  if(row)return own(l)===l?own(oneLine(row)):oneLine(row)
 }
 return ''
}
const VIEWS={
 Tasks({board},{only}){
  // The long texts of a task only go along when the phone opens that one.
  const t=findTask(board,only)
  return {waits:Object.fromEntries(board.tasks.filter(t=>t.status==='waiting').map(t=>[t.id,blockedBy(board,t).map(b=>b.id??b)]).filter(([,l])=>l.length)),
   ...t&&{task:{id:t.id,text:t.text.slice(0,4000),result:(t.result??'').slice(0,4000),why:t.why??'',note:t.note??'',size:t.size,kind:t.kind,after:t.after,swarm:t.swarm??'',
    steps:t.steps?{done:t.steps.done,total:t.steps.total}:null,took:t.started!=null&&t.ended!=null?span(t.ended-t.started):''}}}
 },
 Map:(app,_,now)=>({agents:agentsOf(app).map(p=>{
  const s=stateOf(p,now)
  return {id:p.id,text:s.text,time:s.time,active:!!s.active,warn:s.icon==='!'||s.icon==='×',effort:p.effort??'auto',speed:p.speed??'',link:p.tasked&&p.tasked!=='Chat'?'down':p.reported?'up':'',folder:ownFolder(p)?'own':'shared',last:lastSaid(p)}
 })}),
 Usage(app,_,now){
  const {board,forecast,panels,config,auth}=app, o=overall(board,forecast,app.engine.lanes(),now), a=accuracy(forecast), s=speed()
  return {
   all:o.total?{pct:Math.round(o.pct),done:o.done,total:o.total,running:o.running,stuck:o.stuck,left:o.ms>0?span(o.ms):'',range:o.ms>0?`${span(o.low)} to ${span(o.high)}`:''}:null,
   guess:a?guessText(a):'A rough guess until 3 tasks have finished',
   plans:Object.entries(PLANS).map(([id,name])=>{const r=runway(forecast,id,now);return r?{name,left:Math.floor(r.left),pace:pace(r,now)[0],window:r.window,resets:r.resetsAt==null?'':span(r.resetsAt-now)}:{name}}),
   pool:!!config?.pool,
   speed:{in:short(s.in),out:short(s.out),limit:limitText('out')||limitText('in')},
   agents:agentsOf(app).flatMap(p=>{
    const t=p.today?.day===day(now)?p.today:{}, into=t.tokensIn||0, out=t.tokensOut||0, cap=limitOf(p,config??{})||0
    return into||out||t.tasks||cap?[{id:p.id,tasks:t.tasks||0,in:tokens(into),out:tokens(out),time:span(t.ms||0),pct:cap?Math.floor(100*(into+out)/cap):null,cap:cap?tokens(cap):''}]:[]
   }),
   keys:Object.entries(KEY_PROVIDERS).filter(([n])=>auth?.[n]?.ready===true).map(([,p])=>p.label)
  }
 },
 Graphs({panels},{range,only}){
  const graph={range:Object.hasOwn(RANGES,range??'')?range:undefined,agent:panels.get(only)?.provider?only:undefined}, g=graphData(graph,40)
  return {ranges:Object.keys(RANGES),range:g.range,span:RANGES[g.range],only:graph.agent??'',
   charts:g.charts.map(c=>({name:c.name,note:c.note,limit:c.limit??'',unit:c.unit??'',top:c.top??0,values:c.values.map(v=>Number.isFinite(v)?Math.round(v*100)/100:0)})),
   agents:g.busiest.map(a=>({id:a.id,pct:Math.round(100*(a.in??0)/g.most),in:tokens(a.in??0),out:tokens(a.out??0)}))}
 },
 Log:()=>({events:events.slice(-150).map(e=>({t:time(e.t),id:e.id,kind:e.kind,icon:icons[e.kind]??'·',text:e.text}))}),
 PRs({panels}){
  const repos=panels.get('Queue')?.live?.repos
  return {repos:repos?.map(({repo,prs,error})=>({repo,error:error??'',prs:prs.map(p=>{const d=describe(p);return {number:p.number,title:p.title,text:d.text,icon:d.icon}})}))??null}
 },
 Settings:()=>({settings:SETTINGS.map(s=>({key:s.key,group:s.group,name:s.name,desc:s.desc,type:s.type,on:s.type==='switch'?get(s.key):null,value:show(s.key),changed:changed(s.key),options:s.options}))})
}
export const phoneView=(app,name,options={},now=Date.now())=>Object.hasOwn(VIEWS,name)?{name,...VIEWS[name](app,options,now)}:{name}
