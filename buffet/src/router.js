// Decides which agent should get a task, and when an agent should move to the other plan.
import {KEY_PROVIDERS} from './keys.js'
const FAMILIES={
 haiku:{tier:1,good:['write','test']},luna:{tier:1,good:['write','test']},
 sonnet:{tier:2,good:['code','test','write']},terra:{tier:2,good:['code','test','write']},
 opus:{tier:3,good:['code','design','review','research']},sol:{tier:3,good:['code','design','review','research']},
 fable:{tier:3,good:['design','research','write','review']},astra:{tier:3,good:['design','research','write','review']}}
const TWINS={opus:'sol',fable:'astra',sonnet:'terra',haiku:'luna'}
const CODEX=new Set(Object.values(TWINS))
// For models outside those families, by how strong they are.
const GOOD={1:['write','test'],2:['code','test','write'],3:['code','design','review','research']}
const NAMES={1:'small',2:'medium',3:'big'}
const SIZES={small:1,medium:2,large:3}
// What jcode runs on when no model is picked.
const DEFAULT={claude:'opus',openai:'sol'}
const PLANS={claude:'Claude',openai:'Codex'}, HOUR=3600000
const EFFORT={low:-0.3,medium:0,high:0.1,xhigh:0.2,max:0.3}
const own=(map,key)=>typeof key==='string'&&Object.hasOwn(map,key)?map[key]:undefined
const wordsOf=text=>String(text??'').toLowerCase().match(/[\p{L}\p{N}]+/gu)??[]
const familyOf=(model,provider)=>model?wordsOf(model).find(w=>Object.hasOwn(FAMILIES,w)):own(DEFAULT,provider)
function hinted(model){
 const words=wordsOf(model), has=list=>words.some(w=>list.includes(w))
 // "70b" is a size in billions, and "8x22b" is eight parts of 22.
 const sizes=words.map(w=>/^(?:(\d+)x)?(\d+)b$/.exec(w)).filter(Boolean).map(m=>(+m[1]||1)*+m[2]), most=Math.max(0,...sizes)
 if(has(['mini','nano','lite','flash','small'])||most&&most<=14)return 1
 return has(['pro','max','large'])||most>=70?3:2
}
export function strength(model,provider){
 const known=own(FAMILIES,familyOf(model,provider)), tier=known?.tier??hinted(model)
 return {tier,name:NAMES[tier],good:[...known?.good??GOOD[tier]]}
}
const modelOf=panel=>panel.model??panel.actual
const percent=n=>Number.isFinite(n)?Math.min(100,Math.max(0,n)):undefined
// Percent of the plan this agent can still use, or undefined when unknown. A shared grant is someone else's plan.
function leftOf(panel,ctx){
 if(!own(PLANS,panel.provider))return undefined
 const known=[panel.quota,panel.shared?undefined:ctx.forecast?.[panel.provider]?.left].map(percent).filter(n=>n!==undefined)
 return known.length?Math.min(...known):undefined
}
const LITTLE=new Set('a an the and or of for to in on with all my do is it this that work task agent'.split(' '))
// "Tests", "tester" and "testing" are the same word here.
const stem=w=>w.replace(/^(.{3,}?)(?:ings?|ers?|ed|es|s|e)$/u,'$1')
const stems=text=>new Set(wordsOf(String(text??'').slice(0,4000)).filter(w=>w.length>1&&!LITTLE.has(w)).map(stem))
function jobHits(task,panel){
 const job=stems(typeof panel.job==='string'?panel.job:'')
 if(!job.size)return 0
 const about=stems(`${task.kind??''} ${task.title??''} ${String(task.text??'').slice(0,4000)}`)
 return [...job].filter(w=>about.has(w)).length
}
// From -1 to 1. A few results count a little, so one failure does not rule an agent out.
function past(panel,record){
 const count=n=>Number.isFinite(n)&&n>0?n:0
 for(const key of [panel.id,modelOf(panel)]){
  const r=own(record??{},key), ok=count(r?.ok), failed=count(r?.failed)
  if(ok+failed)return (ok+1)/(ok+failed+2)*2-1
 }
 return 0
}
const wants=task=>own(SIZES,task.size)??2
export function score(task,panel,ctx={}){
 const {tier,good}=strength(modelOf(panel),panel.provider), want=wants(task)
 const gap=tier+(own(EFFORT,panel.effort)??0)-want
 // Too weak costs more than too strong. Nothing is too strong for a large task.
 let points=gap<0?gap*20:want===3?0:gap*-12
 if(good.includes(task.kind))points+=8
 const hits=jobHits(task,panel)
 if(hits)points+=Math.min(16,7+hits*3)
 points+=past(panel,ctx.record)*10
 const left=leftOf(panel,ctx)
 // A key costs real money, so a plan with usage left goes first.
 const paid=!own(PLANS,panel.provider)&&!own(KEY_PROVIDERS,panel.provider)?.local
 points+=left===undefined?(paid?0:5):left/10
 if(left<5)points-=50
 // Orchestrators stay free to talk with the user.
 if(panel.parent)points+=6
 return points
}
const canWork=(panel,ctx)=>!!panel.provider&&!panel.closed&&panel.quota!==0&&!ctx.busy?.(panel)&&!ctx.limited?.(panel)
export function choose(task,panels,ctx={}){
 const all=[...panels.values()].filter(p=>p?.provider)
 const usage=p=>{const left=leftOf(p,ctx);return left===undefined?'':`, ${Math.round(left)}% of ${PLANS[p.provider]} left`}
 if(task.pinned&&task.agent){
  const agent=all.find(p=>String(p.id).toLowerCase()===String(task.agent).toLowerCase())
  return agent&&canWork(agent,ctx)?{agent,why:`picked for this task${usage(agent)}`}:null
 }
 let best,top=-Infinity
 const free=all.filter(p=>!p.chief&&canWork(p,ctx))
 for(const p of free){const points=score(task,p,ctx);if(points>top){top=points;best=p}}
 if(!best)return null
 const tierOf=p=>strength(modelOf(p),p.provider).tier, tier=tierOf(best), want=wants(task)
 const alone=tier<want&&!free.some(p=>tierOf(p)>tier)?', nothing bigger is free':''
 const job=jobHits(task,best)?`, its job is ${best.job.slice(0,30)}`:''
 return {agent:best,why:`${NAMES[tier]} model for a ${own(SIZES,task.size)?task.size:'medium'} task${alone}${job}${usage(best)}`}
}
// The equal of a model on the other plan, or null for a model without one.
export function twin(model){
 const family=familyOf(model)
 if(!family)return null
 return CODEX.has(family)?{provider:'claude',family:Object.keys(TWINS).find(k=>TWINS[k]===family)}:{provider:'openai',family:TWINS[family]}
}
export function poolMove(panel,ctx={}){
 // A shared grant only works on the plan it was given for.
 if(!own(PLANS,panel?.provider)||panel.shared)return null
 const provider=panel.provider==='claude'?'openai':'claude', from=PLANS[panel.provider], to=PLANS[provider]
 const mine=leftOf(panel,ctx), theirs=percent(ctx.forecast?.[provider]?.left), plan=ctx.forecast?.[panel.provider]
 if(mine===undefined||theirs===undefined||theirs-mine<10)return null
 const early=Number.isFinite(plan?.emptyAt)&&Number.isFinite(plan.resetsAt)&&plan.resetsAt-plan.emptyAt>HOUR
 if(mine>3&&!early)return null
 const model=modelOf(panel), family=familyOf(model,panel.provider)??['haiku','sonnet','opus'][strength(model).tier-1]
 return {provider,family:CODEX.has(family)===(provider==='openai')?family:twin(family).family,
  why:`${from} ${mine<=3?`has ${Math.round(mine)}% left`:'would run out before it resets'}, ${to} has ${Math.round(theirs)}%`}
}
// Both plans as one. `first` is the plan that runs out first.
export function pooled(ctx={}){
 const plans=Object.keys(PLANS).map(p=>({name:PLANS[p],...ctx.forecast?.[p],left:percent(ctx.forecast?.[p]?.left)})).filter(p=>p.left!==undefined)
 if(!plans.length)return null
 const end=p=>Number.isFinite(p.emptyAt)&&!(p.resetsAt<=p.emptyAt)?p.emptyAt:Infinity
 const first=plans.reduce((a,b)=>end(b)<end(a)||end(a)===end(b)&&b.left<a.left?b:a)
 return {left:plans.reduce((n,p)=>n+p.left,0)/plans.length,of:plans.map(p=>p.name),first:first.name}
}
