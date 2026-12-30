// Lets a paired phone see and steer this Buffet over the local network, and with /phone anywhere from any other
// network too (away.js). Off until the user types /phone.
// Every message is sealed with a key only that phone has, so plain HTTP is enough and a stranger on the
// same Wi-Fi can neither read nor send anything.
import {createCipheriv,createDecipheriv,createHash,createHmac,createPublicKey,diffieHellman,generateKeyPairSync,pbkdf2,randomBytes,randomInt} from 'node:crypto'
import {createSocket} from 'node:dgram'
import {createServer} from 'node:http'
import {promisify} from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {busy,usageName} from './team.js'
import {runsOn} from './models.js'
import {overall,span} from './forecast.js'
import {taskNow} from './live.js'
import {record} from './log.js'
import {color} from './render.js'
import {qrLines} from './qr.js'
import {oneLine,phoneView} from './phone-views.js'
import {suggest} from './commands.js'
import {newAway} from './away.js'
import {newAlerts} from './alerts.js'
import {isRelay,newCloud,setUp} from './cloud.js'
import {set,show,step} from './settings.js'
export const PORT=8770
const PAGE='https://akarshsharma2012.github.io/Buffet/', INK='38;5;16;48;5;231'
const MOST=200000, LINES=150, POSTS=100, LONG=6000, VALID=600000, TRIES=50, LATE=60000
// No I, L, O or U, because they look like others. The slow key below makes 8 of them
// too many to try while a code is valid, and after that knowing one is worth nothing.
const LETTERS='ABCDEFGHJKMNPQRSTVWXYZ0123456789'
// These draw something on the computer's screen, hand out secrets or decide which phones may connect.
const HERE=/^\/(phone|share|key|addkey|quit|exit|tasks|map|usage|graphs|log|prs|chat|format|split|stack|pop|save|layout|switch|help)(\s|$)|^\/(set|settings)$|^\/settings (?!reset$)/i
export function seal(key,aad,value){
 const iv=randomBytes(12), c=createCipheriv('aes-256-gcm',key,iv).setAAD(Buffer.from(aad))
 return Buffer.concat([iv,c.update(JSON.stringify(value)),c.final(),c.getAuthTag()]).toString('base64')
}
export function unseal(key,aad,box){
 const data=Buffer.from(box,'base64'), d=createDecipheriv('aes-256-gcm',key,data.subarray(0,12),{authTagLength:16}).setAAD(Buffer.from(aad))
 d.setAuthTag(data.subarray(-16))
 return JSON.parse(Buffer.concat([d.update(data.subarray(12,-16)),d.final()]))
}
const slow=promisify(pbkdf2)
export const codeKey=code=>slow(code.toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/O/g,'0').replace(/[IL]/g,'1'),'buffet-phone-2',300000,32,'sha256')
// Both sides add a fresh key pair, so someone who recorded the pairing and later finds the code still cannot read it.
export function meet(key,theirs){
 const other=createPublicKey({key:Buffer.from(theirs,'base64'),format:'der',type:'spki'})
 if(other.asymmetricKeyDetails?.namedCurve!=='prime256v1')throw Error('wrong key')
 const {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'})
 return {pub:publicKey.export({format:'der',type:'spki'}).toString('base64'),shared:createHmac('sha256',key).update(diffieHellman({privateKey,publicKey:other})).digest()}
}
const newCode=()=>Array.from({length:8},()=>LETTERS[randomInt(LETTERS.length)]).join('').replace(/.{4}(?=.)/g,'$& ')
// The addresses a phone can reach, the home network first. Networks inside the computer are left out.
export function addresses(all=os.networkInterfaces()){
 const rank=a=>a.startsWith('192.168.')?0:a.startsWith('10.')?1:a.startsWith('100.')?3:2
 return Object.entries(all).filter(([name])=>!/vethernet|wsl|docker|virtualbox|vmware|vmnet|^br-/i.test(name))
  .flatMap(([,list])=>list).filter(a=>a.family==='IPv4'&&!a.internal&&!a.address.startsWith('169.254.')).map(a=>a.address).sort((a,b)=>rank(a)-rank(b))
}
export function newPhones(app,{home,submit,port=PORT,host='0.0.0.0',now=Date.now,window=()=>({cols:process.stdout.columns,rows:process.stdout.rows}),away:quickly,cloud,setup=setUp,alerts:ringing}){
 const {panels,board,forecast,engine}=app, queue=panels.get('Queue'), file=path.join(home,'phones.json')
 // Another Buffet window may add or remove a phone, so the file is read each time.
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\ufeff/,''))
 const load=()=>{try{const s=read();return {on:s.on===true,anywhere:s.anywhere===true,relay:isRelay(s.relay)?s.relay:undefined,phones:(Array.isArray(s.phones)?s.phones:[]).filter(p=>typeof p?.id==='string'&&typeof p.name==='string'&&/^[\w+/]{43}=$/.test(p.key))}}catch{return {on:false,anywhere:false,phones:[]}}}
 // A file with a typo in it is kept beside the new one, because it holds the keys of all phones.
 const store=s=>{try{read()}catch(e){if(e instanceof SyntaxError)fs.renameSync(file,path.join(home,`phones.broken-${Date.now()}.json`))}fs.writeFileSync(file+'.new',JSON.stringify(s),{mode:0o600});fs.renameSync(file+'.new',file)}
 // `session` and a number that only goes up make a recorded message worthless when it is sent again.
 const session=randomBytes(16).toString('base64'), last=new Map()
 let server, pairing, finder, door, shown, told=''
 const draw=()=>{queue.help=shown=screen()}
 const changed=()=>{
  if(queue.help===shown)draw()
  // Retries go on by themselves, so the same trouble is only said once.
  const text=away.url()?'Paired phones can connect from anywhere':away.note()
  if(!/^(Connecting|Waiting)/.test(text)&&text!==told)app.hint(told=text)
 }
 // The relay in the user's own Cloudflare account when there is one, or else a tunnel that needs no account.
 const quick=newAway({home,phones:()=>load().phones,changed,...quickly}), own=newCloud({relay:()=>load().relay,changed,...cloud})
 let away=quick, settingUp='', stay=false
 // Another Buffet window may have the phones, and this one can still ring them.
 const alerts=newAlerts({phones:()=>{const s=load();return s.on?s.phones:[]},...ringing})
 const cut=text=>text.length>LONG?`${text.slice(0,LONG)}\n(cut short)`:text
 // A new or resumed conversation has a new list of lines. With its name and the number of the first line that is sent, the app
 // knows what goes behind what it already has.
 const talks=new WeakMap(), talk=lines=>{if(!talks.has(lines))talks.set(lines,randomBytes(4).toString('hex'));return talks.get(lines)}
 function state({agent,have,view,range,only},phone){
  const agents=[...panels.values()].filter(p=>p.provider&&!p.closed), on=agents.find(p=>p.id===agent)??agents[0], all=overall(board,forecast,engine.lanes())
  // The team chat is no agent. Agents still write there while its panel is closed.
  const room=panels.get('Chat'), newest=room?.posts.at(-1)
  // Like the list under it and the board on the computer, this counts every task there is, also those of earlier jobs.
  const over=board.tasks.filter(t=>t.status==='done').length, partly=board.tasks.reduce((n,t)=>n+(t.status==='running'?(taskNow(app,t.id)?.pct??0)/100:0),0)
  const out={
   // What the app checks before it offers views, suggestions and settings.
   views:true,view:view?phoneView(app,String(view),{range,only},now()):undefined,
   // null until the phone has said which alerts it wants.
   alerts:phone.alerts??null,
   // Left out while the tunnel has no address yet, so the phone keeps the one it has and can look for the new one.
   away:away.address?.()??(away.url()||(load().anywhere?undefined:'')),
   project:path.basename(process.cwd()),hint:queue.status??'',paused:!!board.paused,
   progress:all.total?{done:over,total:board.tasks.length,pct:Math.floor((over+partly)/board.tasks.length*100),left:all.ms>0&&!board.paused?span(all.ms):''}:null,
   agents:agents.map(p=>({id:p.id,chief:!!p.chief,parent:p.parent??null,provider:p.provider,plan:usageName(p.provider),model:runsOn(p),job:p.job??'',busy:busy(p)||!!p.syncing,task:p.task??'',quota:p.quota??null,effort:p.effort??'auto'})),
   // What is still open always comes along, and of what is done the newest.
   tasks:board.tasks.filter((t,k,all)=>t.status!=='done'||k>=all.length-60).map(t=>({id:t.id,title:t.title,status:t.status,agent:t.agent??'',priority:t.priority,note:t.note??'',pct:t.status==='running'?Math.round(taskNow(app,t.id)?.pct??0):null})),
   // Posts are never taken away, so the app can tell from the count how many are new.
   room:newest?{id:'Chat',talking:!!room.talking,speaker:room.speaker??'',last:oneLine(`${newest.from}: ${newest.text}`),count:room.posts.length}:null,
   // The app sends null while no chat is open, which keeps the answer small.
   chat:agent===null?null:agent==='Chat'&&room?{id:'Chat',posts:room.posts.slice(-POSTS).map(({from,text,t})=>({from,text:cut(String(text)),t:new Date(t).toTimeString().slice(0,5)})),next:[],
    doing:room.talking?room.speaker?`${room.speaker} is writing`:'talking':''}:on?{id:on.id,talk:talk(on.lines),from:Math.max(0,on.lines.length-LINES),lines:on.lines.slice(-LINES).map(l=>cut(String(l))),next:(on.queued??[]).concat(on.chief?app.chief.queue.map(m=>m.show):[]).filter(m=>typeof m==='string'&&m).map(cut),
    doing:on.syncing||(on.thinking&&on.proc?'thinking':busy(on)?'working':'')}:null}
  const mark=createHash('sha256').update(JSON.stringify(out)).digest('base64')
  return mark===have?{same:true}:{...out,mark}
 }
 async function say({agent,text},phone){
  text=typeof text==='string'?text.replace(/\0/g,'').trim():''
  if(!text||text.length>20000)return {hint:'That message is empty or too long',failed:true}
  text=text.replace(/^\/\S+/,c=>c.toLowerCase())
  if(HERE.test(text))return {hint:`${text.split(' ')[0]} only works on the computer`,failed:true}
  const p=panels.get(agent)
  let focus=agent
  // /open is the way back when this agent or all of them are closed, so it needs nobody who is open.
  if(!/^\/open(\s|$)/.test(text)){
   if(p?.room){
    const first=[...panels.values()].find(p=>p.provider&&!p.closed)
    if(!first)return {hint:'Every agent is closed',failed:true}
    // Without a name it would stop the Chief when the discussion has just ended.
    if(text==='/stop')text='/stop Chat'
    if(text.startsWith('/'))focus=first.id
   }else if(!p?.provider||p.closed)return {hint:`${agent} is not open any more`,failed:true}
  }
  record('You','info',`from ${phone.name}`)
  queue.failed=false
  // Commands that take long go on by themselves, and their result shows up as the next hint.
  await Promise.race([submit(text,{focus}),new Promise(done=>setTimeout(done,1500).unref())])
  return {hint:queue.status??'',failed:!!queue.failed}
 }
 // The same choices the prompt offers, without what only works on the computer.
 function hints({agent,text}){
  const local=/^\/(tasks|map|usage|graphs|log|prs|settings|set)$/
  return {list:suggest(String(text??'').slice(0,200),panels,panels.get(agent)?.provider?agent:'Chief').filter(c=>local.test(c.name)||!HERE.test(c.name)).slice(0,60).map(({name,args,run,desc})=>({name,args,run:!!run,desc}))}
 }
 function change({key,by,value},phone){
  let wrong
  try{wrong=value==null?step(key,by<0?-1:1):set(key,value)}catch{return {hint:'There is no such setting',failed:true}}
  if(wrong)return {hint:wrong,failed:true}
  app.changed?.();record('You','info',`from ${phone.name}: set ${key} to ${show(key)}`)
  return {hint:''}
 }
 function pair({pub,box}){
  const mine=pairing
  if(!mine||now()>mine.until)throw Error('no pairing')
  if(++mine.tries>TRIES){pairing=null;throw Error('too many tries')}
  const {name}=unseal(mine.key,`pair|${pub}`,box), met=meet(mine.key,pub)
  // One code lets in one phone.
  pairing=null
  const saved=load(), taken=new Set(saved.phones.map(p=>p.name.toLowerCase())), base=String(name??'').replace(/[^\w .-]/g,'').trim().slice(0,30).trim()||'Phone'
  let label=base
  for(let n=2;taken.has(label.toLowerCase());n++)label=`${base} ${n}`
  const phone={id:randomBytes(8).toString('hex'),name:label,key:randomBytes(32).toString('base64'),added:now()}
  store({...saved,on:true,phones:[...saved.phones,phone]})
  record('You','info',`paired ${label}`)
  draw()
  app.hint(`${label} is paired. /phone remove ${label} ends that`)
  return {pub:met.pub,box:seal(met.shared,`paired|${pub}|${met.pub}`,{id:phone.id,key:phone.key,name:label,computer:os.hostname()})}
 }
 async function handle(body,far){
  const {id,box,pub,pair:asks}=JSON.parse(body)
  if(typeof box!=='string')throw Error()
  // A new phone has to be on the same network, so nobody on the internet can try codes.
  if(!far&&asks===2&&typeof pub==='string')return pair({pub,box})
  const saved=load(), phone=saved.on&&saved.phones.find(p=>p.id===id)
  // Another window may have typed /phone wifi while this one holds the tunnel. The phone is still paired, so this is no refusal.
  if(far&&saved.on&&!saved.anywhere)throw Object.assign(Error('only on this network'),{status:503})
  if(!phone)throw Error('unknown phone')
  const key=Buffer.from(phone.key,'base64'), ask=unseal(key,`ask|${id}`,box)
  // The answer names the question it belongs to, so an old answer cannot be passed off as a new one.
  const answer=value=>({box:seal(key,`answer|${id}|${box.slice(0,16)}`,value)})
  const seen=last.get(id)??0, time=now()
  if(ask.session!==session||!Number.isSafeInteger(ask.n)||ask.n<=seen)return answer({again:true,session,n:seen,time})
  // Whoever carries a message could hold it back and deliver it hours later. `at` is this computer's clock as the
  // phone last heard it. Phones before 1.5 do not send it, and they only use the local network.
  if(far||ask.at!==undefined)if(!(Math.abs(time-ask.at)<LATE))return answer({again:true,late:true,session,n:seen,time})
  last.set(id,ask.n)
  // These come from someone who has the app open.
  if(['state','say','set'].includes(ask.op))alerts.touch()
  if(ask.op==='state')return answer(state(ask,phone))
  if(ask.op==='say')return answer(await say(ask,phone))
  if(ask.op==='suggest')return answer(hints(ask))
  if(ask.op==='set')return answer(change(ask,phone))
  if(ask.op==='alerts'){const s=load(), on={calls:ask.calls===true,updates:ask.updates===true};store({...s,phones:s.phones.map(p=>p.id===id?{...p,alerts:on}:p)});return answer(on)}
  if(ask.op==='ring'){alerts.test(phone);return answer({ok:true})}
  if(ask.op==='leave'){const s=load();store({...s,phones:s.phones.filter(p=>p.id!==id)});record('You','info',`${phone.name} unpaired itself`);return answer({ok:true})}
  throw Error()
 }
 // `far` is the end of the tunnel: only this computer can open it, and it only takes messages of paired phones.
 function serve(far){
  const made=createServer(async(req,res)=>{
   res.setHeader('x-buffet','1')
   try{
    if(req.method!=='POST'||req.url!=='/buffet')throw Error()
    const parts=[];let n=0
    for await(const chunk of req){n+=chunk.length;if(n>MOST)throw Error();parts.push(chunk)}
    const out=JSON.stringify(await handle(Buffer.concat(parts).toString('utf8'),far))
    res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(out)
   }catch(error){res.writeHead(error.status??403,{connection:'close'}).end()}
  })
  made.requestTimeout=10000;made.headersTimeout=5000;made.maxConnections=30
  return made
 }
 async function reach(){
  told=''
  if(!door){
   const mine=door=serve(true)
   try{await new Promise((done,fail)=>mine.once('error',fail).listen(0,'127.0.0.1',done))}catch(error){door=null;throw error}
   mine.on('error',()=>{});mine.unref()
  }
  const best=load().relay?own:quick
  if(best!==away){away.stop();away=best}
  away.start(door.address()?.port)
 }
 async function unreach(){away.stop();const was=door;door=null;if(was){was.closeAllConnections();await new Promise(done=>was.close(done))}}
 async function start(){
  if(server)return
  const mine=serve(false)
  await new Promise((done,fail)=>mine.once('error',fail).listen(port,host,done))
  mine.on('error',()=>{})
  mine.unref()
  server=mine
  // Lets the app find this computer, so nobody has to type an address. It only answers while a code is on the screen.
  const ask=createSocket('udp4')
  ask.on('error',()=>{try{ask.close()}catch{}})
  ask.on('message',(text,from)=>{if(String(text)==='buffet?'&&pairing&&now()<pairing.until)ask.send(JSON.stringify({buffet:2,name:os.hostname(),port:mine.address()?.port}),from.port,from.address,()=>{})})
  ask.bind(mine.address().port,host)
  ask.unref();finder=ask
 }
 async function stop(){await unreach();const was=server;server=pairing=null;try{finder?.close()}catch{};finder=null;if(was){was.closeAllConnections();await new Promise(done=>was.close(done))}}
 // What the full screen shows for /phone.
 function screen(){
  const {phones,anywhere,relay}=load(), dim=color.dim, paired=phones.map(p=>[[p.name,color.good],[`  since ${new Date(p.added).toLocaleDateString('en-US',{month:'short',day:'numeric'})}`,dim]])
  const far=settingUp?[[settingUp,color.bright]]:anywhere?away.url()?[['Works from anywhere',color.good],['  through Cloudflare',dim]]:[[away.note()||'Connecting to Cloudflare',dim]]:null
  if(pairing&&now()<pairing.until){
   const list=addresses().map(a=>port===PORT?a:`${a}:${port}`), {cols=80,rows=24}=window()
   const facts=[[['Scan this with Buffet Remote',color.bright]],[],[['Or type  ',dim],[pairing.code,color.brand]],[['Address  ',dim],[list.join('  ')||'No network','']],[],
    [['Get the app  ',dim],['akarshsharma2012.github.io/Buffet','']],[['Pair on the same Wi-Fi, within 10 minutes.',dim]],...far?[far]:[],[['If Windows asks, allow Node.js.',dim]],...paired.length?[[],[['Paired',color.bright]],...paired]:[]]
   // The part after # stays on the phone. A phone's own camera opens the page, which leads to the app.
   const picture=[2,1].map(n=>list.length?qrLines(`${PAGE}#${pairing.code.replace(' ','')}/${list.slice(0,n).join('/')}`):[]).find(l=>l.length&&l.length<=rows-6&&l[0].length<=cols-6)
   if(!picture)return [...list.length?[[['Make the window bigger to scan a code',dim]],[]]:[],...facts.slice(2)]
   if(picture[0].length+50>cols)return [...picture.map(l=>[[l,INK]]),[],...facts]
   return Array.from({length:Math.max(picture.length,facts.length+1)},(_,k)=>[picture[k]?[picture[k],INK]:[' '.repeat(picture[0].length),''],['   ',''],...facts[k-1]??[]])
  }
  return [[[phones.length?'Paired phones':'No phone is paired',color.bright]],...paired,[],...far?[far,[]]:[],
   far?[['/phone wifi',color.brand],['  only on this network',dim]]:[['/phone anywhere',color.brand],['  also away from home',dim]],
   ...relay?[]:[[['/phone cloudflare',color.brand],['  connect faster with your free Cloudflare account',dim]]],
   [['/phone add',color.brand],['  pair another phone',dim]],[['/phone remove NAME',color.brand],['  end the access of one phone',dim]],[['/phone off',color.brand],['  let no phone connect',dim]]]
 }
 // Takes a minute or more, so it goes on by itself and says each step.
 function connect(){
  if(settingUp)return app.fail(settingUp)
  const tell=text=>{settingUp=text;if(queue.help===shown)draw();if(text)app.hint(text)}
  stay=false;tell('Setting up Cloudflare')
  setup(home,load().relay,{tell}).then(async relay=>{
   store({...load(),relay});tell('')
   // /phone off or /phone wifi typed meanwhile still counts.
   if(stay)return app.hint('Your Cloudflare relay is ready. /phone anywhere uses it')
   // A new relay takes over from the tunnel or from the older one at once.
   away.stop();await run('anywhere')
  }).catch(error=>{tell('');app.fail(`Cloudflare is not set up: ${error.message}`)})
 }
 async function command(text){
  draw()
  try{return await run(text)}catch(error){return app.fail(`That did not work (${error.code??error.message})`)}
 }
 async function run(text){
  const [,word,name]=/^(\S*)\s*(.*)$/.exec(text), what=word.toLowerCase(), saved=load()
  if(['off','wifi','anywhere'].includes(what))stay=what!=='anywhere'
  if(what==='off'){await stop();store({...saved,on:false});draw();return app.hint('Phones can no longer connect. /phone turns it on again')}
  if(what==='remove'){
   const phone=saved.phones.find(p=>p.name.toLowerCase()===name.toLowerCase())
   if(!phone)return app.fail(`Paired phones: ${saved.phones.map(p=>p.name).join(', ')||'none'}`)
   store({...saved,phones:saved.phones.filter(p=>p!==phone)});draw()
   record('You','info',`removed ${phone.name}`)
   return app.hint(`${phone.name} can no longer connect`)
  }
  if(what==='wifi'){await unreach();store({...saved,anywhere:false});draw();return app.hint('Phones can only connect on this network')}
  if(what==='cloudflare')return connect()
  if(what&&!['add','anywhere'].includes(what))return app.fail('Use /phone, /phone add, /phone anywhere, /phone cloudflare, /phone wifi, /phone remove NAME or /phone off')
  try{await start()}catch(error){return app.fail(error.code==='EADDRINUSE'?'Another Buffet window is already connected to phones. Use /phone there':`Could not open the connection for phones (${error.code??'error'})`)}
  const anywhere=saved.anywhere||what==='anywhere'
  store({...saved,on:true,anywhere})
  if(anywhere)await reach()
  if(what==='add'||!saved.phones.length){const code=newCode();pairing={code,key:await codeKey(code),until:now()+VALID,tries:0}}
  draw()
  return app.hint(what==='anywhere'&&!away.url()?saved.relay?'Connecting to your Cloudflare relay':'Connecting to Cloudflare. This can take half an hour, and goes on by itself':pairing?'Scan the code with Buffet Remote':'Paired phones can connect')
 }
 // After a restart the phones that were paired can connect again.
 const resume=()=>{const s=load();return s.on&&s.phones.length?start().then(()=>s.anywhere?reach():undefined).catch(()=>{}):undefined}
 return {command,resume,stop,start,alert:alerts.add,touch:alerts.touch,port:()=>server?.address().port,farPort:()=>door?.address()?.port}
}
