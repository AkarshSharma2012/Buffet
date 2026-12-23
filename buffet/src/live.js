// What is running now, and the pull requests on GitHub. Display only: never merge or claim from this.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {color,tint,label,size,fit} from './render.js'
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
 if(p.delegated?.size)return `waiting for ${[...p.delegated].join(', ')}`
 return p.thinking?'thinking':p.tool?`using ${p.tool}`:'writing'
}
const split=(left,right,width)=>{
 const used=left.reduce((n,[t])=>n+size(t),0), note=fit(right[0],Math.max(0,width-used-1))
 return [...left,[' '.repeat(Math.max(1,width-used-size(note))),''],[note,right[1]]]
}
export function liveRows(panels,queue,width,now=Date.now()){
 const rows=[[['Running now',color.bright]]]
 const active=[...panels.values()].filter(p=>p.provider&&(p.proc||p.delegated?.size))
 for(const p of active)rows.push(split([['● ',color.good],[`${p.id} `,`1;${tint(p)}`],[fit(doing(p),Math.max(4,width-size(p.id)-11)),'']],[p.started?elapsed(now-p.started):'',color.dim],width))
 if(queue.building)rows.push([['● ',color.good],[fit(queue.building,width-2),'']])
 if(!active.length&&!queue.building)rows.push([['Nothing running',color.dim]])
 const repos=queue.live?.repos
 rows.push([],[['Pull requests',color.bright]])
 if(!repos)rows.push([['Checking GitHub…',color.dim]])
 else if(!repos.length)rows.push([['Set a repo with /repo OWNER/NAME',color.dim]])
 for(const {repo,prs,error} of repos??[]){
 rows.push([[fit(repo,width),color.dim]])
 if(error)rows.push([[fit(`× ${error}`,width),color.bad]])
 else if(!prs.length)rows.push([[fit('No open pull requests',width),color.dim]])
 for(const pr of prs){
 const d=describe(pr), head=`#${pr.number} `
 rows.push(split([[`${d.icon} `,d.tone],[head,color.bright],[fit(pr.title,Math.max(4,width-size(head)-size(d.text)-3)),'']],[d.text,d.tone],width))
 }
 }
 return rows
}
