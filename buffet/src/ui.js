import fs from 'node:fs'
import path from 'node:path'
export function preset(home,name,value){
 if(!/^[\w-]+$/.test(name)) throw Error('invalid preset')
 const file=path.join(home,`layout-${name}.json`)
 if(value)fs.writeFileSync(file,JSON.stringify(value))
 return JSON.parse(fs.readFileSync(file))
}
export function tiles(ids,w,h,{stack,zoom,ratio,focus}){
 if(zoom&&ids.includes(focus))ids=[focus]
 const cols=stack?1:Math.min(2,ids.length), rows=Math.ceil(ids.length/cols)
 const cut=cols===1?w:Math.floor(w*ratio)
 return ids.map((id,i)=>{
 const row=Math.floor(i/cols), y=Math.floor(row*h/rows), x=i%cols?cut:0
 return {id,x,y,w:x?w-cut:cut,h:Math.floor((row+1)*h/rows)-y}
 })
}
export function startUI({config,home,panels,submit}){
 const {stdin:i,stdout:o}=process
 let layout={ratio:.5,focus:panels.keys().next().value},line='',boxes=[],note='Tab focus | Ctrl-S stack | Ctrl-Z zoom | arrows resize | /quit'
 const keys={'\t':'next','\x13':'stack','\x1a':'zoom','\x1b[D':'left','\x1b[C':'right',...config.keys}
 const at=(x,y)=>`\x1b[${y+1};${x+1}H`
 const clip=(s,w)=>String(s).replace(/[^ -~]/g,'?').slice(0,Math.max(0,w-1))
 function draw(){
 const w=o.columns,h=o.rows
 boxes=tiles([...panels.keys()],w,h-3,layout)
 let out='\x1b[2J'+at(0,0)+'\x1b[1;36m'+clip(' BUFFET   '+note,w)+'\x1b[0m'
 for(const b of boxes){
 const p=panels.get(b.id), n=Math.round((p.quota??(100*p.left/p.total))/10)||0
 const head=` ${b.id}  ${p.provider||''} ${p.account||''}`
 const rows=[head,...(p.total&&config.fields?.usage!==false?[` [${'#'.repeat(n)}${'.'.repeat(10-n)}] ${p.quota==null?'':p.quota+'% left '}${p.left}/${p.total} calls`]:[]),...(config.fields?.logs===false?[]:p.lines.slice(-Math.max(1,b.h-2)))]
 rows.slice(0,Math.max(0,b.h)).forEach((s,j)=>{out+=at(b.x,b.y+j+1)+(j?'':`\x1b[${b.id===layout.focus?config.theme?.active||46:44};30m`)+clip(s,b.w).padEnd(Math.max(0,b.w-1))+'\x1b[0m'})
 }
 const invite=panels.get('Queue').invite
 const show=line.startsWith('/share add ')?'/share add ********':line
 o.write(out+at(0,h-2)+clip(invite?'One-time code: '+invite:'',w)+at(0,h-1)+'> '+clip(show.slice(-Math.max(1,w-4)),w-2))
 }
 i.setRawMode(true);i.setEncoding('utf8');o.write('\x1b[?1049h\x1b[?1002h\x1b[?1006h')
 process.on('exit',()=>o.write('\x1b[?1006l\x1b[?1002l\x1b[?1049l'))
 function action(a){
 const ids=[...panels.keys()]
 if(a==='next')layout.focus=ids[(ids.indexOf(layout.focus)+1)%ids.length]
 if(['stack','zoom'].includes(a))layout[a]=!layout[a]
 if(['left','right'].includes(a))layout.ratio=Math.min(.85,Math.max(.15,layout.ratio+(a==='left'?-.05:.05)))
 }
 i.on('data',s=>{
 const mouse=/^\x1b\[<(\d+);(\d+);(\d+)([Mm])/.exec(s)
 if(mouse){
 const [,button,x,y,type]=mouse
 if(type==='m')return
 const box=boxes.find(b=>x>b.x&&x<=b.x+b.w&&y>b.y+1&&y<=b.y+b.h+1)
 if(box)layout.focus=box.id
 if(button==='32')layout.ratio=Math.min(.85,Math.max(.15,x/o.columns))
 if(button==='2')action('stack')
 if(button==='1')action('zoom')
 }else if(keys[s])action(keys[s])
 else if(s==='\x03'){submit('/stop');process.exit()}
 else if(s==='\r'||s==='\n'){
 const cmd=line.trim();line=''
 const [op,name]=cmd.split(/ +/)
 if(op==='/quit'){submit('/stop');process.exit()}
 try{
 if(op==='/save'||op==='/layout')layout=preset(home,name||'',op==='/save'?layout:null)
 else if(cmd)submit(cmd)
 }catch{note='Command failed'}
 }else if(['\x7f','\b'].includes(s))line=line.slice(0,-1)
 else if(!s.includes('\x1b'))line+=s.replace(/[\x00-\x1f]/g,'')
 draw()
 })
 draw();setInterval(draw,250)
}
