// Every number and switch the user can change, in one table. /settings shows it and /set changes one.
// Values live in config.settings, or straight in the config for `root` ones, which older versions already saved there.
const on=(key,group,name,desc,def=true,more)=>({key,group,name,desc,type:'switch',def,...more})
const num=(key,group,name,desc,def,min,max,step,unit='',more)=>({key,group,name,desc,type:'number',def,min,max,step,unit,...more})
const pick=(key,group,name,desc,def,options)=>({key,group,name,desc,type:'choice',def,options})
const OFF={off:true} // 0 means there is no limit
export const COLORS={coral:209,teal:79,blue:75,green:114,yellow:221,pink:212,purple:141,orange:215,red:203,white:252}
const G1='Speed and usage', G2='Team', G3='Chief and team chat', G4='Tasks', G5='Graphs', G6='Screen', G7='Checks and alerts'
export const SETTINGS=[
 num('speedTeam',G1,'Team speed limit','Most tokens a second for all agents together',0,0,1e6,10,'/s',OFF),
 num('speedAgent',G1,'Agent speed limit','Most tokens a second for each agent',0,0,1e6,10,'/s',OFF),
 pick('speedCounts',G1,'Speed limits count','Tokens agents write, tokens they read, or both','out',['out','in','both']),
 num('speedWindow',G1,'Speed is averaged over','How far back the speed looks',60,10,600,10,'s'),
 pick('speedAction',G1,'When too fast','Wait before the next turn, or also stop a running turn and go on with it later','wait',['wait','stop']),
 num('teamDaily',G1,'Team tokens a day','Most tokens a day for all agents together',0,0,1e10,100000,'',OFF),
 num('agentDaily',G1,'Agent tokens a day','For agents on a plan. /limit sets one agent',0,0,1e10,100000,'',OFF),
 num('keyDaily',G1,'Key agent tokens a day','For agents that cost money by key. /limit sets one agent',300000,0,1e10,50000,'',OFF),
 on('limitStops',G1,'Limits stop running turns','Off lets a running turn finish first',false),
 num('lowPlan',G1,'Save the last part of a plan','Below this, other agents go first',5,0,90,5,'%'),
 on('pool',G1,'Pool both plans','Move work to the other plan when one runs out',false,{root:true}),
 num('poolGap',G1,'Pool moves work at','How much more the other plan must have left',10,0,90,5,'%'),
 num('slots',G2,'Tasks at once','How many board tasks run at the same time',4,1,16,1,'',{root:true}),
 num('subs',G2,'Sub agents each','Most sub agents for one orchestrator',8,1,16,1),
 num('rounds',G2,'Rounds per message','How often an orchestrator may hand out work before it pauses',10,1,50,1),
 num('handout',G2,'Tasks per round','Most tasks an orchestrator hands out in one go',8,1,16,1),
 pick('newEffort',G2,'Effort of new agents','What a new sub agent starts with','auto',['auto','low','medium','high','xhigh','max']),
 pick('newFolder',G2,'Folder of new agents','Its own copy of the project, or the main folder','own',['own','shared']),
 num('chiefAuto',G3,'Chief turns by itself','How often the Chief goes on before it waits for you',5,0,50,1),
 num('chatRounds',G3,'Team chat rounds','How often each agent speaks on a topic of yours',3,1,10,1),
 num('chatTurns',G3,'Agent topics','Most turns when agents start a topic themselves',6,1,30,1),
 num('priority',G4,'Priority of new tasks','1 is first and 5 is last',3,1,5,1),
 pick('size',G4,'Size of new tasks','Used when you do not say','medium',['small','medium','large']),
 num('minSmall',G4,'First guess, small','Until Buffet has seen a few tasks finish',3,1,240,1,' min'),
 num('minMedium',G4,'First guess, medium','Until Buffet has seen a few tasks finish',8,1,480,1,' min'),
 num('minLarge',G4,'First guess, large','Until Buffet has seen a few tasks finish',20,1,960,5,' min'),
 pick('graphRange',G5,'Graphs start with','How far back the Graphs tab goes','1 hour',['10 min','1 hour','1 day']),
 num('graphHeight',G5,'Graph height','Rows for each graph. 0 fits them to the window',0,0,20,1,' rows'),
 on('graphIn',G5,'Tokens in',''),on('graphOut',G5,'Tokens out',''),on('graphMsgs',G5,'Messages',''),on('graphTools',G5,'Commands',''),
 on('graphSpeed',G5,'Writing speed',''),on('graphWait',G5,'Wait for an answer',''),on('graphBusy',G5,'Agents working',''),on('graphFails',G5,'Errors',''),
 on('graphPlans',G5,'Plan left',''),on('graphAgents',G5,'Tokens by agent',''),on('sparks',G5,'Small token lines','In the All tab while agents work'),
 pick('theme',G6,'Theme','Colours of the whole screen','buffet',['buffet','ocean','forest','mono','contrast']),
 pick('claudeColor',G6,'Claude colour','','coral',Object.keys(COLORS)),pick('openaiColor',G6,'Codex colour','','teal',Object.keys(COLORS)),
 on('showSpeed',G6,'Live speed','Tokens a second in the top bar and on working agents'),
 num('redraw',G6,'Redraw every','Lower is smoother, higher is lighter',120,60,1000,20,' ms'),
 num('chatLines',G6,'Chat lines kept on screen','How far back you can scroll in a panel',400,100,5000,100),
 num('logLines',G6,'Log lines kept on screen','The daily log file keeps everything',2000,100,20000,100),
 num('usageEvery',G7,'Check usage every','How often Buffet asks how much is left',60,30,900,30,'s'),
 num('prEvery',G7,'Check pull requests every','How often Buffet asks GitHub',20,10,900,10,'s'),
 on('notify',G7,'Beep','When the team finishes or needs you',true,{root:true}),
 num('warnAt',G7,'Warn when a plan is below','A beep and a note, once each time',10,0,90,5,'%',OFF)
]
const byKey=new Map(SETTINGS.map(s=>[s.key,s]))
let config={}
// Call once with the loaded config. Everything after that reads through `get`.
export const useSettings=c=>{config=c}
const valid=(s,v)=>s.type==='switch'?typeof v==='boolean':s.type==='choice'?s.options.includes(v):Number.isFinite(v)&&(s.off&&v===0||v>=s.min&&v<=s.max)
export function get(key){
 const s=byKey.get(key), v=s.root?config[key]:config.settings?.[key]
 return valid(s,v)?v:s.def
}
export const changed=key=>get(key)!==byKey.get(key).def
export function show(key,v=get(key)){
 const s=byKey.get(key)
 return s.type==='switch'?v?'on':'off':s.type==='choice'?v:s.off&&v===0?'no limit':`${v.toLocaleString('en-US')}${s.unit}`
}
const words=t=>String(t).toLowerCase().replace(/[^a-z\d]+/g,'')
// Find a setting by its key or name. The start of a name is enough when only one fits.
export function findSetting(text){
 const t=words(text), exact=SETTINGS.find(s=>words(s.key)===t||words(s.name)===t), some=t?SETTINGS.filter(s=>words(s.name).startsWith(t)||words(s.key).startsWith(t)):[]
 return exact??(some.length===1?some[0]:undefined)
}
// Change one from typed text such as "50", "1.5m", "off" or "reset". Returns what is wrong, or nothing when it worked.
export function set(key,text){
 const s=byKey.get(key), t=String(text).trim().toLowerCase()
 let v
 if(['reset','default'].includes(t))v=s.def
 else if(s.type==='switch')v={on:true,yes:true,true:true,off:false,no:false,false:false}[t]
 else if(s.type==='choice')v=s.options.find(o=>words(o)===words(t))
 else if(s.off&&['off','no limit','none','0'].includes(t))v=0
 else{
  // "500,000" has thousands commas, as Buffet shows them, and "1,5m" a decimal one.
  const m=/^(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(?:([km]?)\s*(\/s)?|(%|s|ms|min|rows))$/.exec(t), unit=m?.[3]??m?.[4], own=s.unit.trim()
  if(m&&(!unit||unit===own||unit==='min'&&own==='s')){
   const n=+(/,\d{3}(?!\d)/.test(m[1])?m[1].replaceAll(',',''):m[1].replace(',','.'))*({k:1e3,m:1e6}[m[2]]??1)*(unit==='min'&&own==='s'?60:1)
   // What rounds to nothing is not "no limit".
   v=n&&!Math.round(n)?NaN:Math.round(n)
  }
 }
 if(!valid(s,v))return s.type==='switch'?`${s.name} is on or off`:s.type==='choice'?`${s.name} can be ${s.options.join(', ')}`:`${s.name} goes from ${s.min.toLocaleString('en-US')} to ${s.max.toLocaleString('en-US')}${s.unit}${s.off?', or off':''}`
 if(s.root)config[key]=v
 else if(v===s.def)delete config.settings?.[key]
 else (config.settings??={})[key]=v
}
// One step up or down, for the arrow keys.
export function step(key,by){
 const s=byKey.get(key), v=get(key)
 if(s.type==='switch')return set(key,v?'off':'on')
 if(s.type==='choice')return set(key,s.options[(s.options.indexOf(v)+by+s.options.length)%s.options.length])
 // Big limits move by about a tenth, so they do not take a thousand key presses.
 const big=s.max>=1e5&&v>0, size=Math.max(s.step,big?10**Math.floor(Math.log10(by<0?v-1:v)):0)
 // Going down stops at the smallest limit. One step more would lift it.
 const next=Math.min(s.max,Math.max(!s.off?s.min:big?Math.min(v,s.step):0,v+by*size))
 return set(key,next)
}
export function resetSettings(){for(const s of SETTINGS)if(s.root)delete config[s.key];delete config.settings}
