// Rings paired phones: a call when an agent needs the user, a notification for other news. The app does not have to be
// open, and the phone can be on any network. ntfy.sh carries the alerts, sealed by the same key as everything else
// (phone.js), under a name only that phone can work out. It keeps them for 12 hours for a phone that was off.
import {topic} from './away.js'
import {seal} from './phone.js'
const BOARD='https://ntfy.sh/', IDLE=60000, GRACE=3000, APART=180000, AGAIN=6*3600000, TICK=5000, TEST=10000
const plain=text=>String(text??'').replace(/```[\s\S]*?(```|$)/g,' ').replace(/\*\*|`/g,'').replace(/^\s*(#{1,6}|>) /gm,'')
// Half an emoji at the end would show as a question mark.
const short=(text,n)=>{const t=plain(text).replace(/\s+/g,' ').trim();return t.length>n?t.slice(0,n-1).replace(/[\ud800-\udbff]$/,'')+'…':t}
// Whether an answer ends by asking the user something, also when the choices are listed under the question. Offers of more help do not count.
export function question(text){
 const lines=plain(text).split('\n').map(l=>l.trim()).filter(Boolean)
 while(lines.length>1&&/^([-*•]|\(?\w[.)]) /.test(lines.at(-1))&&!/\?\W*$/.test(lines.at(-1)))lines.pop()
 const last=/(?:^|[.!?:] )([^.!?]*(?:[.!](?! )[^.!?]*)*\?)[\s"'”’)*_]*$/.exec(lines.at(-1)??'')?.[1]
 return last&&!/\b(anything|something) else\b|\bwhat('s| is) next\b|\bhow (can|may) i help\b|\bwhat (can|should|shall) (i|we) (do|help|work on)\b.{0,20}\b(next|today|now)\b|\bwhat would you like (me )?to (do|work on)\b/i.test(last)?last.trim():null
}
export function newAlerts({phones,get=fetch,now=Date.now,later=(go,ms)=>setTimeout(go,ms).unref(),every=(go,ms)=>setInterval(go,ms).unref()}){
 let seen=now(), called=-Infinity, count=0, testing=false, waiting=[]
 const told=new Map()
 async function post(phone,alert,tries=0){
  try{
   const res=await get(BOARD+topic(phone.key,'alerts'),{method:'POST',body:seal(Buffer.from(phone.key,'base64'),`alert|${phone.id}`,alert),headers:{firebase:'no'},signal:AbortSignal.timeout(15000)})
   if(!res.ok)throw Error()
   return true
  // The computer may be offline for a moment. The phone leaves out what it has already.
  }catch{if(tries<6)later(()=>post(phone,alert,tries+1),15000*2**tries);return false}
 }
 const send=({title,text,go,urgent})=>{
  const alert={id:`${now().toString(36)}-${++count}`,at:now(),urgent:!!urgent,title,text,go}
  return Promise.all(phones().filter(p=>p.alerts?.calls&&urgent||p.alerts?.updates).map(p=>post(p,{...alert,urgent:alert.urgent&&!!p.alerts.calls})))
 }
 // Nobody wants a call about what they are looking at. An alert waits until Buffet and the app were left alone for a
 // minute, and goes away when someone used one of them after it came up.
 function look(){
  waiting=waiting.filter(a=>seen<=a.at+GRACE)
  if(now()-seen<IDLE)return
  for(const a of waiting.splice(0)){
   // Several problems at once are one call. The others still ring once, as notifications.
   if(a.urgent&&now()-called<APART)a.urgent=false
   if(a.urgent)called=now()
   send(a)
  }
 }
 every(look,TICK)
 return {
  look,touch(){seen=now()},
  // `key`: the same trouble, found again and again, is said once.
  add({title='Buffet',text='',go='',urgent=false,key}){
   if(!phones().some(p=>p.alerts?.calls||p.alerts?.updates))return
   if(key){if(now()-(told.get(key)??-Infinity)<AGAIN)return;told.set(key,now())}
   waiting.push({title:short(title,60),text:short(text,300),go,urgent,at:now()})
   if(waiting.length>20)waiting.shift()
  },
  // Late enough to lock the phone first.
  test(phone){
   if(testing)return
   testing=true
   later(()=>{testing=false;post(phone,{id:`${now().toString(36)}-${++count}`,at:now(),urgent:true,title:'Buffet',text:'This is what a call looks like. Everything works.',go:''})},TEST)
  }}
}
