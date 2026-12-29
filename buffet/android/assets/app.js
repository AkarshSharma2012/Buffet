'use strict'
const $=id=>document.getElementById(id), waiting=new Map(), SIZE=8
let calls=0
const call=(op,value={})=>new Promise(done=>{waiting.set(++calls,done);Native.call(calls,op,JSON.stringify(value))})
function answer(id,text){const done=waiting.get(id);waiting.delete(id);if(done)done(JSON.parse(text))}
const buzz=kind=>Native.buzz(kind), rest=ms=>new Promise(done=>setTimeout(done,ms))
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
const icon=name=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href',`#i-${name}`);s.append(u);return s}
// Every button answers the finger, before anything else happens.
document.addEventListener('pointerdown',e=>{if(e.target.closest('button:not(:disabled)'))buzz('tap')},{passive:true})

let paired=false
function show(about){
 paired=about.paired
 $('pair').hidden=paired;$('app').hidden=!paired
 $('address').value=$('address2').value=about.address;$('computer').textContent=about.computer
 clearTimeout(timer)
 if(paired){grow();poll()}else{$('pair').className='';box.classList.remove('wrong');setCode('');look();opened()}
}

/* Pairing. The real input is invisible on top of the boxes, so typing, pasting and any keyboard work as usual. */
const code=$('code'), box=$('codeBox'), cells=[]
for(let n=0;n<SIZE;n++){if(n===SIZE/2)$('cells').append(el('i'));const c=el('div','cell');c.style.setProperty('--n',n);cells.push(c);$('cells').append(c)}
const tidy=text=>text.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,SIZE)
let typed='', pairing=false, found=[], pick0=null, looking=0
function paint(){
 const now=tidy(code.value)
 if(now!==typed){buzz('key');box.classList.remove('wrong')}
 cells.forEach((c,n)=>{
  const ch=now[n]||'', was=typed[n]||''
  c.classList.toggle('next',n===now.length)
  if(ch===was)return
  c.replaceChildren(...ch?[el('span','',ch)]:[])
  c.classList.toggle('on',!!ch);c.classList.toggle('gone',!ch)
 })
 const grew=now.length>typed.length
 typed=now
 $('lights').style.opacity=now.length/SIZE
 $('go').disabled=now.length<SIZE
 return grew
}
function setCode(text){code.value=text;paint()}
code.addEventListener('input',e=>{
 const grew=paint()
 // Leave the keyboard's own text alone while it is still composing a word.
 if(!e.isComposing&&code.value!==typed)code.value=typed
 if(!found.length)say0()
 if(grew&&typed.length===SIZE)connect()
})
code.addEventListener('compositionend',()=>{if(code.value!==typed)code.value=typed})
code.addEventListener('focus',()=>{box.classList.add('focus');code.setSelectionRange(code.value.length,code.value.length)})
code.addEventListener('blur',()=>box.classList.remove('focus'))
// The line under the boxes: what the app is doing, or what went wrong.
function line(...nodes){$('where').replaceChildren(...nodes)}
function say0(){
 if(pairing||box.classList.contains('wrong'))return
 if(found.length)line(...found.map(f=>{const b=el('button');b.type='button';b.setAttribute('aria-pressed',f===pick0);if(f===pick0)b.append(el('i','lamp'));b.append(f.name||f.address);b.onclick=()=>{pick0=f;say0();if(typed.length===SIZE)connect()};return b}))
 else if($('manual').hidden&&!typed)line()
 else if($('manual').hidden){const b=el('button','link','Type address');b.type='button';b.onclick=byHand;line(el('i','orbit'),el('span','','Finding your computer'),b)}
 else line()
}
function byHand(){box.classList.remove('wrong');found=[];pick0=null;looking++;$('manual').hidden=false;say0();$('address').focus()}
async function look(){
 const mine=++looking
 found=[];pick0=null;$('manual').hidden=true;say0()
 while(mine===looking&&!paired){
  if(!document.hidden&&!pairing){
   const r=await call('find')
   if(mine!==looking||paired)return
   const list=r.found||[]
   if(!pairing&&list.map(f=>f.address).join()!==found.map(f=>f.address).join()){
    const kept=pick0&&list.find(f=>f.address===pick0.address)
    if(list.length&&!found.length)buzz('good')
    found=list;pick0=kept||list[0]||null;say0()
    if(pick0&&typed.length===SIZE&&!box.classList.contains('wrong'))connect()
   }
  }
  await rest(found.length?4000:900)
 }
}
const WRONG={offline:'Can’t reach that computer',refused:'Wrong or expired code',strange:'That isn’t Buffet'}
async function connect(list){
 const address=list?list[0]:$('manual').hidden?pick0&&pick0.address:$('address').value.trim()
 if(pairing||typed.length<SIZE)return
 if(!address){if(!$('manual').hidden)$('address').focus();return}
 pairing=true;$('go').disabled=true;box.classList.remove('wrong');box.classList.add('busy');line(el('i','orbit'),el('span','','Connecting'))
 const [r]=await Promise.all([tryAll(list||[address]),rest(700)])
 box.classList.remove('busy')
 if(r.error){
  buzz('bad');void box.offsetWidth;box.classList.add('wrong');pairing=false
  const again=el('button','','Try again');again.type='button';again.onclick=()=>connect(list)
  line(el('span','no',WRONG[r.error]),...r.error==='offline'&&$('manual').hidden?[again]:[])
  if(list)look();$('go').disabled=false
  // The whole code is wrong, so the next key starts a new one.
  if(r.error==='refused')code.addEventListener('beforeinput',()=>{if(box.classList.contains('wrong'))setCode('')},{once:true})
  return
 }
 looking++;buzz('good');box.classList.add('right');line(el('span','yes','Connected'))
 await rest(850)
 code.blur();$('pair').classList.add('leave')
 await rest(600)
 pairing=false;box.classList.remove('right');show(r)
}
// A computer on two networks has two addresses, and the phone may reach only one.
async function tryAll(list){let r;for(const address of list){r=await call('pair',{address,code:typed});if(r.error!=='offline')break}return r}
// {code, addresses} from what /phone draws, or from the link its page opens.
function read(text){
 const m=/^(?:https:\/\/akarshsharma2012\.github\.io\/Buffet\/#|buffet:\/\/pair\/)([A-Z0-9]{8})((?:\/\d[\d.:]{6,20}){1,3})$/.exec(text)
 return m&&{code:m[1],list:m[2].slice(1).split('/')}
}
async function fill(text){for(let n=1;n<=text.length;n++){setCode(text.slice(0,n));await rest(55)}}
// A link can come from anywhere, so it only fills the code in. The person connects.
async function opened(){
 const got=read((await call('opened')).text)
 if(!got||paired||pairing)return
 found=[{name:`Connect to ${got.list[0]}`,address:got.list[0]}];pick0=null;looking++;$('manual').hidden=true
 await fill(got.code)
 const b=el('button','main','Connect');b.type='button';b.onclick=()=>connect(got.list);line(b)
}
let stream=null
async function scan(){
 if(pairing||stream)return
 $('scanner').hidden=false;$('scanner').className='';$('noscan').focus()
 const v=$('video'), mine=stream={}
 try{
  if(!window.jsQR)await new Promise((done,fail)=>{const s=el('script');s.src='jsqr.js';s.onload=done;s.onerror=fail;document.head.append(s)})
  const live=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280},height:{ideal:1280}}})
  if(stream!==mine){live.getTracks().forEach(t=>t.stop());return}
  mine.live=live;v.srcObject=live;await v.play();v.classList.add('live')
 }catch(e){if(stream===mine){unscan();buzz('bad');line(el('span','no',e.name==='NotAllowedError'?'Allow the camera in Settings, or type the code':'No camera. Type the code'))}return}
 const c=el('canvas'), g=c.getContext('2d',{willReadFrequently:true});let strange=0
 while(stream===mine){
  const side=Math.min(v.videoWidth,v.videoHeight)
  if(side){
   const n=c.width=c.height=Math.min(640,side)
   g.drawImage(v,(v.videoWidth-side)/2,(v.videoHeight-side)/2,side,side,0,0,n,n)
   const seen=jsQR(g.getImageData(0,0,n,n).data,n,n), got=seen&&read(seen.data)
   if(got){
    buzz('good');v.pause();$('scanner').className='got'
    await rest(380);unscan();looking++;$('manual').hidden=true
    await fill(got.code);connect(got.list);return
   }
   if(seen&&seen.data&&!strange++){buzz('bad');toast('That code isn’t from /phone',true)}
  }
  await rest(90)
 }
}
function unscan(){
 if(stream&&stream.live)stream.live.getTracks().forEach(t=>t.stop())
 stream=null;$('video').srcObject=null;$('video').classList.remove('live');$('scanner').hidden=true
}
$('scan').onclick=scan;$('noscan').onclick=unscan
$('pairForm').onsubmit=e=>{e.preventDefault();connect()}

/* Connected */
let agent='Chief', view='chat', seen=null, polling=false, timer, told=null, said=null, stick=true, pending=null, offline=false
const tint=a=>a.chief?'var(--city)':({claude:'var(--claude)',openai:'var(--openai)'})[a.provider]||'var(--good)'
// Asks again two seconds after each answer, and only while the app is on screen.
async function poll(){
 clearTimeout(timer)
 if(polling||!paired||document.hidden)return
 polling=true
 const asked=agent, s=await call('state',{agent:asked,have:seen&&seen.chat&&seen.chat.id===asked?seen.mark:null})
 polling=false
 if(!paired)return
 if(s.error)trouble(s.error)
 else{
  if(offline){offline=false;toast('Connected');buzz('good')}
  if(!s.same){seen=s;if(asked===agent&&s.chat)agent=s.chat.id;draw()}
  status()
 }
 timer=setTimeout(poll,s.error?3000:asked===agent?2000:0)
}
function trouble(kind){
 if(!offline)buzz('bad')
 offline=true
 const e=$('status');e.className='off';e.textContent=kind==='refused'?'Phone not allowed':'Reconnecting'
}
function status(){
 const n=seen.agents.filter(a=>a.busy).length, p=seen.progress, e=$('status')
 e.className='';e.textContent=seen.paused?'Paused':n?`${n} working${p&&p.left?`, ${p.left} left`:''}`:'Idle'
 const run=p&&p.done<p.total;$('limb').firstElementChild.style.cssText=`width:${run?Math.max(2,p.pct):0}%`
}
let toastTimer
function toast(text,bad){
 const t=$('toast');clearTimeout(toastTimer)
 if(!text)return t.classList.remove('show')
 t.textContent=text;t.className=bad?'show bad':'show'
 toastTimer=setTimeout(()=>t.classList.remove('show'),Math.min(7000,2200+text.length*45))
}
const railKey=()=>JSON.stringify(seen.agents.map(a=>[a.id,a.busy,a.job,a.model,a.provider]))
let rail='', board=''
function draw(){
 $('project').textContent=seen.project
 if(railKey()!==rail){
  rail=railKey()
  const row=$('agents'), at=row.scrollLeft
  row.replaceChildren(...seen.agents.map(a=>{
   const b=el('button');b.dataset.id=a.id;b.style.setProperty('--tint',tint(a))
   if(a.busy)b.append(el('i','orbit'))
   b.append(el('b','',a.id),el('span','',a.job||a.model));if(a.busy)b.setAttribute('aria-label',`${a.id}, ${a.job||a.model}, working`)
   b.onclick=()=>{pick('chat');if(agent===a.id)return;agent=a.id;pending=null;stick=true;chatOf='';$('chat').replaceChildren(doing(''));draw2();b.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'});poll()}
   return b
  }));row.scrollLeft=at
 }
 if(seen.chat&&seen.chat.id===agent)drawChat(seen.chat)
 const key=JSON.stringify([seen.tasks,seen.paused,seen.progress])
 if(key!==board){board=key;drawTasks()}
 draw2()
 // Only news. What Buffet said before the app opened is old.
 if(seen.hint!==told){if(told!==null&&seen.hint!==said)toast(seen.hint);told=seen.hint;said=null}
}
// The parts that depend on who you are talking to.
function draw2(){
 for(const b of $('agents').children)b.setAttribute('aria-pressed',b.dataset.id===agent)
 $('text').placeholder=`Message ${agent}`;$('text').setAttribute('aria-label',`Message ${agent}`)
 ship()
}
// Text only, never HTML: agents write this.
function inline(to,text){
 for(const part of text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/))
  if(/^`.+`$/.test(part))to.append(el('code','',part.slice(1,-1)))
  else if(/^\*\*.+\*\*$/.test(part))to.append(el('strong','',part.slice(2,-2)))
  else if(part)to.append(part)
}
function prose(text){
 const out=el('div')
 text.split(/```[^\n`]*\n?/).forEach((part,k)=>{
  if(k%2){const p=el('pre');p.append(el('code','',part.replace(/\n$/,'')));out.append(p)}
  else if(part.trim())inline(out,part.replace(/^\n+|\n+$/g,'').replace(/^#{1,4} (.+)$/gm,'**$1**'))
 })
 return out
}
function bubble(l){
 const kind=l[0], text=l.slice(1).trim()
 return kind==='❯'?el('div','you',text):kind==='⚙'?el('div','tool',text):kind==='✗'?el('div','no',text):kind==='■'?el('div','warn',text):kind==='→'||kind==='←'?el('div','dim',l):prose(l)
}
const doing=text=>{const d=el('div','doing');d.append(el('i','orbit'));if(text)d.append(text[0].toUpperCase()+text.slice(1));return d}
$('chat').onscroll=()=>{const c=$('chat');stick=c.scrollHeight-c.scrollTop-c.clientHeight<60}
let chatOf='', keys=[]
// Keeps the rows that are still there, so only new ones move in.
function drawChat(chat){
 const c=$('chat'), fresh=chatOf!==chat.id, lines=chat.lines.filter(l=>l.trim()), at=c.scrollTop
 if(pending&&(lines.length>pending.count||chat.next.length))pending=null
 const want=lines.map(l=>['line',l])
 for(const m of chat.next)want.push(['next',m])
 if(pending)want.push(['sending',`❯ ${pending.text}`])
 if(chat.doing)want.push(['doing',chat.doing])
 if(!want.length)want.push(['empty',''])
 const names=want.map(w=>w.join())
 if(fresh){c.replaceChildren();keys=[]}
 // Older lines fall off the top when the chat is long.
 const cut=keys.indexOf(names[0]);if(cut>0){for(let k=0;k<cut;k++)c.firstChild.remove();keys.splice(0,cut)}
 let same=0;while(same<keys.length&&keys[same]===names[same])same++
 const old=keys.slice(same);while(c.children.length>same)c.lastChild.remove()
 want.slice(same).forEach(([kind,text],k)=>{
  const e=kind==='doing'?doing(text):kind==='empty'?empty():bubble(kind==='next'&&!text.startsWith('❯')?`❯ ${text}`:text)
  if(kind==='next'||kind==='sending')e.classList.add(kind)
  // A line that grew, or a sent message that arrived, is not new.
  const grew=old[k]&&old[k].split(',')[0]===kind&&kind!=='next'||kind==='line'&&text[0]==='❯'&&old.some(o=>o.endsWith(text))
  if(!fresh&&!grew)e.classList.add('in')
  c.append(e)
 })
 keys=names;chatOf=chat.id
 if(stick)c.scrollTo({top:c.scrollHeight,behavior:fresh||matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});else c.scrollTop=at
}
function empty(text='No messages yet'){const d=el('div','empty'), i=el('img');i.src='earth-on.webp';i.alt='';d.append(i,text);return d}
const LOOK={done:'check',failed:'cross',paused:'pause'}, was=new Map()
function drawTasks(){
 const order=['running','failed','waiting','paused','done'], open=seen.tasks.filter(t=>t.status!=='done').length
 $('count').hidden=!open;$('count').textContent=open
 const act=(name,label,cmd)=>{const b=el('button','icon');b.setAttribute('aria-label',label);b.append(icon(name));b.onclick=()=>say(cmd,b);return b}
 const list=[...seen.tasks].sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||a.priority-b.priority)
 const rows=list.map(t=>{
  const d=el('section',`task ${t.status}`), m=el('i',`mark ${t.status}`), text=el('div')
  if(was.has(t.id)&&was.get(t.id)!==t.status)d.classList.add('changed')
  was.set(t.id,t.status)
  m.setAttribute('role','img');m.setAttribute('aria-label',t.status)
  if(LOOK[t.status])m.append(icon(LOOK[t.status]))
  if(t.status==='running'){m.style.setProperty('--pct',t.pct||0);m.append(el('i','orbit'))}
  text.append(el('p','',t.title),el('small',t.status==='failed'?'no':'',t.status==='failed'&&t.note?t.note:[t.id,t.agent,t.status==='running'?`${t.pct||0}%`:''].filter(Boolean).join(' · ')))
  d.append(m,text)
  if(t.status==='running'||t.status==='waiting')d.append(act('pause',`Pause ${t.id}`,`/pause ${t.id}`))
  if(t.status==='paused')d.append(act('play',`Continue ${t.id}`,`/go ${t.id}`))
  if(t.status==='failed')d.append(act('retry',`Retry ${t.id}`,`/retry ${t.id}`))
  return d
 })
 if(rows.length){
  const p=seen.progress, sum=el('div','sum'), n=el('span');n.append(el('b','',`${p?p.done:0}/${p?p.total:rows.length}`),' done')
  const all=el('button','pill',seen.paused?'Resume all':'Pause all');all.onclick=()=>say(seen.paused?'/go':'/pause',all);sum.append(n,all);rows.unshift(sum)
 }
 const at=$('tasks').scrollTop;$('tasks').replaceChildren(...rows.length?rows:[empty('No tasks yet')]);$('tasks').scrollTop=at
}
async function say(text,button){
 if(button)button.classList.add('working')
 const r=await call('say',{agent,text})
 if(button)button.classList.remove('working')
 if(r.error){trouble(r.error);toast('May not have been sent. Check first',true);return false}
 buzz(r.failed?'bad':'good');said=r.hint
 if(r.failed||text.startsWith('/'))toast(r.hint,r.failed)
 poll()
 return !r.failed
}
const IDEAS=['/stop','/pause','/go','/eta','/new','/task ','/swarm ','/add ','/model ','/all ']
let sending=false
// One button: send when there is text, stop when the agent works and there is none.
function ship(){
 const a=seen&&seen.agents.find(a=>a.id===agent), text=!!$('text').value.trim(), stop=!text&&!!(a&&a.busy), b=$('ship'), name=stop?'#i-stop':'#i-send'
 b.classList.toggle('ready',text);b.classList.toggle('stop',stop);b.disabled=sending;b.setAttribute('aria-label',stop?`Stop ${agent}`:'Send')
 if(!sending&&(!b.firstElementChild.matches('svg')||$('shipIcon')?.getAttribute('href')!==name)){const s=icon(name.slice(3));s.classList.add('swap');s.firstChild.id='shipIcon';b.replaceChildren(s)}
 if(sending&&!b.firstElementChild.matches('.orbit'))b.replaceChildren(el('i','orbit'))
}
function grow(){
 const t=$('text');t.style.height='44px';t.style.height=`${Math.min(140,t.scrollHeight)}px`
 const list=/^\/\S*$/.test(t.value)?IDEAS.filter(c=>c.startsWith(t.value.toLowerCase())):[], key=list.join()
 if($('ideas').dataset.key!==key){
  $('ideas').dataset.key=key;$('ideas').hidden=!list.length
  $('ideas').replaceChildren(...list.map((c,n)=>{const b=el('button','',c.trim());b.type='button';b.style.setProperty('--n',n);b.onclick=()=>{t.value=c;grow();t.focus()};return b}))
 }
 ship()
}
$('text').oninput=grow
$('send').onsubmit=async e=>{
 e.preventDefault()
 const t=$('text'), text=t.value.trim()
 if(sending)return
 if(!text){if($('ship').classList.contains('stop')){sending=true;ship();await say('/stop');sending=false;ship()}return}
 const chat=!text.startsWith('/')
 t.value='';grow();sending=true;ship();stick=true
 if(chat){pick('chat');if(seen&&seen.chat&&seen.chat.id===agent){pending={text,count:seen.chat.lines.filter(l=>l.trim()).length};drawChat(seen.chat)}}
 const ok=await say(text)
 sending=false
 if(!ok){pending=null;if(!t.value)t.value=text;if(seen&&seen.chat&&seen.chat.id===agent)drawChat(seen.chat)}
 grow()
}
function pick(name){
 view=name;$('tabs').classList.toggle('two',name==='tasks')
 for(const [tab,main] of [['tabChat','chat'],['tabTasks','tasks']]){const on=main===name;if(on&&$(main).hidden){$(main).hidden=false;$(main).classList.remove('in');void $(main).offsetWidth;$(main).classList.add('in')}else $(main).hidden=!on;$(tab).setAttribute('aria-selected',on)}
 if(name==='chat'&&stick)$('chat').scrollTop=$('chat').scrollHeight
}
$('tabChat').onclick=()=>pick('chat');$('tabTasks').onclick=()=>pick('tasks')

let sure=false
const shut=()=>{$('link').close();sure=false;$('forget').textContent='Unpair';$('forget').classList.remove('sure')}
$('more').onclick=()=>{$('link').showModal();$('computer').tabIndex=-1;$('computer').focus()}
$('link').onclick=e=>{if(e.target===$('link'))shut()}
$('link').oncancel=e=>{e.preventDefault();shut()}
$('linkForm').onsubmit=async e=>{e.preventDefault();const r=await call('address',{address:$('address2').value});shut();toast('Saved');buzz('good');show(r)}
$('forget').onclick=async()=>{
 if(!sure){sure=true;$('forget').textContent='Tap again to unpair';$('forget').classList.add('sure');return}
 const r=await call('forget');shut();seen=null;told=null;agent='Chief';chatOf='';rail=board='';was.clear();pending=null;offline=false;$('text').value='';pick('chat');show(r)
 toast(r.told?'Unpaired':`Also type /phone remove ${$('computer').dataset.me||'NAME'} in Buffet`,!r.told)
}
function back(){if(stream){unscan();return true}if($('link').open){shut();return true}if(paired&&view==='tasks'){pick('chat');return true}return false}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream&&stream.live)unscan();poll()})
addEventListener('resize',()=>{if(stick)$('chat').scrollTop=$('chat').scrollHeight})
call('about').then(show)
