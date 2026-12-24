import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {Script} from 'node:vm'
import os from 'node:os'
import {modelArgs,effortArgs,speedEnv} from './models.js'
import {note} from './log.js'
import {amounts,ease,spend} from './chat.js'
import {limitHit} from './keys.js'

export function clean(text){
 if(typeof text!=='string'||!text.trim()||text.length>10000)throw Error('unsafe content')
 // Scan a normalized copy, including JSON nested in a model prompt. Never rewrite source.
 const scan=text.replace(/\\+u([a-f\d]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
   .replace(/\\+(["'/])/g,'$1').normalize('NFKC')
 const credential=/gh[pousr]_|github_pat_|\bsk-|AKIA|PRIVATE KEY|[\w+/]{48}|\bBearer\s+\S|:\/\/[^\s/@]+:[^\s/@]+@|\/share\s+add\s+/i
 const assignment=/(?:password|passwd|secret|token|api[._ -]?key|authorization|private[_ -]?key)["'`]?\s*[:=]/i
 if(credential.test(scan)||assignment.test(scan))throw Error('unsafe content')
 return text
}
function finalText(stdout,expected){
 const events=stdout.trim().split(/\r?\n/).map(line=>JSON.parse(line))
 const last=events.at(-1)
 if(last?.type!=='done'||typeof last.text!=='string'||events.some(e=>
   ['error','interrupted','tool_start','tool_exec'].includes(e.type)||(e.type==='done'&&e!==last)
 ))throw Error('incomplete or unsafe provider turn')
 // jcode reports display names such as "Claude", so compare in lower case.
 const name=String(last.provider).toLowerCase(), actual=name==='anthropic'?'claude':name
 if(actual!==expected)throw Error('provider mismatch')
 return last
}
export function meter(config,agents,signal,run=promisify(execFile),budget={left:config.budget}){
 return async (agent,task)=>{
 signal.throwIfAborted()
 if(!agents.includes(agent)||agent.quota===0||!(agent.left>0&&budget.left>0)||!['openai','claude'].includes(agent.provider))throw Error('budget or provider')
 const prompt='Return only JSON, no markdown. '+clean(JSON.stringify(task))
 // Someone else's grant is not part of the limits here.
 if(!agent.shared){
  agent.halt=false
  if(!await ease(agent,signal))throw Error('stopped')
  signal.throwIfAborted()
  const full=limitHit(agent,config)
  if(full)throw Error(full)
 }
 if(!(agent.left>0&&budget.left>0))throw Error('budget or provider')
 budget.left--;agent.left--
 const {stdout}=agent.shared?await config.share.run(agent.provider,prompt,signal):await run('jcode',[
   '--provider',agent.provider,...modelArgs(agent),'--tool-profile','none','--quiet','run','--ndjson',...effortArgs(agent),'--',prompt
 ],{...speedEnv(agent),signal,timeout:180000,cwd:os.tmpdir()})
 signal.throwIfAborted()
 const last=agent.shared?{text:stdout}:finalText(stdout,agent.provider), {text}=last
 if(!agent.shared)spend(agent,amounts(last.run_usage??last.usage))
 return JSON.parse(clean(text.trim().replace(/^```(?:json)?\s*|\s*```$/g,'')))
 }
}
export function validate(file,text){
 clean(text)
 if(file.endsWith('.js'))new Script(text)
 else if(file.endsWith('.json'))JSON.parse(text)
 else if(!file.endsWith('.md'))throw Error('unsupported')
}
export async function build(g,ask,job,feedback=''){
 const {agent,file,title,branch}=job
 if(!/^(?:[\w-]+\/)*[\w-]+\.(js|json|md)$/.test(file))throw Error('file')
 const {tree,truncated}=await g.api(`git/trees/${job.sha}?recursive=1`)
 if(truncated)throw Error('tree')
 const prev=tree.find(t=>t.path===file)
 let before=''
 if(prev){
 if(prev.mode!=='100644'||prev.size>5000)throw Error('unsupported')
 before=clean(Buffer.from((await g.api(`git/blobs/${prev.sha}`)).content,'base64').toString())
 }
 const {text}=await ask(agent,{instruction:'Implement this task. Return {"text":"complete file contents"}. Use JS script syntax, not modules.',file,title,before,feedback})
 validate(file,text)
 note(agent,`${file} validation passed`)
 await g.publish(job,file,text,prev?.sha)
 note(agent,`PR #${job.pr} on ${branch}`)
 Object.assign(job,{before:job.before??before,text})
}
