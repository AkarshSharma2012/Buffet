// Single source for slash commands so the prompt can suggest them and /help can list them.
import {busy,findPanel,usageName} from './team.js'
import {EFFORTS,SPEEDS,modelsFor,providers,runsOn} from './models.js'
import {ownFolder} from './folders.js'
import {KEY_PROVIDERS} from './keys.js'
import {settingChoices} from './settings-view.js'
import {nameOf} from './chats.js'
import {skills} from './skills.js'
export const COMMANDS=[
 {name:'/chief',args:'[MESSAGE]',desc:'Talk to the Chief, who runs the whole team'},
 {name:'/task',args:'[p1] [large] [@B1] WORK',desc:'Put work on the board. Buffet picks the agent'},
 {name:'/tasks',args:'',desc:'Show or leave the full task board'},
 {name:'/move',args:'TASK AGENT',desc:'Give a task to another agent, such as /move E3 A1'},
 {name:'/swap',args:'TASK TASK',desc:'Trade the agents and priorities of two tasks'},
 {name:'/priority',args:'TASK 1-5',desc:'1 goes first, 5 last'},
 {name:'/pause',args:'[TASK]',desc:'Hold one task, or the whole board'},
 {name:'/go',args:'[TASK]',desc:'Continue one task, or the whole board'},
 {name:'/retry',args:'TASK',desc:'Run a failed task again'},
 {name:'/drop',args:'TASK',desc:'Take a task off the board'},
 {name:'/clean',args:'',desc:'Clear finished tasks from the board'},
 {name:'/slots',args:'1-16',desc:'How many tasks run at the same time'},
 {name:'/swarm',args:'[N] GOAL',desc:'Split a goal over up to 8 extra agents at once'},
 {name:'/merge',args:'QUESTION',desc:'Ask several models and combine their answers'},
 {name:'/race',args:'TASK',desc:'Two models build it, a judge keeps the better one'},
 {name:'/ask',args:'AGENT MESSAGE',desc:'Message an agent without leaving this panel'},
 {name:'/all',args:'MESSAGE',desc:'Message every orchestrator'},
 {name:'/usage',args:'',desc:'Show or leave usage, limits and how long they last'},
 {name:'/eta',args:'',desc:'How much is done and how long is left'},
 {name:'/pool',args:'on|off',desc:'Share Claude and Codex usage, so work moves when one runs low'},
 {name:'/limit',args:'AGENT TOKENS',desc:'Most tokens an agent may use a day, such as 200k or off'},
 {name:'/addkey',args:'PROVIDER',desc:'Add an API key, such as /addkey openrouter'},
 {name:'/keys',args:'',desc:'Check which API keys are ready'},
 {name:'/saveteam',args:'NAME',desc:'Save your sub agents as a team'},
 {name:'/loadteam',args:'NAME',desc:'Add a saved team'},
 {name:'/set',args:'[NAME] [VALUE]',desc:'Change a setting, such as /set speedTeam 500'},
 {name:'/settings',args:'[ID|reset]',desc:'Every setting, or the menu of one agent. F2 opens that too'},
 {name:'/notify',args:'on|off',desc:'Beep when the team finishes or needs you'},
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
 {name:'/graphs',args:'[10min|1hour|1day] [ID]',desc:'Show or leave graphs of tokens, messages and speed'},
 {name:'/log',args:'',desc:'Show or leave the full activity log'},
 {name:'/prs',args:'',desc:'Show or leave the full pull request list'},
 {name:'/close',args:'ID',desc:'Stop an agent and close its panel'},
 {name:'/open',args:'ID',desc:'Bring back a closed panel'},
 {name:'/remove',args:'ID',desc:'Delete a sub agent for good'},
 {name:'/build',args:'GOAL',desc:'Plan a goal across agents, open PRs, review and merge'},
 {name:'/repo',args:'OWNER/NAME',desc:'Set the GitHub repo Buffet works on'},
 {name:'/stop',args:'[AGENT]',desc:'Stop an agent, or the running chat or build'},
 {name:'/new',args:'',desc:'Start a fresh conversation with this agent'},
 {name:'/resume',args:'CHAT',desc:'Open an older chat with this agent'},
 {name:'/reviews',args:'',desc:'Retry PR reviews stopped in this session'},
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
 {name:'/phone',args:'[add|anywhere|cloudflare|wifi|remove NAME|off]',desc:'Control Buffet from your Android phone'},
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
 const about=p=>p.provider?`${p.job?p.job+', ':''}${runsOn(p)}, ${p.chief?'runs the team':p.parent?`sub agent of ${p.parent}`:'orchestrator'}${busy(p)?', busy':''}`:p.room?'Team chat':'Live map, PRs and log'
 const usage=m=>{const left=agents.find(p=>p.provider===m.provider&&p.quota!=null)?.quota;return `${usageName(m.provider)} usage${left==null?'':`, ${left}% left`}`}
 const ids=list=>list.map(p=>pick(p.id==='Queue'?'Live':p.id??'Live',about(p))).filter(c=>words(c.name).startsWith(words(`${command} ${typed}`)))
 if(command==='/switch')return ids(all.filter(p=>(p.provider||p.room)&&!p.closed))
 const starts=(list,of)=>list.filter(c=>words(c.name).startsWith(words(`${command} ${of}`)))
 if(command==='/phone')return starts([pick('add','Pair another phone'),pick('anywhere','Let paired phones connect from any network'),pick('cloudflare','Connect faster with your free Cloudflare account'),pick('wifi','Only this network'),{...pick('remove','End the access of one phone'),run:false,args:'NAME'},pick('off','Let no phone connect')],typed)
 const tasks=panels.get('Queue')?.app?.board.tasks??[], open=tasks.filter(t=>t.status!=='done')
 const named=list=>starts(list.map(t=>pick(t.id,`${t.title} (${t.status}${t.agent?`, ${t.agent}`:''})`)),typed)
 const more=list=>named(list).map(c=>({...c,run:false,args:'...'}))
 const [first,second]=typed.split(/ (.*)/s)
 if(command==='/move'&&second!==undefined)return starts([...agents.filter(p=>!p.chief).map(p=>pick(`${first} ${p.id}`,about(p))),pick(`${first} auto`,'Let Buffet pick')],typed)
 if(command==='/priority'&&second!==undefined)return starts([1,2,3,4,5].map(n=>pick(`${first} ${n}`,n===1?'First':n===5?'Last':'')),typed)
 if(command==='/swap')return second===undefined?more(open):starts(open.filter(t=>t.id!==first).map(t=>pick(`${first} ${t.id}`,t.title)),typed)
 if(command==='/move'||command==='/priority')return more(open)
 if(command==='/retry')return named(tasks.filter(t=>['failed','done'].includes(t.status)))
 if(command==='/drop')return named(tasks.filter(t=>t.status!=='running'))
 const board=typed?[]:[{name:command,args:'',run:true,desc:'The whole board'}]
 if(command==='/pause')return board.concat(named(tasks.filter(t=>['running','waiting'].includes(t.status))))
 if(command==='/go')return board.concat(named(tasks.filter(t=>t.status==='paused')))
 if(command==='/set')return settingChoices(typed)
 if(command==='/pool'||command==='/notify')return starts([pick('on',''),pick('off','')],typed)
 if(command==='/resume'){
  const p=panels.get(focus)?.provider?panels.get(focus):agents[0], at=n=>new Date(n).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
  // One that another agent has open is not an older chat. Those of the other plan come last, because this agent has to move there first.
  const open=new Set(all.filter(o=>o!==p&&!o.closed).map(o=>o.session)), list=(p&&panels.get('Queue')?.app?.chats?.forAgent(p)||[]).filter(c=>!open.has(c.session))
  const here=c=>c.provider===p.provider
  return p?[...list.filter(here),...list.filter(c=>!here(c))].flatMap(c=>{
   // Typing a word finds it anywhere in what the user said, and shows that message.
   const hit=words(nameOf(c.session)).startsWith(words(typed))?c.title:c.lines.find(l=>l.startsWith('❯ ')&&words(l).includes(words(typed)))?.slice(2)
   return hit?[pick(nameOf(c.session),`${at(c.updated)}${here(c)?'':`, on ${usageName(c.provider)}`}  ${c.agent==='Chief'?'':c.agent+': '}${hit.replace(/\s+/g,' ').slice(0,80)}`)]:[]
  }).slice(0,60):[]
 }
 if(command==='/addkey')return Object.entries(KEY_PROVIDERS).map(([id,k])=>pick(id,k.label)).filter(c=>words(c.name+' '+c.desc).includes(words(typed)))
 if(command==='/ask'||command==='/limit')return second!==undefined?[]:ids(agents).map(c=>({...c,run:false,args:'...'}))
 if(command==='/loadteam')return starts(Object.entries(panels.get('Queue')?.app?.config.teams??{}).map(([id,subs])=>pick(id,`${subs.length} sub agents`)),typed)
 if(command==='/remove')return ids(all.filter(p=>p.parent))
 if(command==='/stop')return ids(all.filter(p=>(p.provider||p.room)&&!p.closed))
 if(command==='/close')return ids(all.filter(p=>!p.closed))
 if(command==='/open')return [...ids(all.filter(p=>p.closed)),...all.some(p=>p.closed)&&'all'.startsWith(typed.toLowerCase())?[pick('all','Bring back every closed panel')]:[]]
 const models=providers().flatMap(modelsFor), fits=m=>words(`${m.name} ${m.id} ${usageName(m.provider)}`).includes(words(typed))
 if(command==='/add')return models.filter(m=>(m.newest||typed||Object.hasOwn(KEY_PROVIDERS,m.provider))&&fits(m)).slice(0,60).map(m=>pick(m.name,`Add on ${usage(m)}`))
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
 line=line.replace(/^\/\S+/,c=>c.toLowerCase())
 const command=/^(\/(?:move|phone|swap|priority|pause|go|retry|drop|pool|notify|addkey|ask|limit|loadteam|stop|switch|add|remove|close|open|model|effort|speed|folder|set|resume)) (.*)$/.exec(line)
 if(command&&panels)return choices(command[1],command[2],panels,focus)
 if(!line.startsWith('/')||line.includes(' '))return []
 const typed=line.toLowerCase()
 const own=COMMANDS.filter(c=>c.name.startsWith(typed))
 if(!panels||typed.length<2)return own
 return [...own,...[...skills().values()].filter(s=>`/${s.name}`.startsWith(typed)&&!COMMANDS.some(c=>c.name===`/${s.name}`)).map(s=>({name:`/${s.name}`,args:'[REQUEST]',desc:`Skill. ${s.desc}`}))]
}
