// API key providers and daily token limits. Keys never pass through Buffet: jcode asks for them and stores them.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {validModel} from './models.js'
import {color,fit,size} from './render.js'
import {get} from './settings.js'
import {total} from './stats.js'
// `jcode` is what jcode takes after --provider. `status` is its name in `jcode auth status`, where that differs.
export const KEY_PROVIDERS={
 'anthropic-api':{jcode:'anthropic-api',label:'Claude API',aliases:['claude-api','anthropic-key','claude-key']},
 'openai-api':{jcode:'openai-api',label:'OpenAI API',aliases:['openai-key','openai-platform','gpt-api']},
 openrouter:{jcode:'openrouter',label:'OpenRouter',aliases:['open-router']},
 'gemini-api':{jcode:'gemini-api',label:'Gemini API',aliases:['gemini','gemini-key','google-ai-studio','ai-studio']},
 groq:{jcode:'groq',label:'Groq',aliases:[]},
 mistral:{jcode:'mistral',label:'Mistral',aliases:['mistralai']},
 deepseek:{jcode:'deepseek',label:'DeepSeek',aliases:['deep-seek']},
 xai:{jcode:'xai',label:'xAI',aliases:['x.ai','x-ai','grok']},
 togetherai:{jcode:'together-ai',status:'togetherai',label:'Together AI',aliases:['together']},
 fireworks:{jcode:'fireworks',label:'Fireworks',aliases:['fireworks-ai','fireworks.ai']},
 cerebras:{jcode:'cerebras',label:'Cerebras',aliases:[]},
 perplexity:{jcode:'perplexity',label:'Perplexity',aliases:['pplx']},
 kimi:{jcode:'kimi',label:'Kimi',aliases:['kimi-code','kimi-coding']},
 zai:{jcode:'zai',label:'Z.AI',aliases:['z-ai']},
 'nvidia-nim':{jcode:'nvidia-nim',label:'NVIDIA NIM',aliases:['nvidia','nim']},
 huggingface:{jcode:'hugging-face',status:'huggingface',label:'Hugging Face',aliases:['hf']},
 ollama:{jcode:'ollama',label:'Ollama',aliases:[],local:true},
 lmstudio:{jcode:'lmstudio',label:'LM Studio',aliases:['lm-studio'],local:true}}
const plain=word=>String(word??'').trim().toLowerCase().replace(/[\s_]+/g,'-')
export function findKeyProvider(word){
 const want=plain(word)
 return Object.keys(KEY_PROVIDERS).find(name=>{const p=KEY_PROVIDERS[name];return [name,p.jcode,plain(p.label),...p.aliases].includes(want)})
}
const KINDS=['API key','API key / CLI','OAuth','device code','CLI','local endpoint']
// Later columns can hold account names, so only the first three are read.
export function readAuth(text){
 const auth={}
 for(const line of String(text??'').split(/\r?\n/)){
  const [id,state,kind]=line.split('\t').map(s=>s.trim())
  const name=Object.keys(KEY_PROVIDERS).find(n=>(KEY_PROVIDERS[n].status??KEY_PROVIDERS[n].jcode)===id)
  if(name&&state)auth[name]={ready:state==='available',how:KINDS.includes(kind)?kind:'other'}
 }
 return auth
}
// An empty object means jcode did not answer, which is not the same as having no keys.
export async function keyStatus(run=promisify(execFile)){
 try{return readAuth((await run('jcode',['auth','status'],{timeout:30000,windowsHide:true})).stdout)}catch{return {}}
}
export function loginCommand(name){
 const id=findKeyProvider(name)
 if(!id)throw Error('there is no API key provider with that name')
 return {bin:'jcode',args:['login','--provider',KEY_PROVIDERS[id].jcode]}
}
export async function keyModels(name,run=promisify(execFile)){
 const id=findKeyProvider(name)
 if(!id)return []
 try{
  const {stdout,stderr}=await run('jcode',['--provider',KEY_PROVIDERS[id].jcode,'model','list'],{timeout:30000,windowsHide:true,maxBuffer:8000000})
  // With the local app closed, jcode warns and lists a stand-in model that would not run.
  if(KEY_PROVIDERS[id].local&&/failed to refresh/i.test(stderr??''))return []
  return [...new Set(String(stdout??'').split(/\r?\n/).map(l=>l.trim()).filter(validModel))]
 }catch{return []}
}
// Tokens as people write them: 200k, 1.5m, 50,000. `off` gives null, and anything else that is not an amount gives undefined.
export function parseTokens(text){
 const word=String(text??'').trim().toLowerCase()
 if(['off','none','no'].includes(word))return null
 const m=/^(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?\s*([km]?)$/.exec(word)
 const n=m?Math.round(+(m[1].replaceAll(',','')+(m[2]??''))*{'':1,k:1000,m:1000000}[m[3]]):0
 return Number.isSafeInteger(n)&&n>0?n:undefined
}
// Tokens an agent may use per day, or null for no limit. Switched off is Infinity, which a saved file holds as null.
export function limitOf(panel,config){
 if(!panel?.provider)return null
 const limits=config?.limits, set=limits&&typeof limits==='object'&&Object.hasOwn(limits,panel.id)?limits[panel.id]:undefined
 if(set===null||set===Infinity)return null
 if(Number.isFinite(set)&&set>0)return set
 // A key costs real money. A plan or a model on this computer does not.
 const plan=['claude','openai'].includes(panel.provider), free=plan||Object.hasOwn(KEY_PROVIDERS,panel.provider)&&KEY_PROVIDERS[panel.provider].local
 return (free?plan&&get('agentDaily'):get('keyDaily'))||null
}
const dayOf=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
// All agents together, also ones that are gone by now.
export function teamFull(now=Date.now()){
 const most=get('teamDaily'), used=most?total(new Date(now).setHours(0,0,0,0),now):0
 return !!most&&used>=most
}
// Says which limit for the day is reached, or null.
export function limitHit(panel,config,now=Date.now()){
 const says=(who,n,how)=>`${who} reached its limit of ${n.toLocaleString('en-US')} tokens for today. ${how} changes it`
 if(panel?.provider&&teamFull(now))return says('The team',get('teamDaily'),'/set teamDaily')
 const limit=limitOf(panel,config), today=panel?.today
 if(limit===null||today?.day!==dayOf(now))return null
 const count=n=>Number.isFinite(n)&&n>0?n:0
 return count(today.tokensIn)+count(today.tokensOut)>=limit?says(panel.id,limit,`/limit ${panel.id}`):null
}
export const overLimit=(panel,config,now)=>!!limitHit(panel,config,now)
function row(parts,width){
 let room=Math.max(0,width)
 return parts.map(([text,sgr])=>{const cut=fit(text,room);room-=size(cut);return [cut,sgr]}).filter(([text])=>text)
}
export function keyRows(status,width){
 const known=status&&typeof status==='object'?status:{}, names=Object.keys(KEY_PROVIDERS), ready=n=>Object.hasOwn(known,n)&&known[n]?.ready===true
 if(!names.some(n=>Object.hasOwn(known,n)))return [row([['jcode has not said which keys are set up',color.dim]],width)]
 const wide=(list)=>Math.max(...list.map(size)), a=wide(names.map(n=>KEY_PROVIDERS[n].label)), b=wide(names)
 return [...names.filter(ready),...names.filter(n=>!ready(n))].map(n=>{
  const p=KEY_PROVIDERS[n], on=ready(n)
  return row([[on?'● ':'○ ',on?color.good:color.dim],[p.label.padEnd(a)+'  ',on?color.bright:''],[n.padEnd(b)+'  ',color.dim],
   [on?(p.local?'ready, runs on this computer':'ready'):p.local?'not set up, needs no key':'not set up',on?color.good:color.dim]],width)
 })
}
