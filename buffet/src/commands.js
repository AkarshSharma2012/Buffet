// Single source for slash commands so the prompt can suggest them and /help can list them.
import {busy,findPanel,usageName} from './team.js'
import {EFFORTS,SPEEDS,modelsFor,runsOn} from './models.js'
import {ownFolder} from './folders.js'
export const COMMANDS=[
 {name:'/switch',args:'ID',desc:'Talk to another agent, such as A1 or B1'},
 {name:'/add',args:'MODEL [ID]',desc:'Add a sub agent, such as /add sonnet or /add sol'},
 {name:'/model',args:'[ID] MODEL',desc:'Change the model an agent runs on'},
 {name:'/effort',args:'[ID] LEVEL',desc:'Change how hard an agent thinks'},
 {name:'/speed',args:'[ID] LEVEL',desc:'Run a Codex agent faster for more usage'},
 {name:'/job',args:'[ID] LABEL',desc:'Label what an agent does'},
 {name:'/folder',args:'[ID] own|shared',desc:'Give an agent its own copy of the project, or the main folder'},
 {name:'/bring',args:'[ID]',desc:'Copy an agent\u2019s work into the main folder now'},
 {name:'/chat',args:'',desc:'Open the team chat'},
 {name:'/discuss',args:'TOPIC',desc:'Have the agents discuss something in the team chat'},
 {name:'/map',args:'',desc:'Show or leave the full orchestration map'},
 {name:'/log',args:'',desc:'Show or leave the full activity log'},
 {name:'/prs',args:'',desc:'Show or leave the full pull request list'},
 {name:'/close',args:'ID',desc:'Stop an agent and close its panel'},
 {name:'/open',args:'ID',desc:'Bring back a closed panel'},
 {name:'/remove',args:'ID',desc:'Delete a sub agent for good'},
 {name:'/build',args:'GOAL',desc:'Plan a goal across agents, open PRs, review and merge'},
 {name:'/repo',args:'OWNER/NAME',desc:'Set the GitHub repo Buffet works on'},
 {name:'/stop',args:'',desc:'Stop the running chat or build'},
 {name:'/new',args:'',desc:'Start a fresh conversation with this agent'},
 {name:'/resume',args:'',desc:'Retry PR reviews stopped in this session'},
 {name:'/undo',args:'PR',desc:'Revert a PR Buffet merged'},
 {name:'/post',args:'GOAL',desc:'Post signed tasks for other machines'},
 {name:'/claim',args:'ISSUE',desc:'Claim and build a signed task from a peer'},
 {name:'/key',args:'',desc:'Show this machine\u2019s public claim key'},
 {name:'/share',args:'give|add|list|revoke',desc:'Share team usage grants'},
 {name:'/format',args:'',desc:'Reset, auto sort or pick another layout'},
 {name:'/split',args:'[ID]',desc:'Split the focused panel side by side'},
 {name:'/stack',args:'[ID]',desc:'Stack the focused panel vertically'},
 {name:'/pop',args:'[ID]',desc:'Float or dock a panel'},
 {name:'/save',args:'NAME',desc:'Save the current layout'},
 {name:'/layout',args:'NAME',desc:'Load a saved layout'},
 {name:'/update',args:'',desc:'Refresh usage, models and pull requests now'},
 {name:'/help',args:'',desc:'List commands'},
 {name:'/quit',args:'',desc:'Exit Buffet'}]
// Split "/model B1.1 sonnet" into the agent it is about and the rest. Without an ID it is the focused agent.
export function aim(rest,panels,focus){
 const [first,...more]=rest.split(' '), id=findPanel(panels,first), named=id&&panels.get(id).provider
 return {id:named?id:focus,rest:(named?more.join(' '):rest).trim(),named:!!named}
}
export const EFFORT_NOTES={auto:'Let jcode decide',low:'Quickest, least usage',medium:'Balanced',high:'Careful',xhigh:'Very careful, slower',max:'Most thinking, most usage'}
export const SPEED_NOTES={standard:'Normal speed and usage',fast:'Priority speed, uses up usage sooner',ultrafast:'Only some models, most usage'}
export const FOLDER_NOTES={own:'Its own copy, so agents cannot overwrite each other',shared:'Works right in the main folder'}
const words=s=>s.toLowerCase().replace(/[\s_-]+/g,' ').trim()
// Choices for commands that take an agent, a model or an effort. `run` means Enter runs it at once.
function choices(command,typed,panels,focus){
 const all=[...panels.values()], agents=all.filter(p=>p.provider&&!p.closed)
 const pick=(name,desc)=>({name:`${command} ${name}`,args:'',run:true,desc})
 const about=p=>p.provider?`${p.job?p.job+', ':''}${runsOn(p)}, ${p.parent?`sub agent of ${p.parent}`:'orchestrator'}${busy(p)?', busy':''}`:p.room?'Team chat':'Live map, PRs and log'
 const usage=m=>{const left=agents.find(p=>p.provider===m.provider&&p.quota!=null)?.quota;return `${usageName(m.provider)} usage${left==null?'':`, ${left}% left`}`}
 const ids=list=>list.map(p=>pick(p.id==='Queue'?'Live':p.id??'Live',about(p))).filter(c=>words(c.name).startsWith(words(`${command} ${typed}`)))
 if(command==='/switch')return ids(all.filter(p=>(p.provider||p.room)&&!p.closed))
 if(command==='/remove')return ids(all.filter(p=>p.parent))
 if(command==='/close')return ids(all.filter(p=>!p.closed))
 if(command==='/open')return [...ids(all.filter(p=>p.closed)),...all.some(p=>p.closed)&&'all'.startsWith(typed.toLowerCase())?[pick('all','Bring back every closed panel')]:[]]
 const models=['claude','openai'].flatMap(modelsFor), fits=m=>words(`${m.name} ${m.id} ${usageName(m.provider)}`).includes(words(typed))
 if(command==='/add')return models.filter(m=>(m.newest||typed)&&fits(m)).map(m=>pick(m.name,`Add on ${usage(m)}`))
 const at=aim(typed,panels,focus), agent=panels.get(at.id)
 if(!agent?.provider)return []
 typed=at.rest
 if(command==='/folder')return ['own','shared'].filter(v=>v.startsWith(typed.toLowerCase())).map(v=>pick(`${at.id} ${v}`,`${FOLDER_NOTES[v]}${(v==='own')===ownFolder(agent)?', in use':''}`))
 if(command==='/speed')return agent.provider==='openai'?['standard',...Object.keys(SPEEDS)].filter(v=>v.startsWith(typed.toLowerCase())).map(v=>pick(`${at.id} ${v}`,SPEED_NOTES[v])):[]
 if(command==='/effort')return ['auto',...EFFORTS].filter(e=>e.startsWith(typed.toLowerCase())).map(e=>pick(`${at.id} ${e}`,
  EFFORT_NOTES[e]))
 return models.filter(fits).map(m=>pick(`${at.id} ${m.name}`,`${usage(m)}${m.id===agent.model?', in use':''}`))
}
export function suggest(line,panels,focus){
 const command=/^(\/(?:switch|add|remove|close|open|model|effort|speed|folder)) (.*)$/.exec(line)
 if(command&&panels)return choices(command[1],command[2],panels,focus)
 if(!line.startsWith('/')||line.includes(' '))return []
 const typed=line.toLowerCase()
 return COMMANDS.filter(c=>c.name.startsWith(typed))
}
