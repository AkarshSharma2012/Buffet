import fs from 'node:fs'
import path from 'node:path'
export function preset(home,name,value){
 if(!/^[\w-]+$/.test(name)) throw Error('invalid preset')
 const file=path.join(home,`layout-${name}.json`)
 if(value)fs.writeFileSync(file,JSON.stringify(value))
 return JSON.parse(fs.readFileSync(file))
}
import {tiles,arrange,move,pop} from './layout.js'
import {suggest} from './commands.js'
import {findPanel,usageName} from './team.js'
import {liveRows} from './live.js'
import {color,tint,label,clean,cell,size,fit,wrap,chatRows} from './render.js'
export {tiles,wrap}
export function queueRows(panel,now=Date.now()){
 if(!panel.waiting)return []
 return [`${panel.waiting.size} waiting`,...[...panel.waiting].map(([pr,start])=>
  `#${pr} ${Math.max(0,Math.floor((now-start)/1000))}s`)]
}
export function startUI({config,home,panels,submit},terminal=process){
 const {stdin:i,stdout:o}=terminal
 let layout={ratio:.5,focus:panels.keys().next().value},line='',boxes=[],note='',last='',pick=0,tick=0,plus=null,menu=null
 let drag
 const keys={'\t':'next','\x13':'stack','\x16':'split','\x1a':'zoom','\x1b[D':'left','\x1b[C':'right','\x1b[A':'up','\x1b[B':'down',...config.keys}
 const at=(x,y)=>`\x1b[${y+1};${x+1}H`
 keys['\x10']??='pop'
 // Cell buffer: each cell is [char, sgr]. Whole frame is diffed so nothing flickers.
 function frame(w,h){
 const grid=Array.from({length:h},()=>Array.from({length:w},()=>[' ','']))
 const put=(x,y,text,sgr='')=>{
 if(y<0||y>=h)return
 for(const ch of clean(text)){
 const n=cell(ch)
 if(!n){if(grid[y][x-1]?.[0])grid[y][x-1][0]+=ch;continue}
 if(x>=0&&x+n<=w){grid[y][x]=[ch,sgr];if(n===2)grid[y][x+1]=['',sgr]}
 x+=n
 }
 }
 const parts=(x,y,row)=>{for(const [text,sgr] of row){put(x,y,text,sgr);x+=size(text)}}
 const fill=(x,y,len,sgr)=>put(x,y,' '.repeat(Math.max(0,len)),sgr)
 const box=(x,y,W,H,edge)=>{
 for(let r=0;r<H;r++)fill(x,y+r,W,'')
 put(x,y,'╭'+'─'.repeat(W-2)+'╮',edge)
 for(let r=1;r<H-1;r++){put(x,y+r,'│',edge);put(x+W-1,y+r,'│',edge)}
 put(x,y+H-1,'╰'+'─'.repeat(W-2)+'╯',edge)
 }
 const render=()=>grid.map((row,y)=>{
 let out=at(0,y),cur=null
 for(const [ch,sgr] of row){if(sgr!==cur){out+=`\x1b[0;${color.base}${sgr?';'+sgr:''}m`;cur=sgr}out+=ch}
 return out+'\x1b[0m'
 }).join('')
 return {put,parts,fill,box,render}
 }
 function bar(pct,width){
 const n=Math.max(0,Math.min(width,Math.round(pct/100*width)))
 return [['█'.repeat(n),pct>50?color.good:pct>20?color.warn:color.bad],['░'.repeat(width-n),color.edge]]
 }
 const chatTarget=()=>panels.get(layout.focus)?.provider?layout.focus:[...panels.keys()].find(id=>panels.get(id).provider)
 const keysHint=(...pairs)=>pairs.flatMap(([key,what],k)=>[[(k?'   ':'')+key,color.bright],[' '+what,color.dim]])
 const length=row=>row.reduce((n,[text])=>n+size(text),0)
 function drawHeader(s,w,q){
 const busy=[...panels.values()].filter(p=>p.proc||p.delegated?.size).length, waiting=q.waiting?.size
 const on=sgr=>`${sgr};${color.strip}`
 s.fill(0,0,w,color.strip)
 const left=[[' ◆ Buffet ',on('1;'+color.brand)],[config.repo?` ${config.repo}  `:' no repo set  ',on(color.dim)],
 [busy?`● ${busy} working`:waiting?`● ${waiting} PR waiting`:'○ idle',on(busy?color.good:waiting?color.warn:color.dim)],['  ',color.strip]]
 const add=' + Sub agent '
 if(length(left)+add.length+1>w)left.splice(1,1)
 plus={from:length(left)+1,to:length(left)+add.length}
 left.push([add,color.button])
 const right=keysHint(['Tab','focus'],['/','commands'],['^C','stop']).map(([text,sgr])=>[text,on(sgr)])
 s.parts(0,0,left)
 if(length(left)+length(right)+3<=w)s.parts(w-length(right)-1,0,right)
 }
 function drawPanel(s,b){
 const p=panels.get(b.id), W=Math.max(4,b.w-1), H=Math.max(2,b.h), x=b.x, y=b.y+1
 const focus=b.id===layout.focus, accent=tint(p), inner=W-4, rows=[]
 s.box(x,y,W,H,focus?accent:color.edge)
 const name=label(p), title=fit(` ${b.floating?'⧉ ':''}${b.id==='Queue'?'Live':b.id}${name?' '+name:''} `,W-4)
 s.put(x+2,y,title,focus?`1;${accent};7`:`1;${accent}`)
 const account=p.parent?` for ${p.parent} `:p.account&&p.account!=='default'?` ${p.account} `:p.total?' orchestrator ':''
 if(account&&size(title)+size(account)+6<=W)s.put(x+W-2-size(account),y,account,color.dim)
 if((p.total||p.quota!=null)&&config.fields?.usage!==false){
 const pct=p.quota??Math.round(100*p.left/p.total)
 const full=` ${pct}% left${p.total?`  ${p.left}/${p.total} calls`:''}`, note=size(full)+6<=inner?full:fit(` ${pct}% left`,Math.max(0,inner-4))
 rows.push([...bar(pct,Math.min(20,Math.max(4,inner-size(note)))),[note,color.dim]],[])
 }
 if(b.id==='Queue'){
 rows.push(...liveRows(panels,p,inner))
 if(p.waiting?.size)rows.push([],...queueRows(p).map((r,k)=>[[(k?'  ':'● Buffet queue: ')+r,color.warn]]))
 if(p.lines.length)rows.push([],[['Log',color.bright]])
 }
 const space=Math.max(0,H-2-rows.length)
 if(config.fields?.logs!==false&&!p.lines.length&&!p.proc&&p.provider&&space>=5){
 const text=p.parent?[['Ready for work',color.bright],[`${p.parent} can hand it tasks`,color.dim],[`Spends ${usageName(p.provider)} usage`,color.dim]]
 :[[`Talk to ${name}`,color.bright],['Chat, or ask it to run your sub agents',color.dim],['Press + to add a sub agent',color.dim]]
 while(rows.length<(H-2-text.length>>1))rows.push([])
 for(const [line,sgr] of text){const t=fit(line,inner);rows.push([[' '.repeat(inner-size(t)>>1),''],[t,sgr]])}
 }else if(config.fields?.logs!==false){
 const log=chatRows(p.lines.slice(-200),Math.max(1,inner),accent)
 for(const m of p.queued??[])log.push([],[[fit(`Next: ${m}`,inner),color.dim]])
 if(p.proc||p.delegated?.size)log.push([[`${'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[tick%10]} `,accent],[p.delegated?.size?`waiting for ${[...p.delegated].join(', ')}…`:p.thinking?'thinking…':'working…',color.dim]])
 rows.push(...(space?log.slice(-space):[]))
 }
 rows.slice(0,H-2).forEach((row,r)=>s.parts(x+2,y+1+r,row))
 }
 function drawMenu(s,w,h){
 menu=null
 const options=suggest(line,panels), count=Math.min(8,options.length,h-5)
 if(pick>=options.length)pick=0
 if(count<1)return
 // Scroll so the selection stays visible, and start descriptions after the longest arguments.
 const top=Math.max(0,pick-count+1)
 const col=Math.min(w>>1,Math.max(...options.map(c=>6+c.name.length+c.args.length)))
 const W=Math.min(w-1,col+4+Math.max(...options.map(c=>size(c.desc)))), y=h-4-count
 s.box(0,y,W,count+2,color.brand)
 s.put(2,y,fit(' Commands ',W-4),`1;${color.brand}`)
 const place=` ${pick+1} of ${options.length} `
 if(W>place.length+16)s.put(W-2-place.length,y,place,color.dim)
 const help=' ↑↓ choose   Tab complete '
 if(W>help.length+4)s.put(2,y+count+1,help,color.dim)
 menu={y:y+1,top,count,W}
 options.slice(top,top+count).forEach((c,k)=>{
 const row=y+1+k, sel=top+k===pick, on=sgr=>sel?`${sgr};${color.pick}`:sgr
 if(sel){s.fill(1,row,W-2,color.pick);s.put(1,row,'▌',on(color.brand))}
 s.put(3,row,c.name,on(`1;${color.brand}`))
 s.put(4+c.name.length,row,fit(c.args,col-5-c.name.length),on(color.dim))
 s.put(col,row,fit(c.desc,W-col-2),on(sel?color.bright:''))
 })
 }
// Keep each sub agent next to its orchestrator, and on a wide screen give Live its own column.
 function place(w){
 const holds=(node,id)=>node===id||!!node&&typeof node==='object'&&(holds(node.a,id)||holds(node.b,id))
 const all=[...panels.values()].filter(p=>p.parent), agents=[...panels.keys()].filter(id=>id!=='Queue'&&!panels.get(id).parent)
 if(!layout.tree&&agents.length&&panels.has('Queue')){
 let tree=agents[0]
 agents.slice(1).forEach((id,k)=>tree={a:tree,b:id,axis:layout.stack?'y':'x',ratio:(k+1)/(k+2)})
 layout.tree={a:tree,b:'Queue',axis:w>=120?'x':'y',ratio:w>=120?.68:.7}
 }
 for(const p of all){
 if(holds(layout.tree,p.id))continue
 const last=all.filter(o=>o.parent===p.parent&&o!==p&&holds(layout.tree,o.id)).at(-1)
 if(holds(layout.tree,p.parent))move(layout,p.id,last?.id??p.parent,'y')
 }
 }
 function draw(){
 const w=Math.max(20,o.columns||80),h=Math.max(8,o.rows||24)
 const s=frame(w,h), q=panels.get('Queue')
 place(w)
 boxes=tiles([...panels.keys()],w,h-3,layout)
 drawHeader(s,w,q)
 for(const b of boxes)drawPanel(s,b)
 const masked=/\/share\s+add\s/i.test(line)?'/share add ********':line
 const target=chatTarget()
 const status=q.invite?`One-time code: ${q.invite}`:note||q.status||''
 s.put(1,h-2,fit(status,w-2),q.invite?`1;${color.warn}`:color.dim)
 drawMenu(s,w,h)
 s.fill(0,h-1,w,color.strip)
 s.put(1,h-1,'❯',`1;${tint(panels.get(target))};${color.strip}`)
 // Keep the end of a long message in view, next to the cursor.
 let shown=clean(masked)
 while(size(shown)>w-5)shown=[...shown].slice(1).join('')
 const placeholder=target?`Message ${target} ${label(panels.get(target))}, or type / for commands`:'Type / for commands'
 s.put(3,h-1,shown||fit(placeholder,w-4),`${shown?color.bright:color.dim};${color.strip}`)
 const out='\x1b[?25l'+s.render()+at(3+size(shown),h-1)+'\x1b[?25h'
 if(out!==last){last=out;o.write(out)}
 }
 i.setRawMode(true);i.setEncoding('utf8');o.write('\x1b[?1049h\x1b[2J\x1b[?1002h\x1b[?1006h\x1b[?2004h')
 const resize=()=>{last='';o.write('\x1b[2J');draw()}
 o.on?.('resize',resize)
 function close(){
 clearInterval(timer)
 i.off('data',receive);i.setRawMode(false);o.off?.('resize',resize)
 process.off('exit',close)
 o.write('\x1b[0m\x1b[?25h\x1b[?2004l\x1b[?1006l\x1b[?1002l\x1b[?1049l')
 }
 function action(a){
 const ids=[...panels.keys()]
 if(a==='next')layout.focus=ids[(ids.indexOf(layout.focus)+1)%ids.length]
 else if(a==='zoom')layout.zoom=!layout.zoom
 else if(a==='pop')pop(layout,layout.focus)
 else arrange(layout,boxes.find(b=>b.id===layout.focus),a)
 }
 let pending='',paste=false
 function receive(chunk){
 if(chunk.includes('\x03')){
 line=pending='';paste=false;submit('/stop',{focus:chatTarget()});draw();return
 }
 pending+=chunk
 while(pending){
 if(pending.startsWith('\x1b[')&&!/^\x1b\[[0-?]*[ -/]*[@-~]/.test(pending)){
 if(pending.length<64)break
 pending='';break
 }
 if(pending==='\x1b')break
 const s=/^\x1b\[[0-?]*[ -/]*[@-~]/.exec(pending)?.[0]??pending[0]
 pending=pending.slice(s.length)
 if(s==='\x1b[200~')paste=true
 else if(s==='\x1b[201~')paste=false
 else if(paste)line+=s.startsWith('\x1b')?'':s.replace(/[\x00-\x1f\x7f]/g,' ')
 else if(s==='\x15')line=''
 else key(s)
 }
 draw()
 }
 function key(s){
 const options=suggest(line,panels)
 if(s==='+'&&!line){line='/add ';pick=0;return}
 if(options.length){
 const chosen=options[Math.min(pick,options.length-1)]
 const complete=()=>{line=chosen.name+(chosen.args?' ':'');pick=0}
 if(s==='\x1b[A'){pick=(pick+options.length-1)%options.length;return}
 if(s==='\x1b[B'){pick=(pick+1)%options.length;return}
 if(s==='\t'||s==='\x1b[C'){complete();return}
 if(s==='\r'||s==='\n'){
 if(chosen.run)line=chosen.name
 else if(line!==chosen.name||chosen.args){complete();return}
 }
 }
 const mouse=/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s)
 if(mouse){
 const [,button,x,y,type]=mouse
 if(button==='0'&&type==='M'){
 if(+y===1&&plus&&x>=plus.from&&x<=plus.to){line='/add ';pick=0;return}
 const row=y-1-(menu?.y??0)
 if(menu&&row>=0&&row<menu.count&&x<=menu.W){pick=menu.top+row;return key('\r')}
 }
 const box=boxes.findLast(b=>x>b.x&&x<=b.x+b.w&&y>b.y+1&&y<=b.y+b.h+1)
 if(type==='m'){
 if(drag?.header&&!drag.floating&&box&&panels.has(drag.id))move(layout,drag.id,box.id,y>box.y+1+box.h/2?'y':'x')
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
 if(parent)parent.node.ratio=((parent.node.axis==='x'?+x:y-1)-parent.start)/parent.size
 }else if(box&&button!=='32'){
 layout.focus=box.id
 if(button==='0')drag={...box,header:+y===box.y+2,dx:x-box.x,dy:y-box.y}
 if(button==='10')action('pop')
 if(button==='2')action(box.parents[0]?.node.axis==='x'?'stack':'split')
 if(button==='1')action('zoom')
 }
 }else if(Object.hasOwn(keys,s))action(keys[s])
 else if(s==='\r'||s==='\n'){
 const cmd=line.trim();line='';note=''
 const [op,name]=cmd.split(/ +/)
 if(op==='/quit'){submit('/stop');process.exit()}
 try{
 if(op==='/save'||op==='/layout')layout=preset(home,name||'',op==='/save'?layout:null)
 else if(op==='/switch'){
 const id=findPanel(panels,name??'')
 if(id&&panels.get(id).provider)layout.focus=id
 else note=`No agent called ${name??''}. Type /switch and a space to see them`
 }
 else if(op==='/pop'&&panels.has(name||layout.focus))pop(layout,name||layout.focus)
 else if(op==='/split'||op==='/stack'){
 if(!name)action(op.slice(1))
 else if(panels.has(name))move(layout,name,layout.focus,op==='/split'?'x':'y')
 }else if(cmd)submit(cmd,{focus:chatTarget()})
 }catch{note='That command failed. Try /help'}
 }else if(['\x7f','\b'].includes(s))line=line.slice(0,-1)
 else if(!s.includes('\x1b'))line+=s.replace(/[\x00-\x1f]/g,'')
 }
 draw()
 const timer=setInterval(()=>{tick++;draw()},120)
 process.once('exit',close)
 i.on('data',receive)
 return close
}
