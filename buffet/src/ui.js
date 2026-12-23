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
export {tiles}
export function queueRows(panel,now=Date.now()){
 if(!panel.waiting)return []
 return [`${panel.waiting.size} waiting`,...[...panel.waiting].map(([pr,start])=>
  `#${pr} ${Math.max(0,Math.floor((now-start)/1000))}s`)]
}
export function startUI({config,home,panels,submit},terminal=process){
 const {stdin:i,stdout:o}=terminal
 let layout={ratio:.5,focus:panels.keys().next().value},line='',boxes=[],note='',last='',pick=0,tick=0
 let drag
 const keys={'\t':'next','\x13':'stack','\x16':'split','\x1a':'zoom','\x1b[D':'left','\x1b[C':'right','\x1b[A':'up','\x1b[B':'down',...config.keys}
 const at=(x,y)=>`\x1b[${y+1};${x+1}H`
 keys['\x10']??='pop'
 const clean=s=>String(s).replace(/[\x00-\x1f\x7f-\x9f]/g,' ')
 const clip=(s,w)=>clean(s).slice(0,Math.max(0,w-1))
 // Cell buffer: each cell is [char, sgr]. Whole frame is diffed so nothing flickers.
 function frame(w,h){
 const grid=Array.from({length:h},()=>Array.from({length:w},()=>[' ','']))
 const put=(x,y,text,sgr='')=>{
 if(y<0||y>=h)return
 ;[...clean(text)].forEach((ch,k)=>{if(x+k>=0&&x+k<w)grid[y][x+k]=[ch,sgr]})
 }
 const fill=(x,y,len,sgr)=>put(x,y,' '.repeat(Math.max(0,len)),sgr)
 const render=()=>grid.map((row,y)=>{
 let out=at(0,y),cur=null
 for(const [ch,sgr] of row){if(sgr!==cur){out+='\x1b[0m'+(sgr?`\x1b[${sgr}m`:'');cur=sgr}out+=ch}
 return out+'\x1b[0m'
 }).join('')
 return {put,fill,render}
 }
 function bar(pct,width){
 const n=Math.max(0,Math.min(width,Math.round(pct/100*width)))
 const color=pct>50?'32':pct>20?'33':'31'
 return [['█'.repeat(n),color],['░'.repeat(width-n),'90']]
 }
 function wrap(text,width){
 const out=[]
 for(const part of String(text).split('\n')){
 const chars=[...clean(part)]
 if(!chars.length){out.push('');continue}
 for(let k=0;k<chars.length;k+=width)out.push(chars.slice(k,k+width).join(''))
 }
 return out
 }
 const tone=l=>l.startsWith('❯ ')?'1;36':l.startsWith('⚙')?'90':l.startsWith('✗')?'31':l.startsWith('■')?'33':''
 const chatTarget=()=>panels.get(layout.focus)?.provider?layout.focus:[...panels.keys()].find(id=>panels.get(id).provider)
 function draw(){
 const w=Math.max(20,o.columns||80),h=Math.max(8,o.rows||24)
 const s=frame(w,h), q=panels.get('Queue')
 boxes=tiles([...panels.keys()],w,h-3,layout)
 s.fill(0,0,w,'48;5;236')
 s.put(1,0,' BUFFET ','1;30;46')
 const busy=q.waiting?.size?`${q.waiting.size} PR waiting`:'idle'
 s.put(10,0,`${[...panels.keys()].length-1} agents · ${busy}`,'37;48;5;236')
 const hint='Tab focus · / commands · ^C stop'
 s.put(w-hint.length-1,0,hint,'90;48;5;236')
 for(const b of boxes){
 const p=panels.get(b.id), W=Math.max(4,b.w-1), H=Math.max(2,b.h), x=b.x, y=b.y+1
 const focus=b.id===layout.focus, edge=focus?'36':'90'
 for(let r=0;r<H;r++)s.fill(x,y+r,W,'')
 s.put(x,y,'╭'+'─'.repeat(W-2)+'╮',edge)
 for(let r=1;r<H-1;r++){s.put(x,y+r,'│',edge);s.put(x+W-1,y+r,'│',edge)}
 s.put(x,y+H-1,'╰'+'─'.repeat(W-2)+'╯',edge)
 const title=` ${b.floating?'⧉ ':''}${b.id} `, sub=[p.provider,p.account].filter(Boolean).join(' · ')
 s.put(x+2,y,clip(title,W-3),focus?'1;30;46':'1;37')
 if(sub)s.put(x+3+title.length,y,clip(` ${sub} `,W-5-title.length),'90')
 const inner=W-4, rows=[]
 if(p.total&&config.fields?.usage!==false){
 const pct=p.quota??Math.round(100*p.left/p.total)
 rows.push([...bar(pct,Math.min(20,Math.max(4,inner-18))),[` ${p.left}/${p.total} calls${p.quota==null?'':` · ${p.quota}%`}`,'37']])
 }
 for(const r of queueRows(p))rows.push([[r,'33']])
 if(config.fields?.logs!==false){
 const log=[]
 for(const l of p.lines){const t=tone(l);for(const piece of wrap(l,Math.max(1,inner)))log.push([[piece,t]])}
 if(p.proc)log.push([[`${'⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[tick%10]} ${p.thinking?'thinking':'working'}…`,'36']])
 rows.push(...log.slice(-Math.max(0,H-2-rows.length)))
 }
 rows.slice(0,H-2).forEach((parts,r)=>{
 let cx=x+2
 for(const [text,sgr] of parts){const t=clip(text,inner+2-(cx-x-2));s.put(cx,y+1+r,t,sgr);cx+=[...t].length}
 })
 }
 const masked=/\/share\s+add\s/i.test(line)?'/share add ********':line
 const target=chatTarget()
 const status=q.invite?`One-time code: ${q.invite}`:note||q.status||''
 s.fill(0,h-2,w,'')
 s.put(1,h-2,clip(status,w-1),q.invite?'1;33':'90')
 const options=suggest(line)
 if(pick>=options.length)pick=0
 options.slice(0,8).forEach((c,k,list)=>{
 const row=h-2-list.length+k, sel=k===pick
 s.fill(0,row,w,sel?'48;5;24':'48;5;235')
 s.put(2,row,c.name,sel?'1;37;48;5;24':'1;36;48;5;235')
 s.put(3+c.name.length,row,c.args,sel?'37;48;5;24':'90;48;5;235')
 s.put(26,row,clip(c.desc,w-27),sel?'37;48;5;24':'37;48;5;235')
 })
 s.fill(0,h-1,w,'')
 s.put(0,h-1,'❯ ','1;36')
 const shown=clip(masked.slice(-(w-4)),w-2)
 const placeholder=target?`Message ${target}, or type / for commands`:'Type / for commands'
 s.put(2,h-1,shown||placeholder,shown?'':'90')
 const out='\x1b[?25l'+s.render()+at(2+(shown?[...shown].length:0),h-1)+'\x1b[?25h'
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
 const options=suggest(line)
 if(options.length){
 const chosen=options[Math.min(pick,options.length-1)]
 const complete=()=>{line=chosen.name+(chosen.args?' ':'');pick=0}
 if(s==='\x1b[A'){pick=(pick+options.length-1)%options.length;return}
 if(s==='\x1b[B'){pick=(pick+1)%options.length;return}
 if(s==='\t'||s==='\x1b[C'){complete();return}
 if((s==='\r'||s==='\n')&&(line!==chosen.name||chosen.args)){complete();return}
 }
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
 const cmd=line.trim();line='';note=''
 const [op,name]=cmd.split(/ +/)
 if(op==='/quit'){submit('/stop');process.exit()}
 try{
 if(op==='/save'||op==='/layout')layout=preset(home,name||'',op==='/save'?layout:null)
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
