import fs from 'node:fs'
import path from 'node:path'
export function preset(home,name,value){
 if(!/^[\w-]+$/.test(name)) throw Error('invalid preset')
 const file=path.join(home,`layout-${name}.json`)
 if(value)fs.writeFileSync(file,JSON.stringify(value))
 return JSON.parse(fs.readFileSync(file))
}
import {tiles,arrange,move,pop,autoTree} from './layout.js'
import {formatItems,panelItems} from './format.js'
import {suggest} from './commands.js'
import {findPanel,usageName} from './team.js'
import {leftText,liveRows,TABS,taskNow,totals} from './live.js'
import {RANGES,rangeOf} from './graphs.js'
import {roomRows} from './room.js'
import {runsOn} from './models.js'
import {ownFolder} from './folders.js'
import {limitOf} from './keys.js'
import {paid} from './router.js'
import {today} from './engine.js'
import {heldBack,speedParts,tokens} from './usage-view.js'
import {get} from './settings.js'
import {settingClick,settingKey,settingsView} from './settings-view.js'
import {speed} from './pace.js'
import {color,tint,label,clean,size,fit,wrap,chatRows,frame,paint} from './render.js'
export {tiles,wrap}
export function queueRows(panel,now=Date.now()){
 if(!panel.waiting)return []
 return [`${panel.waiting.size} waiting`,...[...panel.waiting].map(([pr,start])=>
  `#${pr} ${Math.max(0,Math.floor((now-start)/1000))}s`)]
}
export function startUI({config,home,panels,submit},terminal=process){
 const {stdin:i,stdout:o}=terminal
 let layout={ratio:.5,focus:panels.keys().next().value},line='',boxes=[],note='',last='',pick=0,tick=0,hits=[],escape,timer,drop=null,more=[]
 const scroll=new Map(), shown=()=>[...panels.keys()].filter(id=>!panels.get(id).closed&&!panels.get(id).tucked)
 // Clickable spots drawn this frame. The last one drawn is on top.
 const hit=(x,y,W,run,kind)=>hits.push({x,y,W,H:1,run,[kind]:true})
 const usable=item=>!!item&&(!!item.run||item.page!==undefined)
 // A second click on the same button closes its menu.
 const toggle=next=>{drop=drop&&drop.id===next.id&&drop.more===next.more?null:{pick:0,...next}}
 const spin=()=>'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[tick%10]+' '
 const fill=text=>()=>{line=text;pick=0}
 const send=(cmd,focus=chatTarget())=>{const next=submit(cmd,{focus});if(typeof next==='string'){line=next;pick=0}}
 // Show one tab of the Live panel on the whole screen, or go back.
 function full(tab){
 const q=panels.get('Queue'), same=layout.zoom&&layout.focus==='Queue'&&q.tab===tab
 if(same){q.tab='All';layout.zoom=false;layout.focus=layout.back??layout.focus;if(tab==='Help')q.status=''}
 else{if(layout.focus!=='Queue')layout.back=layout.focus;delete q.closed;q.tab=tab;layout.focus='Queue';layout.zoom=true}
 scroll.delete('Queue')
 if(tab==='Settings')q.pick={...q.pick,see:true}
 }
 // The arrow keys belong to the Settings tab only while it is in use and no message is being typed.
 const onSettings=()=>layout.focus==='Queue'&&panels.get('Queue').tab==='Settings'
 const saved=()=>panels.get('Queue').app?.changed?.()
 function goTo(id){
 const p=panels.get(id);if(!p)return
 if(p.closed)send(`/open ${id}`)
 delete p.tucked;layout.focus=id;layout.zoom=false
 }
 if(panels.get('Queue')?.app)panels.get('Queue').app.focus=goTo
 let drag
 const keys={'\t':'next','\x13':'stack','\x16':'split','\x1a':'zoom','\x1b[D':'left','\x1b[C':'right','\x1b[A':'up','\x1b[B':'down',...config.keys}
 const at=(x,y)=>`\x1b[${y+1};${x+1}H`
 keys['\x10']??='pop'
 function bar(pct,width){
 const n=Math.max(0,Math.min(width,Math.round(pct/100*width)))
 return [['█'.repeat(n),pct>50?color.good:pct>20?color.warn:color.bad],['░'.repeat(width-n),color.edge]]
 }
 const progressBar=(pct,width,accent)=>{const n=Math.max(0,Math.min(width,Math.round(pct/100*width)));return [['█'.repeat(n),accent],['░'.repeat(width-n),color.edge]]}
 const chatTarget=()=>{
 const p=panels.get(layout.focus)
 if((p?.provider||p?.room)&&!p.closed)return layout.focus
 return [layout.back,...shown()].find(id=>panels.get(id)?.provider&&!panels.get(id).closed)
 }
 const keysHint=(...pairs)=>pairs.flatMap(([key,what],k)=>[[(k?'   ':'')+key,color.bright],[' '+what,color.dim]])
 function drawHeader(s,w,q){
 const busy=[...panels.values()].filter(p=>p.proc||p.syncing||p.delegated?.size).length, waiting=q.waiting?.size
 const on=sgr=>`${sgr};${color.strip}`
 s.fill(0,0,w,color.strip)
 const all=totals(q.app), length=row=>row.reduce((n,[text])=>n+size(text),0)
 const brand=[' ◆ Buffet ',on('1;'+color.brand)], state=on(busy?color.good:waiting?color.warn:color.dim), rate=busy&&get('showSpeed')?speedParts(speed()).map(([t,c])=>[t,on(c)]):[]
 // A fixed width, so the buttons beside it do not move while someone wants to click them.
 if(rate.length)rate.push([' '.repeat(Math.max(1,22-length(rate))),color.strip])
 const status=[[busy?`● ${busy} working`:waiting?`● ${waiting} PR waiting`:'○ idle',state],['  ',color.strip]]
 const repo=[config.repo?` ${config.repo}  `:' no repo set  ',on(color.dim)], done=all&&all.done<all.total?[[`· ${Math.round(all.pct)}% done ${leftText(all,q.app.board.paused)}  `,on(color.brand)]]:[]
 const menu=(name,rest)=>[` ${name} ▾ `,()=>toggle(rest),rest]
 const views=['Tasks','Map','Usage','Graphs','Settings','Log'].map(name=>{const tab=name==='Map'?'Team':name;return [` ${name} `,()=>full(tab),tab]})
 const buttons=[[' + Agent ',fill('/add ')],[' Chief ',()=>goTo('Chief')],...views], format=menu('Format',{}), other=menu('More',{more:true})
 const need=list=>list.reduce((n,[t])=>n+t.length+1,0)
 // A narrow window drops the repo name and the progress first. After that, the buttons that do not fit go into a menu.
 const left=[[brand,repo,...status,...done,...rate],[brand,...status,...done,...rate],[brand,...status,...rate]].find(row=>length(row)+need(buttons)+need([format])<=w+1)
  ??[[' ◆ ',on('1;'+color.brand)],[busy?`● ${busy}`:waiting?`● ${waiting} PR`:'○ idle',state],['  ',color.strip],...rate]
 const spare=w+1-length(left)-need([format])
 more=[]
 if(need(buttons)>spare)while(buttons.length&&need(buttons)+need([other])>spare)more.unshift(buttons.pop())
 for(const [k,[text,run,kind]] of [...buttons,...more.length?[other]:[],format].entries()){
 const opens=typeof kind==='object', x=length(left)
 if(x+text.length>w)break
 hit(x,0,text.length,run,opens?'opens':undefined)
 const mine=opens&&drop&&!drop.id&&drop.more===kind.more
 if(mine)drop.x=x
 const lit=opens?mine:kind?layout.zoom&&layout.focus==='Queue'&&q.tab===kind:k&&layout.focus==='Chief'
 left.push([text,k&&!lit?`${color.bright};${color.pick}`:color.button],[' ',color.strip])
 }
 const right=keysHint(['Tab','focus'],['/','commands'],['^C','stop']).map(([text,sgr])=>[text,on(sgr)])
 s.parts(0,0,left)
 if(length(left)+length(right)+3<=w)s.parts(w-length(right)-1,0,right)
 }
 function drawPanel(s,b){
 const p=panels.get(b.id), live=b.id==='Queue', W=Math.max(4,b.w-1), H=Math.max(2,b.h), x=b.x, y=b.y+1
 const focus=b.id===layout.focus, accent=tint(p), inner=W-4, rows=[]
 s.box(x,y,W,H,focus?accent:color.edge)
 // A floating panel hides what is under it, including the spots to click.
 hits=hits.filter(h=>h.y<y||h.y>=y+H||h.x+h.W<=x||h.x>=x+W)
 const name=label(p), id=live?'Live':p.room?'Team chat':b.id, room=W-10
 // The name of the panel matters most, then what it does.
 const title=size(id)+2>room?fit(id,room):fit(` ${b.floating?'⧉ ':''}${id}${p.job?' '+p.job:''}${name?`${p.job?' ·':''} ${name}`:''} `,room)
 s.put(x+2,y,title,focus?`1;${accent};7`:`1;${accent}`)
 s.put(x+W-7,y,' ... ',focus||drop?.id===b.id?`${color.bright};${color.pick}`:color.bright)
 hit(x+W-7,y,5,()=>{toggle({id:b.id,page:''});if(p.provider)layout.focus=b.id},'opens')
 if(drop?.id===b.id){drop.right=x+W;drop.y=y+1}
 const account=p.chief?' runs the team ':p.parent?` for ${p.parent} `:p.account&&p.account!=='default'?` ${p.account} `:p.total?' orchestrator ':''
 if(account&&size(title)+size(account)+12<=W)s.put(x+W-8-size(account),y,account,color.dim)
 // A short panel keeps one line of settings so the conversation stays visible.
 const small=H<11, usage=config.fields?.usage!==false&&!!p.provider
 const pct=p.quota??(p.shared&&p.total?Math.round(100*p.left/p.total):null), spent=p.today?.day===today()?p.today.tokensIn+p.today.tokensOut:0, cap=limitOf(p,config)
 if(usage&&!small){
 const note=fit(` ${pct}% left`,Math.max(0,inner-4))
 if(pct==null)rows.push([[paid(p)?`Paid by key, ${tokens(spent)}${cap?` of ${tokens(cap)}`:''} tokens today`:['claude','openai'].includes(p.provider)?'Usage unknown':'Runs on this computer',color.dim]])
 else rows.push([...bar(pct,Math.min(20,Math.max(4,inner-size(note)))),[note,color.dim]])
 }
 if(p.provider){
 const model=` ${runsOn(p)} ▾ `, effort=` ${p.effort??'auto'} effort ▾ `
 if(size(model)+size(effort)+1<=inner){
 hit(x+2,y+1+rows.length,size(model),fill(`/model ${b.id} `))
 hit(x+3+size(model),y+1+rows.length,size(effort),fill(`/effort ${b.id} `))
 rows.push([[model,`${accent};${color.strip}`],[' ',''],[effort,`${color.base.slice(0,8)};${color.strip}`]])
 if(small&&usage&&pct!=null){const t=` ${pct}% left`;if(size(model)+size(effort)+1+size(t)<=inner)rows.at(-1).push([t,color.dim])}
 }else rows.push([[fit(model,inner),accent]])
 const app=panels.get('Queue')?.app, now=taskNow(app,p.task)??(p.chief?totals(app):null)
 if(now&&(now.task||now.done<now.total)&&inner>=24){
 const head=now.task?`${now.task.id} `:'All tasks ', tail=` ${Math.round(now.pct)}% ${leftText(now,!now.task&&app.board.paused)}`
 rows.push([[head,color.bright],...progressBar(now.pct,Math.max(4,Math.min(24,inner-size(head)-size(tail))),accent),[tail,color.dim]])
 }
 if(!small)rows.push([])
 }
 // Fill the panel with rows. Chats and logs stay at the newest line, other lists start at the top.
 const place=(list,tail)=>{
 const space=Math.max(0,H-2-rows.length), max=Math.max(0,list.length-space), was=scroll.get(b.id)??0
 // New lines at the end must not move what someone scrolled back to read. At another width the same text has other rows.
 const off=Math.max(0,Math.min(max,was&&tail&&p.across===inner?was+max-p.deep:was))
 p.deep=max;p.across=inner
 if(off)scroll.set(b.id,off);else scroll.delete(b.id)
 const from=tail?max-off:off
 rows.push(...(space?list.slice(from,from+space):[]))
 const hidden=max-from
 if(hidden&&W>24)s.put(x+2,y+H-1,` ↓ ${hidden} more `,color.warn)
 }
 if(live){
 let tx=x+2
 const tab=p.tab??'All', roomy=TABS.join('').length+3*TABS.length-1<=inner
 for(const name of TABS){
 const text=roomy?` ${name} `:name
 if(tx+text.length>x+W-2)break
 hit(tx,y+1,text.length,()=>{p.tab=name;scroll.delete('Queue')})
 s.put(tx,y+1,text,tab===name?`1;${accent};7`:color.dim);tx+=text.length+1
 }
 rows.push(null,[])
 // The row under the tabs picks how far back the graphs go, and leaves a single agent's view.
 if(tab==='Graphs'){
 const g=p.graph??={}
 tx=x+2
 for(const name of [...Object.keys(RANGES),...g.agent?[`Only ${g.agent}, show all`]:[]]){
 if(tx+size(name)+2>x+W-2)break
 const on=rangeOf(g)===name
 hit(tx,y+2,size(name)+2,()=>{if(RANGES[name]){g.range=name;g.from=get('graphRange')}else delete g.agent})
 s.put(tx,y+2,` ${name} `,on?`1;${accent};7`:color.dim);tx+=size(name)+3
 }
 rows.pop();rows.push(null,[])
 }
 if(tab==='Settings'){
 const v=settingsView(p.pick??={},inner,Math.max(1,H-2-rows.length),scroll.get('Queue'),focus)
 for(const spot of v.hits)hit(x+2+spot.x,y+1+rows.length+spot.r,spot.w,()=>{if(!focus){layout.back=layout.focus;layout.focus='Queue'}settingClick(p.pick,spot,saved)})
 scroll.set('Queue',v.from);rows.push(...v.rows)
 const help=' ↑↓ choose  ←→ change  Enter type  r reset '
 if(v.below>0&&W>24)s.put(x+2,y+H-1,` ↓ ${v.below} more `,color.warn)
 if(focus&&W>help.length+16)s.put(x+W-2-help.length,y+H-1,help,color.dim)
 }else{
 const waiting=p.waiting?.size?queueRows(p).map((r,k)=>[[(k?'  ':'● Buffet queue: ')+r,color.warn]]):[]
 const view=liveRows(panels,p,inner,H-2-rows.length-waiting.length)
 place([...waiting,...view.rows],view.tail)
 }}
 const space=Math.max(0,H-2-rows.length)
 if(p.room){
 const list=roomRows(panels,p,inner)
 if(!list.length&&!p.talking)for(const [text,sgr] of [['Agents talk to each other here',color.bright],['Click here and type a topic, or use',color.dim],['/discuss TOPIC. @B1 asks one agent',color.dim]])list.push([[fit(text,inner),sgr]])
 if(p.talking)list.push([],[[spin(),accent],[fit(p.speaker?`${p.speaker} is writing…`:'reading…',inner-2),color.dim]])
 place(list,true)
 }else if(live){}
 else if(config.fields?.logs!==false&&!p.lines.length&&!p.proc&&!p.syncing&&p.provider&&space>=5){
 const text=p.chief?[['Talk to the Chief about anything',color.bright],['It plans tasks, picks agents and steers them',color.dim],['Try: build X, or put E3 before E4 on A1',color.dim]]:p.parent?[['Ready for work',color.bright],[`${p.parent} can hand it tasks`,color.dim],[`Spends ${usageName(p.provider)} usage`,color.dim],[ownFolder(p)?'Works in its own folder':'Works in the main folder',color.dim]]
 :[[`Talk to ${name}`,color.bright],['Chat, or ask it to run your sub agents',color.dim],['Press + to add a sub agent',color.dim]]
 while(rows.length<(H-2-text.length>>1))rows.push([])
 for(const [line,sgr] of text){const t=fit(line,inner);rows.push([[' '.repeat(inner-size(t)>>1),''],[t,sgr]])}
 }else if(config.fields?.logs!==false){
 // Nothing goes at the top while someone reads further up, or the text would move under their eyes.
 const first=Math.max(0,p.lines.length-get('chatLines'));p.first=scroll.get(b.id)&&p.first<first?p.first:first
 const log=chatRows(p.lines.slice(p.first),Math.max(1,inner),accent)
 for(const m of p.queued??[])log.push([],[[fit(`Next: ${m}`,inner),color.dim]])
 if(p.proc||p.syncing||p.delegated?.size)log.push([[spin(),accent],[p.syncing?`${p.syncing}…`:p.delegated?.size?`waiting for ${[...p.delegated].join(', ')}…`:p.thinking?'thinking…':'working…',heldBack(p)?color.warn:color.dim]])
 if((p.proc||p.syncing)&&get('showSpeed')){
 const rate=speedParts(speed(b.id)), fits=[...log.at(-1),...rate].reduce((n,[t])=>n+size(t),2)<=inner
 if(fits)log.at(-1).push(['  ',''],...rate);else log.push(rate)
 }
 place(log,true)
 }
 rows.slice(0,H-2).forEach((row,r)=>row&&s.parts(x+2,y+1+r,row,inner))
 }
 const formats=()=>{
 const ui={layout,panels,home,send,fill,float:id=>pop(layout,id),note:text=>{note=text},limit:p=>{const n=limitOf(p,config);return n?n.toLocaleString('en-US'):'none'}}
 return drop.more?more.map(([name,run])=>({name:name.trim(),run})):drop.id?panelItems(ui,drop.id,drop.page):formatItems(ui)
 }
 // The dropdown under the Format button or a panel's settings button. Headings have nothing to choose.
 function drawDrop(s,w,h){
 if(drop?.id&&(!panels.has(drop.id)||panels.get(drop.id).closed)||drop?.more&&!more.length)drop=null
 if(!drop)return
 const items=formats(), col=Math.max(...items.map(m=>m.desc?size(m.name):0))+3
 const W=Math.min(w,Math.max(18,...items.map(m=>m.desc?col+size(m.desc):size(m.name)))+6), count=Math.min(items.length,h-5)
 if(count<1)return
 if(!usable(items[drop.pick]))drop.pick=Math.max(0,items.findIndex(usable))
 const x=Math.max(0,Math.min(drop.id?(drop.right??0)-W:drop.x??0,w-W)), Y=drop.id?Math.max(1,Math.min(drop.y??1,h-4-count)):1, top=Math.max(0,drop.pick-count+1)
 s.box(x,Y,W,count+2,color.brand)
 if(drop.id)s.put(x+2,Y,fit(` ${drop.id==='Queue'?'Live':drop.id==='Chat'?'Team chat':drop.id} settings `,W-4),`1;${color.brand}`)
 hits=hits.filter(q=>q.y<Y||q.y>Y+count+1||q.x+q.W<=x||q.x>=x+W)
 items.slice(top,top+count).forEach((m,k)=>{
 const y=Y+1+k, sel=top+k===drop.pick, on=sgr=>sel?`${sgr};${color.pick}`:sgr
 if(!usable(m)){s.put(x+2,y,fit(m.name,W-4),color.dim);return}
 if(sel)s.fill(x+1,y,W-2,color.pick)
 s.put(x+2,y,m.on?'●':' ',on(color.good))
 s.put(x+4,y,fit(m.name,W-6),on(color.bright))
 if(m.desc)s.put(x+4+col,y,fit(m.desc,W-col-6),on(sel?color.bright:color.dim))
 hit(x,y,W,()=>choose(m),'menu')
 })
 const help=' ↑↓ choose   Enter apply   Esc close '
 if(W>help.length+4)s.put(x+2,Y+count+1,help,color.dim)
 }
 function choose(item){
 if(item.page!==undefined){drop.pick=item.page?2:0;drop.page=item.page;return}
 drop=null;note='';item.run()}
 function drawMenu(s,w,h){
 const options=suggest(line,panels,chatTarget()), count=Math.min(8,options.length,h-5)
 if(pick>=options.length)pick=0
 if(count<1)return
 // Scroll so the selection stays visible, and start descriptions after the longest arguments.
 const top=Math.max(0,pick-count+1)
 const long=Math.max(...options.map(c=>size(c.desc))), col=Math.min(Math.max(w>>1,w-5-long),Math.max(...options.map(c=>6+c.name.length+c.args.length)))
 const W=Math.min(w-1,col+4+long), y=h-4-count
 s.box(0,y,W,count+2,color.brand)
 s.put(2,y,fit(' Commands ',W-4),`1;${color.brand}`)
 const place=` ${pick+1} of ${options.length} `
 if(W>place.length+16)s.put(W-2-place.length,y,place,color.dim)
 const help=' ↑↓ choose   Tab complete '
 if(W>help.length+4)s.put(2,y+count+1,help,color.dim)
 for(let k=0;k<count;k++)hit(0,y+1+k,W,()=>{pick=top+k;key('\r')})
 options.slice(top,top+count).forEach((c,k)=>{
 const row=y+1+k, sel=top+k===pick, on=sgr=>sel?`${sgr};${color.pick}`:sgr
 if(sel){s.fill(1,row,W-2,color.pick);s.put(1,row,'▌',on(color.brand))}
 s.put(3,row,fit(c.name,col-4),on(`1;${color.brand}`))
 s.put(4+c.name.length,row,fit(c.args,col-5-c.name.length),on(sel?color.bright:color.dim))
 s.put(col,row,fit(c.desc,W-col-2),on(sel?color.bright:''))
 })
 }
 // Buffet arranges the panels until the user moves one.
 function place(ids,w){
 if(!layout.custom){
 const key=JSON.stringify([ids,w>=120,layout.stack,layout.mode,layout.side,layout.order,layout.main])
 if(layout.auto!==key){layout.tree=autoTree(panels,ids,w,layout);layout.auto=key}
 return
 }
 const holds=(node,id)=>node===id||!!node&&typeof node==='object'&&(holds(node.a,id)||holds(node.b,id))
 const all=ids.map(id=>panels.get(id)).filter(p=>p.parent)
 if(ids.includes('Chat')&&!holds(layout.tree,'Chat')&&holds(layout.tree,'Queue'))move(layout,'Chat','Queue','y')
 for(const p of all){
 if(holds(layout.tree,p.id))continue
 const last=all.filter(o=>o.parent===p.parent&&o!==p&&holds(layout.tree,o.id)).at(-1)
 if(holds(layout.tree,p.parent))move(layout,p.id,last?.id??p.parent,'y')
 }
 }
 function draw(){
 const w=Math.max(20,o.columns||80),h=Math.max(8,o.rows||24)
 const s=frame(w,h), q=panels.get('Queue')
 hits=[]
 paint()
 const ids=shown()
 if(ids.length&&!ids.includes(layout.focus)){layout.focus=ids.includes(layout.back)?layout.back:ids.find(id=>panels.get(id).provider)??ids[0];layout.zoom=false}
 place(ids,w)
 boxes=ids.length?tiles(ids,w,h-3,layout):[]
 // Too small for all of them: show the one in use, with Live next to it when that fits. Tab goes to the others.
 const folded=boxes.some(b=>b.h<5||b.w<15)
 if(folded){
 const {focus}=layout, live=focus==='Queue', mate=live?ids.find(id=>id===layout.back)??ids.find(id=>panels.get(id).provider):ids.includes('Queue')&&'Queue', a=live?mate:focus, b=live?focus:mate
 boxes=mate&&mate!==focus&&(w>=90||h>=30)?tiles([a,b],w,h-3,{focus,tree:{a,b,axis:w>=90?'x':'y',ratio:.6}}):tiles(ids,w,h-3,{...layout,zoom:true})
 }
 drawHeader(s,w,q)
 for(const b of boxes)drawPanel(s,b)
 if(!ids.length){
 const y=Math.max(1,(h>>1)-2), button=' Open everything ', left=t=>Math.max(0,(w-size(t))>>1)
 s.put(left('Every panel is closed'),y,'Every panel is closed',color.bright)
 s.put(left(button),y+2,button,color.button)
 hit(left(button),y+2,button.length,()=>send('/open all'))
 }
 const masked=/\/share\s+add\s/i.test(line)?'/share add ********':line
 const target=chatTarget()
 const status=q.invite?`One-time code: ${q.invite}`:note||q.status||'', more=folded?`Tab: next panel, ${ids.indexOf(layout.focus)+1} of ${ids.length}`:'', gap=more&&size(more)+2<w/2?size(more)+2:0
 if(gap)s.put(w-gap+1,h-2,more,color.bright)
 s.put(1,h-2,fit(status,w-2-gap),q.invite?`1;${color.warn}`:color.dim)
 drawMenu(s,w,h)
 s.fill(0,h-1,w,color.strip)
 s.put(1,h-1,'❯',`1;${tint(panels.get(target))};${color.strip}`)
 // Keep the end of a long message in view, next to the cursor.
 let typed=clean(masked.slice(-2*w))
 while(size(typed)>w-5)typed=[...typed].slice(1).join('')
 const placeholder=panels.get(target)?.room?'Message the whole team, or @B1 to ask one agent':target?`Message ${target} ${runsOn(panels.get(target))}, or type / for commands`:'Type / for commands'
 s.put(3,h-1,typed||fit(placeholder,w-4),`${typed?color.bright:color.dim};${color.strip}`)
 drawDrop(s,w,h)
 const out='\x1b[?25l'+s.render()+at(3+size(typed),h-1)+'\x1b[?25h'
 if(out!==last){last=out;o.write(out)}
 }
 i.setRawMode(true);i.setEncoding('utf8');o.write('\x1b[?1049h\x1b[2J\x1b[?1002h\x1b[?1006h\x1b[?2004h')
 const resize=()=>{last='';o.write('\x1b[2J');draw()}
 o.on?.('resize',resize)
 function close(){
 clearTimeout(timer);clearTimeout(escape)
 i.off('data',receive);i.setRawMode(false);o.off?.('resize',resize)
 process.off('exit',close)
 o.write('\x1b[0m\x1b[?25h\x1b[?2004l\x1b[?1006l\x1b[?1002l\x1b[?1049l')
 }
 function action(a){
 const ids=shown()
 if(['left','right','up','down','stack','split'].includes(a))layout.custom=true
 if(a==='next')layout.focus=ids[(ids.indexOf(layout.focus)+1)%ids.length]
 else if(a==='zoom')layout.zoom=!layout.zoom
 else if(a==='pop')pop(layout,layout.focus)
 else arrange(layout,boxes.find(b=>b.id===layout.focus),a)
 }
 let pending='',paste=false
 function receive(chunk){
 if(chunk.includes('\x03')){
 line=pending=note='';paste=false;submit('/stop',{focus:chatTarget()});draw();return
 }
 pending+=chunk
 while(pending){
 if(pending.startsWith('\x1b[')&&!/^\x1b\[[0-?]*[ -/]*[@-~]/.test(pending)){
 if(pending.length<64)break
 pending='';break
 }
 // A lone Esc clears the line. Wait a moment, because longer keys start with the same byte.
 if(pending==='\x1b'){clearTimeout(escape);escape=setTimeout(()=>{if(pending!=='\x1b')return;pending='';if(drop)drop=null;else{line='';note='';const q=panels.get('Queue');if(q){q.status='';q.resetting=0}}draw()},200);break}
 const s=/^\x1b(?:\[[0-?]*[ -/]*[@-~]|O[A-Z])/.exec(pending)?.[0]??pending[0]
 pending=pending.slice(s.length)
 if(s==='\x1b[200~')paste=true
 else if(s==='\x1b[201~')paste=false
 else if(paste)line+=s.startsWith('\x1b')?'':s.replace(/[\x00-\x1f\x7f]/g,' ')
 else if(s==='\x15')line=''
 else key(s)
 }
 draw()
 }
 // Scroll a panel back towards older lines, or down a list that starts at the top.
 function turnPage(id,by){
 const q=panels.get('Queue'), down=id==='Queue'&&q.tab!=='Log'
 scroll.set(id,Math.max(0,(scroll.get(id)??0)+(down?-by:by)))
 }
 function key(s){
 if(drop&&!s.startsWith('\x1b[<')){
 const items=formats(), step=s==='\x1b[A'?-1:s==='\x1b[B'?1:0
 if(step){do drop.pick=(drop.pick+step+items.length)%items.length;while(!usable(items[drop.pick]));return}
 if(s==='\r'||s==='\n')return usable(items[drop.pick])&&choose(items[drop.pick])
 drop=null
 }
 if(!line&&onSettings()){
 const used=settingKey(panels.get('Queue').pick??={},s,saved)
 if(used===true)return
 if(used){line=used;pick=0;return}
 }
 const options=suggest(line,panels,chatTarget())
 if(s==='+'&&!line){line='/add ';pick=0;return}
 if(options.length){
 // A complete task or agent ID means exactly that one, never a longer one that starts the same.
 const whole=/^\/(?:move|swap|priority|pause|go|retry|drop|stop|switch|remove|close|open|ask|limit|bring) (?:e\d+ )?[a-z]{1,2}\d+(?:\.\d+)?$/i.test(line)
 const same=options.find(c=>c.name.toLowerCase()===line.toLowerCase()), chosen=pick?options[Math.min(pick,options.length-1)]:same??options[0]
 const complete=()=>{line=chosen.name+(chosen.args?' ':'');pick=0}
 if(s==='\x1b[A'){pick=(pick+options.length-1)%options.length;return}
 if(s==='\x1b[B'){pick=(pick+1)%options.length;return}
 if(s==='\t'||s==='\x1b[C'){complete();return}
 if((s==='\r'||s==='\n')&&(pick||same||!whole)){
 if(chosen.run)line=chosen.name
 else if(line.toLowerCase()!==chosen.name||chosen.args&&!/^(?:\[[^\]]*\] ?)+$/.test(chosen.args)){complete();return}
 }
 }
 const mouse=/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s)
 if(mouse){
 const [,button,x,y,type]=mouse
 if(button==='0'&&type==='M'){
 const spot=hits.findLast(h=>x>h.x&&x<=h.x+h.W&&+y===h.y+1), wasOpen=drop
 if(!spot?.menu&&!spot?.opens)drop=null
 if(spot){drag=null;spot.run();return}
 if(wasOpen)return
 }
 const box=boxes.findLast(b=>x>b.x&&x<=b.x+b.w&&y>b.y+1&&y<=b.y+b.h+1)
 if(button==='64'||button==='65'){if(box)turnPage(box.id,button==='64'?3:-3);return}
 if(type==='m'){
 if(drag?.header&&!drag.floating&&box&&panels.has(drag.id)&&box.id!==drag.id){layout.custom=true;move(layout,drag.id,box.id,y>box.y+1+box.h/2?'y':'x')}
 drag=null
 }else if(button==='32'&&drag?.floating&&layout.floats[drag.id]){
 const f=layout.floats[drag.id], w=o.columns,h=o.rows-3
 if(drag.header){
 f.x=(x-drag.dx)/Math.max(1,w-drag.w)
 f.y=(y-drag.dy)/Math.max(1,h-drag.h)
 }else{
 f.w=(x-drag.x)/w
 f.h=(y-1-drag.y)/h
 }
 }else if(button==='32'&&drag&&!drag.header){
 const parent=boxes.find(b=>b.id===drag.id)?.parents[0]
 if(parent)layout.custom=true
 if(parent)parent.node.ratio=((parent.node.axis==='x'?+x:y-1)-parent.start)/parent.size
 }else if(box&&button!=='32'){
 layout.focus=box.id
 if(button==='0')drag={...box,header:+y===box.y+2,dx:x-box.x,dy:y-box.y}
 if(button==='10')action('pop')
 if(button==='2')action(box.parents[0]?.node.axis==='x'?'stack':'split')
 if(button==='1')action('zoom')
 }
 }else if(s==='\x1b[5~'||s==='\x1b[6~')turnPage(layout.focus,s==='\x1b[5~'?10:-10)
 else if(['\x1bOQ','\x1b[12~'].includes(s)){if(layout.focus)toggle({id:layout.focus,page:''})}
 else if(Object.hasOwn(keys,s))action(keys[s])
 else if(s==='\r'||s==='\n'){
 const cmd=line.trim().replace(/^\/\S+/,c=>c.toLowerCase()).replace(/^\/switch to /i,'/switch ');line='';note=''
 const [op,name]=cmd.split(/ +/)
 if(op==='/quit'||op==='/exit'){submit('/stop');process.exit()}
 try{
 if(op==='/save'||op==='/layout'){
 const next=preset(home,name||'',op==='/save'?layout:null)
 next.custom=true;layout=next
 note=`${op==='/save'?'Saved this layout as':'Now using the layout'} ${name}`
 }
 else if(op==='/settings'&&name&&name!=='reset'){
 const id=findPanel(panels,name)
 if(id&&!panels.get(id).closed){goTo(id);toggle({id,page:''})}
 else note=`There is no open panel called "${name}"`
 }
 else if(op==='/switch'){
 const id=findPanel(panels,name??'')
 if(id&&!panels.get(id).closed&&(panels.get(id).provider||panels.get(id).room)){goTo(id);note=`Now talking to ${id==='Chat'?'the team':id}`}
 else note=`There is no open agent called "${name??''}". Type /switch and a space to see them`
 }
 else if(op==='/chat'){if(panels.get('Chat')?.closed)send('/open Chat');layout.focus='Chat';layout.zoom=false}
 else if(op==='/format')drop={pick:0}
 else if(op==='/help'){send(cmd);full('Help')}
 else if(op==='/phone'){send(cmd);if(!layout.zoom||layout.focus!=='Queue'||panels.get('Queue').tab!=='Help')full('Help')}
 else if(/^\/remove \S+$/.test(cmd)&&panels.get(findPanel(panels,name))?.parent)drop={id:findPanel(panels,name),page:'delete',pick:0}
 else if(op==='/map')full('Team')
 else if(op==='/log')full('Log')
 else if(op==='/prs')full('PRs')
 else if(op==='/tasks')full('Tasks')
 else if(op==='/usage')full('Usage')
 else if(cmd==='/set'||cmd==='/settings')full('Settings')
 else if(op==='/graphs'){
 const q=panels.get('Queue'), rest=cmd.slice(8).trim(), g={...q.graph}, was=q.tab==='Graphs'&&layout.zoom
 for(const word of rest.replace(/(^| )(\d+) +(?=[mhd])/gi,'$1$2').split(/ +/).filter(Boolean)){
 const range=Object.keys(RANGES).find(r=>r.replace(' ','').startsWith(word.toLowerCase().replace(/^10m.*/,'10min'))), id=findPanel(panels,word)
 if(range){g.range=range;g.from=get('graphRange')}
 else if(word.toLowerCase()==='all')delete g.agent
 else if(id&&panels.get(id).provider)g.agent=id
 else throw note=`Use it like this: /graphs [10min|1hour|1day] [AGENT|all]`
 }
 q.graph=g
 if(!rest||!was)full('Graphs')
 }
 else if(op==='/pop'||name&&(op==='/split'||op==='/stack')){
 const id=name?findPanel(panels,name):layout.focus
 if(!shown().includes(id))note=`There is no open panel called "${name??''}"`
 else if(op==='/pop')pop(layout,id)
 else{layout.custom=true;move(layout,id,layout.focus,op==='/split'?'x':'y')}
 }
 else if(op==='/split'||op==='/stack')action(op.slice(1))
 else if(cmd){scroll.delete(chatTarget());send(cmd)}
 }catch{note||=op==='/save'?'Use only letters, numbers, - and _ in the name':op==='/layout'?`There is no saved layout called "${name??''}". /save NAME makes one`:'That command failed. Try /help'}
 }else if(['\x7f','\b'].includes(s))line=[...line].slice(0,-1).join('')
 else if(!s.includes('\x1b'))line+=s.replace(/[\x00-\x1f]/g,'')
 }
 draw()
 const loop=()=>{timer=setTimeout(()=>{tick++;draw();loop()},get('redraw'))}
 loop()
 process.once('exit',close)
 i.on('data',receive)
 return close
}
