import {promisify} from 'node:util'
import {execFile} from 'node:child_process'
export function applyUsage(agents,providers){
 for(const a of agents){
 if(a.shared)continue
 const alias=a.provider==='openai'?/^(OpenAI|Codex)(?: |$)/i:/^(Anthropic|Claude)(?: |$)/i
 const matches=providers.filter(p=>alias.test(p.provider_name)&&!p.error)
 const used=matches.length===1?matches[0].limits?.map(l=>l.usage_percent):null
 if(used?.length&&used.every(n=>Number.isFinite(n)&&n>=0&&n<=100))a.quota=Math.floor(100-Math.max(...used))
 else delete a.quota
 }
}
export async function refresh(agents){
 try{
 const {stdout}=await promisify(execFile)('jcode',['usage','--json'],{timeout:15000})
 applyUsage(agents,JSON.parse(stdout).providers)
 }catch{applyUsage(agents,[])}
}
