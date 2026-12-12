import fs from 'node:fs'
import path from 'node:path'
export function preset(home,name,value){
 if(!/^[\w-]+$/.test(name)) throw Error('invalid preset')
 const file=path.join(home,`layout-${name}.json`)
 if(value)fs.writeFileSync(file,JSON.stringify(value))
 return JSON.parse(fs.readFileSync(file))
}
import {tiles,arrange,move,pop} from './layout.js'
export {tiles}
export function queueRows(panel,now=Date.now()){
 if(!panel.waiting)return []
 return [`${panel.waiting.size} waiting`,...[...panel.waiting].map(([pr,start])=>
  `#${pr} ${Math.max(0,Math.floor((now-start)/1000))}s`)]
}
export function startUI({config,home,panels,submit},terminal=process){
 const {stdin:i,stdout:o}=terminal
 let layout={ratio:.5,focus:panels.keys().next().value},line='',boxes=[],note='Tab focus | Ctrl-S stack | Ctrl-Z zoom | arrows resize | /quit'
 let drag
 const keys={'\t':'next','\x13':'stack','\x16':'split','\x1a':'zoom','\x1b[D':'left','\x1b[C':'right','\x1b[A':'up','\x1b[B':'down',...config.keys}
 const at=(x,y)=>`\x1b[${y+1};${x+1}H`
 keys['\x10']??='pop'
 const clip=(s,w)=>String(s).replace(/[^ -~]/g,'?').slice(0,Math.max(0,w-1))
 function draw(){
 const w=o.columns,h=o.rows
 boxes=tiles([...panels.keys()],w,h-3,layout)
 let out='\x1b[2J'+at(0,0)+'\x1b[1;36m'+clip(' BUFFET   '+note,w)+'\x1b[0m'
 for(const b of boxes){
 const p=panels.get(b.id), n=Math.round((p.quota??(100*p.left/p.total))/10)||0
 const head=` ${b.floating?'[float] ':''}${b.id}  ${p.provider||''} ${p.account||''}`
 if(b.floating)for(let row=0;row<b.h;row++)out+=at(b.x,b.y+1+row)+' '.repeat(Math.max(0,b.w-1))
 const rows=[head,...queueRows(p)]
 if(p.total&&config.fields?.usage!==false)rows.push(` [${'#'.repeat(n)}${'.'.repeat(10-n)}] ${p.quota==null?'':p.quota+'% left '}${p.left}/${p.total} calls`)
 if(config.fields?.logs!==false&&b.h>rows.length)rows.push(...p.lines.slice(rows.length-b.h))
 rows.slice(0,Math.max(0,b.h)).forEach((s,j)=>{out+=at(b.x,b.y+j+1)+(j?'':`\x1b[${b.id===layout.focus?config.theme?.active||46:44};30m`)+clip(s,b.w).padEnd(Math.max(0,b.w-1))+'\x1b[0m'})
 }
 const invite=panels.get('Queue').invite
 const show=/\/share\s+add\s/i.test(line)?'/share add ********':line
 o.write(out+at(0,h-2)+clip(invite?'One-time code: '+invite:'',w)+at(0,h-1)+'> '+clip(show.slice(-Math.max(1,w-4)),w-2))
 }
 i.setRawMode(true);i.setEncoding('utf8');o.write('\x1b[?1049h\x1b[?1002h\x1b[?1006h\x1b[?2004h')
 function close(){
 clearInterval(timer)
 i.off('data',receive);i.setRawMode(false)
 process.off('exit',close)
 o.write('\x1b[?2004l\x1b[?1006l\x1b[?1002l\x1b[?1049l')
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
 line=pending='';paste=false;submit('/stop');draw();return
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
 const mouse=/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s)
 if(mouse){
 const [,button,x,y,type]=mouse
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
 const cmd=line.trim();line=''
 const [op,name]=cmd.split(/ +/)
 if(op==='/quit'){submit('/stop');process.exit()}
 try{
 if(op==='/save'||op==='/layout')layout=preset(home,name||'',op==='/save'?layout:null)
 else if(op==='/pop'&&panels.has(name||layout.focus))pop(layout,name||layout.focus)
 else if(op==='/split'||op==='/stack'){
 if(!name)action(op.slice(1))
 else if(panels.has(name))move(layout,name,layout.focus,op==='/split'?'x':'y')
 }else if(cmd)submit(cmd)
 }catch{note='Command failed'}
 }else if(['\x7f','\b'].includes(s))line=line.slice(0,-1)
 else if(!s.includes('\x1b'))line+=s.replace(/[\x00-\x1f]/g,'')
 }
 draw()
 const timer=setInterval(draw,250)
 process.once('exit',close)
 i.on('data',receive)
 return close
}
