// The models each usage offers. jcode's own list is the source, so new models appear without a Buffet change.
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
// Used only until jcode answers, or when it cannot.
const FALLBACK={claude:['claude-opus-5-6','claude-sonnet-5-6','claude-fable-5-2','claude-haiku-5-5'],openai:['gpt-6.2-sol','gpt-6.3-astra','gpt-6.1-terra','gpt-6-luna']}
const DEFAULT={claude:'claude-opus-5-6'}
// Providers paid for with an API key, once the user has added one. Plans come first everywhere.
export const setKeyModels=(provider,ids)=>{if(ids.length)catalog[provider]=ids;else delete catalog[provider]}
export const providers=()=>[...new Set(['claude','openai',...Object.keys(catalog)])]
const onKey=provider=>!['claude','openai'].includes(provider)
const ORDER=['opus','sonnet','fable','haiku','sol','astra','terra','luna']
export const EFFORTS=['low','medium','high','xhigh','max']
// Jcode can set speed per run for OpenAI only. It ignores a speed the model does not offer.
// Standard is sent too, because Jcode's own default is the faster one.
export const SPEEDS={fast:'priority',ultrafast:'ultrafast'}
export const speedEnv=agent=>agent.provider==='openai'?{env:{...process.env,JCODE_OPENAI_SERVICE_TIER:Object.hasOwn(SPEEDS,agent.speed??'')?SPEEDS[agent.speed]:'off'}}:{}
let catalog=structuredClone(FALLBACK)
export const validModel=id=>typeof id==='string'&&/^[a-z\d][\w.:/[\]-]{1,79}$/i.test(id)
function read(id){
 const c=/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id), g=/^gpt-(\d+)(?:\.(\d+))?-([a-z]+)$/.exec(id)
 return c?{family:c[1],major:+c[2],minor:+(c[3]??0)}:g?{family:g[3],major:+g[1],minor:+(g[2]??0)}:null
}
export function modelName(id){
 const m=read(id??'')
 return m?`${m.family[0].toUpperCase()}${m.family.slice(1)} ${m.major}${m.minor?'.'+m.minor:''}`:id??''
}
const rankOf=f=>{const n=ORDER.indexOf(f);return n<0?ORDER.length:n}
// Newest of each family first, then everything else jcode lists.
export function modelsFor(provider){
 const known=(catalog[provider]??[]).map(id=>({id,provider,name:(onKey(provider)?provider+' ':'')+modelName(id),...read(id)}))
 const named=known.filter(m=>m.family).sort((a,b)=>rankOf(a.family)-rankOf(b.family)||a.family.localeCompare(b.family)||b.major-a.major||b.minor-a.minor)
 const newest=named.filter((m,k)=>m.family!==named[k-1]?.family)
 return [...newest.map(m=>({...m,newest:true})),...named.filter(m=>!newest.includes(m)),...known.filter(m=>!m.family)]
}
// "sonnet" means the newest Sonnet. "opus 5.5", "sol-6.2" and full ids name one model.
export function findModel(text){
 const plain=s=>String(s).toLowerCase().replace(/[\s_-]+/g,' ').trim(), want=plain(text)
 const key=providers().find(p=>onKey(p)&&p===String(text).trim().split(/\s/)[0].toLowerCase())
 if(key){
  const list=modelsFor(key), rest=String(text).trim().slice(key.length).trim().toLowerCase()
  return rest?list.find(m=>m.id.toLowerCase()===rest||m.name.toLowerCase()===`${key} ${rest}`)??list.find(m=>m.newest&&m.family===rest)??list.find(m=>m.id.toLowerCase().includes(rest)):undefined
 }
 const all=['claude','openai'].flatMap(modelsFor)
 return all.find(m=>m.id.toLowerCase()===String(text).trim().toLowerCase())??all.find(m=>m.newest&&m.family===want)??all.find(m=>plain(m.name)===want)
}
// True when at least one list came back. `failed` hears why one did not.
export async function loadModels(run=promisify(execFile),failed){
 const got=await Promise.all(['claude','openai'].map(async provider=>{
  try{
   const {stdout}=await run('jcode',['--provider',provider,'model','list'],{timeout:30000,windowsHide:true})
   const ids=stdout.split(/\r?\n/).map(l=>l.trim()).filter(l=>validModel(l)&&/^(claude|gpt|o\d|codex)/.test(l))
   if(ids.length)catalog[provider]=ids
   return ids.length>0
  }catch(error){failed?.(error)}
 }))
 return got.some(Boolean)
}
export const modelArgs=agent=>{const id=agent.model??DEFAULT[agent.provider];return id?['--model',id]:[]}
export const effortArgs=agent=>EFFORTS.includes(agent.effort)?['--effort',agent.effort]:[]
// What the agent runs on: the pick, else what jcode reported, else the default.
export const runsOn=agent=>modelName(agent.model??agent.actual??DEFAULT[agent.provider])||'Default model'
