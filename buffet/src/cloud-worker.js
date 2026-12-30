// Runs in the user's own Cloudflare account and passes messages between their phones and Buffet. phone.js has
// sealed every message, so nothing in here can read or write one. `/phone cloudflare` puts it there (cloud.js).
import {DurableObject} from 'cloudflare:workers'
const MOST=200000, WAIT=20000, AT_ONCE=30
const hex=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(b=>b.toString(16).padStart(2,'0')).join('')
const no=status=>new Response(null,{status,headers:{'cache-control':'no-store'}})
export default {
 async fetch(request,env){
  const {pathname}=new URL(request.url)
  if(pathname==='/computer'){
   // Only the hash of the key is stored here. Comparing hashes tells a stranger nothing about how close a guess was.
   if(request.headers.get('upgrade')!=='websocket'||await hex(request.headers.get('x-key')??'')!==env.KEY)return no(403)
  }else if(pathname!=='/buffet'||request.method!=='POST'||!(Number(request.headers.get('content-length'))<=MOST))return no(404)
  return env.ROOM.getByName('room').fetch(request)
 }
}
export class Room extends DurableObject{
 waiting=new Map()
 constructor(ctx,env){
  super(ctx,env)
  // Answered without waking this up, so an idle Buffet costs nothing.
  ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'))
 }
 async fetch(request){
  if(request.headers.get('upgrade')==='websocket'){
   for(const old of this.ctx.getWebSockets())old.close(4000,'replaced')
   const [there,here]=Object.values(new WebSocketPair())
   this.ctx.acceptWebSocket(here,['computer'])
   return new Response(null,{status:101,webSocket:there})
  }
  const body=await request.text(), computer=this.ctx.getWebSockets().findLast(s=>s.readyState===WebSocket.OPEN)
  if(body.length>MOST)return no(404)
  if(!computer)return no(503)
  if(this.waiting.size>=AT_ONCE)return no(429)
  const id=crypto.randomUUID()
  let timer
  const answer=await new Promise(done=>{
   timer=setTimeout(()=>done(null),WAIT)
   this.waiting.set(id,done)
   try{computer.send(JSON.stringify({id,body}))}catch{done(null)}
  })
  clearTimeout(timer);this.waiting.delete(id)
  if(!answer)return no(504)
  return new Response(answer.text,{status:answer.status===200?200:403,headers:{'content-type':'application/json','cache-control':'no-store','x-buffet':'1'}})
 }
 webSocketMessage(socket,text){
  try{const {id,status,text:body}=JSON.parse(text);this.waiting.get(id)?.({status,text:String(body)})}catch{}
 }
 webSocketClose(socket){try{socket.close()}catch{};if(!this.ctx.getWebSockets().some(s=>s.readyState===WebSocket.OPEN))for(const done of this.waiting.values())done(null)}
 webSocketError(socket){this.webSocketClose(socket)}
}
