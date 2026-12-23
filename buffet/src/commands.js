// Single source for slash commands so the prompt can suggest them and /help can list them.
import {label} from './render.js'
import {busy,usageName} from './team.js'
export const COMMANDS=[
 {name:'/switch',args:'ID',desc:'Talk to another agent, such as A1 or B1'},
 {name:'/add',args:'claude|codex [ID]',desc:'Add a sub agent that spends the usage you pick'},
 {name:'/remove',args:'ID',desc:'Remove a sub agent'},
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
 {name:'/split',args:'[ID]',desc:'Split the focused panel side by side'},
 {name:'/stack',args:'[ID]',desc:'Stack the focused panel vertically'},
 {name:'/pop',args:'[ID]',desc:'Float or dock a panel'},
 {name:'/save',args:'NAME',desc:'Save the current layout'},
 {name:'/layout',args:'NAME',desc:'Load a saved layout'},
 {name:'/help',args:'',desc:'List commands'},
 {name:'/quit',args:'',desc:'Exit Buffet'}]
// Choices for commands that take an agent or a usage. `run` means Enter runs it at once.
function choices(command,panels){
 const agents=[...panels.values()].filter(p=>p.provider)
 const left=p=>p?.quota==null?'':`, ${p.quota}% left`
 if(command==='/add')return ['claude','openai'].map(provider=>({name:`/add ${usageName(provider).toLowerCase()}`,args:'',run:true,
  desc:`Spend ${usageName(provider)} usage${left(agents.find(p=>p.provider===provider))}`}))
 return agents.filter(p=>command==='/switch'||p.parent).map(p=>({name:`${command} ${p.id}`,args:'',run:true,
  desc:`${label(p)} ${p.parent?`sub agent of ${p.parent}`:'orchestrator'}${busy(p)?', busy':''}`}))
}
export function suggest(line,panels){
 const command=/^\/(?:switch|add|remove) /.exec(line)?.[0].trim()
 if(command&&panels)return choices(command,panels).filter(c=>c.name.toLowerCase().startsWith(line.toLowerCase()))
 if(!line.startsWith('/')||line.includes(' '))return []
 const typed=line.toLowerCase()
 return COMMANDS.filter(c=>c.name.startsWith(typed))
}
