import {clean,build,meter} from './builder.js'
import {github} from './github.js'
export function rank(agents,except){
 return agents.filter(a=>a.left>0&&a.quota!==0&&a.provider!==except?.provider).sort((a,b)=>(b.quota??-1)-(a.quota??-1)||b.left-a.left)
}
export async function plan(agents,ask,goal){
 for(const leader of rank(agents)){
 leader.lines.push('Planning goal')
 try{
 const {tasks}=await ask(leader,{goal:clean(goal),instruction:'Return {"tasks":[{"title":"specific task","file":"relative/path.js"}]}. 1-20 independent tasks targeting distinct JS scripts, JSON or Markdown files. No dependencies.'})
 if(!Array.isArray(tasks)||!tasks.length||tasks.length>20||new Set(tasks.map(t=>t.file)).size!==tasks.length)throw Error('plan')
 return tasks.map(t=>{
 if(!/^(?:[\w-]+\/)*[\w-]+\.(js|md|json)$/.test(t.file))throw Error('path')
 return {file:clean(t.file),title:clean(t.title).slice(0,160)}
 })
 }catch{leader.lines.push('Handing off goal')}
 }
 throw Error('planning failed')
}
export async function dispatch({config,panels,goal,signal,run,finish}){
 if(![config.maxOpen,config.limit,config.budget,config.reviewers,...config.accounts.map(a=>a.total)].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('limits')
 if(config.accounts.some(a=>!/^([A-QS-Z])\d+$/.test(a.id))||new Set(config.accounts.map(a=>a.id)).size!==config.accounts.length)throw Error('agents')
 const agents=config.accounts.map(a=>panels.get(a.id))
 const g=github(config.repo,signal), ask=meter(config,agents,signal,run)
 const pending=await plan(agents,ask,goal)
 await g.init()
 do{
 const team=rank(agents).slice(0,Math.min(config.limit,config.maxOpen,pending.length))
 if(!team.length)throw Error('capacity')
 team[0].lines.push(`Leading ${pending.length} remaining`)
 const jobs=await Promise.all(team.map(async agent=>{
 const task=pending.shift()
 const job={...task,agent,...await g.claim(await g.create(task.title),agent.id)}
 agent.lines.push(`Claimed #${job.n}`)
 await build(g,ask,job)
 return job
 }))
 if(!finish)return jobs
 await finish({g,agents,jobs,ask,signal,panels,config})
 }while(pending.length)
}
