// The choices in the Format dropdown at the top of the screen.
import fs from 'node:fs'
import {busy,subsOf} from './team.js'
// Working agents first, then the ones used most recently. An orchestrator counts as busy when its team is.
export function sorted(panels){
 const active=p=>busy(p)||!!p.delegated?.size
 const family=p=>p.parent?[p]:[p,...subsOf(panels,p.id)]
 const score=p=>[family(p).some(active)?1:0,Math.max(...family(p).map(q=>q.started??0))]
 return [...panels.values()].filter(p=>p.provider).map(p=>[p.id,...score(p)])
  .sort((a,b)=>b[1]-a[1]||b[2]-a[2]).map(([id])=>id)
}
const saved=home=>{
 try{return fs.readdirSync(home).map(f=>/^layout-([\w-]+)\.json$/.exec(f)?.[1]).filter(Boolean).slice(0,8)}catch{return []}
}
export function formatItems({layout,panels,home,send,fill,note}){
 // Any choice here goes back to an arranged screen: nothing floating, zoomed or moved by hand.
 const tidy=(change,text)=>()=>{
  // Leaving the full map or log puts Live back to its overview.
  if(layout.zoom&&layout.focus==='Queue'){panels.get('Queue').tab='All';layout.focus=layout.back??layout.focus}
  Object.assign(layout,{custom:false,zoom:false,floats:{},auto:null,stack:false,...change})
  note(text)
 }
 const mode=layout.custom?'custom':layout.mode??'default', all=[...panels.values()]
 const panel=(id,name)=>{const p=panels.get(id);return p&&{name:`Show ${name}`,on:!p.closed,run:()=>send(`/${p.closed?'open':'close'} ${id==='Queue'?'Live':id}`)}}
 const closed=all.filter(p=>p.closed===p.id)
 const main=panels.get(layout.focus)?.provider?layout.focus:layout.main
 return [
  {name:'Reset to default',desc:'Original layout, order and side panels',run:()=>{
   for(const id of ['Queue','Chat'])if(panels.get(id)?.closed)send(`/open ${id==='Queue'?'Live':id}`)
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
  ...closed.length?[{name:'Open closed panels',desc:closed.map(p=>p.room?'Team chat':p.provider?p.id:'Live').join(', '),run:()=>{for(const p of closed)send(`/open ${p.id==='Queue'?'Live':p.id}`)}}]:[],
  {name:'Save this layout',desc:'Give it a name',run:fill('/save ')},
  ...saved(home).map(name=>({name:`Load ${name}`,run:()=>fill(`/layout ${name}`)()}))
 ].filter(Boolean)
}
