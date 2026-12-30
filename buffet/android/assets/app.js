'use strict'
const $=id=>document.getElementById(id), waiting=new Map(), SIZE=8
let calls=0
const call=(op,value={})=>new Promise(done=>{waiting.set(++calls,done);Native.call(calls,op,JSON.stringify(value))})
function answer(id,text){const done=waiting.get(id);waiting.delete(id);if(done)done(JSON.parse(text))}
const buzz=kind=>Native.buzz(kind), rest=ms=>new Promise(done=>setTimeout(done,ms))
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
const icon=name=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href',`#i-${name}`);s.append(u);return s}
// Every button answers the finger, before anything else happens. In the lists of the app a touch can also be the start
// of scrolling, so there it waits for the tap.
const feel=e=>{const b=e.target.closest('button:not(:disabled)');if(b&&!!b.closest('#pair,#scanner')===(e.type==='pointerdown'))buzz('tap')}
document.addEventListener('pointerdown',feel,{passive:true});document.addEventListener('click',feel,true)

let paired=false
function show(about){
 paired=about.paired
 $('pair').hidden=paired;$('app').hidden=!paired
 $('address').value=about.address
 if(paired)BuffetUI.open(about,{call,buzz,show});else{BuffetUI.close();$('pair').className='';box.classList.remove('wrong');setCode('');look()}
 opened()
}

/* Pairing. The real input is invisible on top of the boxes, so typing, pasting and any keyboard work as usual. */
const code=$('code'), box=$('codeBox'), cells=[]
for(let n=0;n<SIZE;n++){if(n===SIZE/2)$('cells').append(el('i'));const c=el('div','cell');c.style.setProperty('--n',n);cells.push(c);$('cells').append(c)}
const tidy=text=>text.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,SIZE)
let typed='', pairing=false, found=[], pick0=null, looking=0
function paint(){
 const now=tidy(code.value), old=now!==typed&&box.classList.contains('wrong')
 if(now!==typed)buzz('key')
 if(old)box.classList.remove('wrong')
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
 // What went wrong was about the code before.
 if(old)say0()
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
const orb=state=>{const e=el('i');BuffetUI.orb(e,state);return e}
const note=(cls,mark,text)=>{const s=el('span',cls);s.append(icon(mark),text);return s}
// The keyboard may cover it.
function line(...nodes){$('where').replaceChildren(...nodes);if(nodes.length)$('where').scrollIntoView({block:'nearest'})}
function say0(){
 if(pairing||box.classList.contains('wrong'))return
 if(found.length)line(...found.map(f=>{const b=el('button');b.type='button';b.setAttribute('aria-pressed',f===pick0);if(f===pick0)b.append(el('i','lamp'));b.append(f.name||f.address);b.onclick=()=>{pick0=f;say0();if(typed.length===SIZE)connect()};return b}))
 else if($('manual').hidden&&!typed)line()
 else if($('manual').hidden){const b=el('button','link','Type address');b.type='button';b.onclick=byHand;line(orb('searching'),el('span','','Finding your computer'),b)}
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
 const who=pick0&&pick0.name
 pairing=true;$('go').disabled=true;box.classList.remove('wrong');box.classList.add('busy');line(orb('connecting'),el('span','','Connecting'))
 const [r]=await Promise.all([tryAll(list||[address]),rest(700)])
 box.classList.remove('busy')
 if(r.error){
  buzz('bad');void box.offsetWidth;box.classList.add('wrong');pairing=false
  const again=el('button','','Try again');again.type='button';again.onclick=()=>connect(list||(pick0&&pick0.name===who?undefined:[address]))
  line(note('no','cross',WRONG[r.error]),...r.error==='offline'&&$('manual').hidden?[again]:[])
  if(list)look();$('go').disabled=false
  // The whole code is wrong, so the next key starts a new one.
  if(r.error==='refused')code.addEventListener('beforeinput',()=>{if(box.classList.contains('wrong'))setCode('')},{once:true})
  return
 }
 looking++;buzz('good');box.classList.add('right');line(note('yes','check','Connected'))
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
 const {text,go}=await call('opened'), got=read(text)
 if(go&&paired)BuffetUI.go(go)
 if(!got||pairing)return
 if(paired)return BuffetUI.toast('Already paired. Unpair in Settings first',true)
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
 }catch(e){if(stream===mine){unscan();buzz('bad');line(note('no','cross',e.name==='NotAllowedError'?'Allow the camera in Settings, or type the code':'No camera. Type the code'))}return}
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
   if(seen&&seen.data&&!strange++){buzz('bad');BuffetUI.toast('That code isn’t from /phone',true)}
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


function back(){if(stream){unscan();return true}return paired&&BuffetUI.back()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream&&stream.live)unscan();if(paired)BuffetUI.wake()})
// Android says when the app is in front again, also after one of its own questions.
function woke(){if(paired)BuffetUI.wake()}
call('about').then(show)
