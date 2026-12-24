// The choices in the two dropdowns: Format at the top of the screen, and the settings of one panel.
import fs from 'node:fs'
import {busy,subsOf} from './team.js'
import {EFFORTS,SPEEDS,runsOn} from './models.js'
import {EFFORT_NOTES,FOLDER_NOTES,SPEED_NOTES} from './commands.js'
import {ownFolder} from './folders.js'
// Working agents first, then the ones used most recently. An orchestrator counts as busy when its team is.
export function sorted(panels){
 const active=p=>busy(p)||!!p.delegated?.size
 const family=p=>p.parent?[p]:[p,...subsOf(panels,p.id)]
 const score=p=>[family(p).some(active)?1:0,Math.max(...family(p).map(q=>q.started??0))]
 return [...panels.values()].filter(p=>p.provider&&!p.chief).map(p=>[p.id,...score(p)])
  .sort((a,b)=>b[1]-a[1]||b[2]-a[2]).map(([id])=>id)
}
const saved=home=>{
 try{return fs.readdirSync(home).map(f=>/^layout-([\w-]+)\.json$/.exec(f)?.[1]).filter(Boolean).slice(0,8)}catch{return []}
}
// Any choice here goes back to an arranged screen: nothing floating, zoomed or moved by hand.
const tidier=({layout,panels,note})=>(change,text)=>()=>{
 // Leaving the full map or log puts Live back to its overview.
 if(layout.zoom&&layout.focus==='Queue'){panels.get('Queue').tab='All';layout.focus=layout.back??layout.focus}
 Object.assign(layout,{custom:false,zoom:false,floats:{},auto:null,stack:false,...change})
 note(text)
}
export function formatItems(ui){
 const {layout,panels,home,send,fill}=ui, tidy=tidier(ui)
 const mode=layout.custom?'custom':layout.mode??'default', all=[...panels.values()]
 const panel=(id,name)=>{const p=panels.get(id);return p&&{name:`Show ${name}`,on:!p.closed,run:()=>send(`/${p.closed?'open':'close'} ${id==='Queue'?'Live':id}`)}}
 const closed=all.filter(p=>p.closed===p.id)
 const main=panels.get(layout.focus)?.provider?layout.focus:layout.main
 return [
  {name:'Reset to default',desc:'Original layout with every panel open',run:()=>{
   if(closed.length)send('/open all')
   const live=panels.get('Queue');if(live)live.tab='All'
   tidy({mode:undefined,side:undefined,order:[],main:undefined,ratio:.5},'Layout reset to default')()
  }},
  {name:'Auto sort',desc:'Working agents first, then the latest used',run:tidy({order:sorted(panels)},'Sorted: working agents first, then the latest used')},
  {name:'Arrange agents'},
  {name:'By team',desc:'Sub agents under their orchestrator',on:mode==='default',run:tidy({mode:undefined},'Arranged by team')},
  {name:'Even grid',desc:'Every agent the same size',on:mode==='grid',run:tidy({mode:'grid'},'Arranged in a grid')},
  {name:'Rows',desc:'Full width, one above the other',on:mode==='rows',run:tidy({mode:'rows'},'Arranged in rows')},
  {name:'One big',desc:`${main??'The first agent'} large, the rest beside it`,on:mode==='main',run:tidy({mode:'main',main},`${main??'The first agent'} is large`)},
  {name:'Live and team chat'},
  {name:'On the right',on:layout.side==='right',run:tidy({side:'right'},'Live and team chat are on the right')},
  {name:'Along the bottom',on:layout.side==='bottom',run:tidy({side:'bottom'},'Live and team chat are along the bottom')},
  panel('Queue','Live'),panel('Chat','team chat'),
  {name:'More'},
  {name:'Full screen',desc:'Only the selected panel. Ctrl-Z too',on:!!layout.zoom,run:()=>{layout.zoom=!layout.zoom}},
  ...closed.length?[{name:'Open closed panels',desc:closed.map(p=>p.room?'Team chat':p.provider?p.id:'Live').join(', '),run:()=>send('/open all')}]:[],
  {name:'Save this layout',desc:'Give it a name',run:fill('/save ')},
  ...saved(home).map(name=>({name:`Load ${name}`,run:()=>fill(`/layout ${name}`)()}))
 ].filter(Boolean)
}
const JOBS=['Planner','Builder','Reviewer','Tester','Researcher','Designer']
// Settings of one panel. An item with `page` opens another list instead of doing something.
export function panelItems(ui,id,page){
 const {layout,panels,send,fill,float}=ui, p=panels.get(id), tidy=tidier(ui), name=id==='Queue'?'Live':id
 if(!p)return []
 const now=ui.limit?.(p)??'none'
 const back={name:'‹ Back',page:''}, choice=(command,now,notes)=>v=>({name:v,desc:notes[v],on:v===now,run:()=>send(`/${command} ${id} ${v}`)})
 if(page==='effort')return [back,{name:`Effort for ${id}`},...['auto',...EFFORTS].map(choice('effort',p.effort??'auto',EFFORT_NOTES))]
 if(page==='speed')return [back,{name:`Speed for ${id}`},...['standard',...Object.keys(SPEEDS)].map(choice('speed',p.speed??'standard',SPEED_NOTES))]
 if(page==='folder')return [back,{name:`Folder for ${id}`},...['own','shared'].map(choice('folder',ownFolder(p)?'own':'shared',FOLDER_NOTES)),
  ...ownFolder(p)?[{name:'Copy work over now',desc:'Into the main folder',run:()=>send(`/bring ${id}`)}]:[]]
 if(page==='limit')return [back,{name:`Tokens a day for ${id}`},...['100k','300k','1M','5M'].map(v=>({name:v,on:now===Number(v.replace('k','000').replace('M','000000')).toLocaleString('en-US'),run:()=>send(`/limit ${id} ${v}`)})),
  {name:'No limit',on:now==='none',run:()=>send(`/limit ${id} off`)},{name:'Another number',desc:'Type it',run:fill(`/limit ${id} `)}]
 if(page==='job')return [back,{name:`Job of ${id}`},...JOBS.map(v=>({name:v,on:p.job===v,run:()=>send(`/job ${id} ${v}`)})),{name:'Another job',desc:'Type it',run:fill(`/job ${id} `)},{name:'No job',on:!p.job,run:()=>send(`/job ${id}`)}]
 if(page==='format')return [back,{name:`Format ${name}`},
  {name:'Full screen',on:layout.zoom&&layout.focus===id,run:()=>{const on=layout.zoom&&layout.focus===id;layout.focus=id;layout.zoom=!on}},
  {name:layout.floats?.[id]?'Dock':'Float',desc:'Drag a floating panel by its title',run:()=>float(id)},
  ...p.provider?[{name:'Make it big',desc:'The rest go beside it',run:tidy({mode:'main',main:id},`${id} is large`)},
   {name:'Move to the front',desc:'First in its row or team',run:tidy({order:[id,...sorted(panels).filter(o=>o!==id)]},`${id} is first`)}]:[]]
 const first=['running','waiting','paused'], task=panels.get('Queue')?.app?.board?.tasks.filter(t=>t.agent===id&&first.includes(t.status)).sort((a,b)=>first.indexOf(a.status)-first.indexOf(b.status)||a.priority-b.priority)[0]
 if(page==='priority'&&task)return [back,{name:`Priority of ${task.id}`},...[1,2,3,4,5].map(n=>({name:`P${n}`,desc:{1:'First',3:'Normal',5:'Last'}[n],on:task.priority===n,run:()=>send(`/priority ${task.id} ${n}`)}))]
 if(page==='close')return [back,{name:`${id} or its team is still working`},{name:'Stop and close',run:()=>send(`/close ${id} now`)}]
 if(page==='delete')return [back,{name:`Delete ${id}? Its chat and folder are lost`},{name:'Yes, delete it',run:()=>send(`/remove ${id}`)}]
 const working=p.provider&&[p,...subsOf(panels,id)].some(busy)
 const close={name:'Close',desc:`Bring it back with /open ${name}`,...working?{page:'close'}:{run:()=>send(`/close ${name}`)}}
 const format={name:'Format',desc:'›',page:'format'}, update={name:'Update',desc:'Refresh usage, models and PRs',run:()=>send('/update')}
 if(!p.provider)return [format,update,close]
 return [
  {name:'Model',desc:`${runsOn(p)} ›`,run:fill(`/model ${id} `)},
  {name:'Effort',desc:`${p.effort??'auto'} ›`,page:'effort'},
  p.provider==='openai'?{name:'Speed',desc:`${p.speed??'standard'} ›`,page:'speed'}:{name:'  Speed: Codex agents only'},
  task?{name:'Priority',desc:`${task.id} is P${task.priority} ›`,page:'priority'}:{name:'  Priority: no task yet'},
  {name:'Job label',desc:`${p.job??'none'} ›`,page:'job'},
  ...p.chief?[]:[{name:'Folder',desc:`${p.waiting?`${p.waiting} to bring over`:ownFolder(p)?'its own':'shared'} ›`,page:'folder'}],
  {name:'Tokens a day',desc:`${now} ›`,page:'limit'},
  format,update,
  {name:'New conversation',desc:'Clear this chat and start over',run:()=>send('/new',id)},
  close,
  ...p.parent?[{name:'Delete',desc:'Remove this agent for good ›',page:'delete'}]:[]
 ]
}
