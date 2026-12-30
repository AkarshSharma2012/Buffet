import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync} from 'node:fs'
import os from 'node:os'
import {createSocket} from 'node:dgram'
import {createPublicKey,createHmac,diffieHellman,generateKeyPairSync} from 'node:crypto'
import {newPhones,seal,unseal,codeKey,addresses} from '../src/phone.js'
import {newBoard,addTask} from '../src/board.js'
import {newForecast} from '../src/forecast.js'
import {allowed} from '../src/chief.js'
const home=mkdtempSync(os.tmpdir()+'/buffet-phone-'), sent=[]
const panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:['❯ hello','Hi there']}],['A1',{id:'A1',provider:'openai',lines:[],quota:40}],['B1',{id:'B1',provider:'claude',lines:[],closed:'B1'}]])
const queue={id:'Queue',lines:[],status:'ready'};panels.set('Queue',queue)
const board=newBoard();addTask(board,{title:'Fix login',text:'Fix it'})
const hint=t=>{queue.status=t}, fail=t=>{queue.failed=true;hint(t)}
const app={panels,board,forecast:newForecast(),engine:{lanes:()=>2},chief:{queue:[{show:'❯ next one'},{show:null,text:'internal report'}]},hint,fail}
let now=1e12, window={cols:150,rows:40}
const make=()=>newPhones(app,{home,port:0,host:'127.0.0.1',now:()=>now,window:()=>window,submit:(line,{focus})=>{sent.push([focus,line]);hint(`did ${line}`)}})
const phones=make()
const raw=(at,body)=>fetch(`http://127.0.0.1:${at.port()}/buffet`,{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)})
const code=()=>queue.help.flat().map(p=>p[0]).find(t=>/^\w{4} \w{4}$/.test(t))
async function pair(at,text,name){
 const key=await codeKey(text), {publicKey,privateKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}), pub=publicKey.export({format:'der',type:'spki'}).toString('base64')
 const res=await raw(at,{pair:2,pub,box:seal(key,`pair|${pub}`,{name})})
 if(!res.ok)return res.status
 const got=await res.json(), theirs=createPublicKey({key:Buffer.from(got.pub,'base64'),format:'der',type:'spki'})
 assert.throws(()=>unseal(key,`paired|${pub}|${got.pub}`,got.box),'the code alone does not open the answer')
 return unseal(createHmac('sha256',key).update(diffieHellman({privateKey,publicKey:theirs})).digest(),`paired|${pub}|${got.pub}`,got.box)
}
const find=at=>new Promise(done=>{const s=createSocket('udp4'), end=v=>{clearTimeout(t);s.close();done(v)}, t=setTimeout(end,300);s.on('message',m=>end(JSON.parse(m)));s.send('buffet?',at.port(),'127.0.0.1')})
function client(at,{id,key}){
 const k=Buffer.from(key,'base64');let session='',n=0
 const c={last:null,async ask(value){
  for(let go=0;go<2;go++){
   const box=seal(k,`ask|${id}`,{...value,session,n:++n});c.last={id,box}
   const res=await raw(at,c.last);if(!res.ok)return res.status
   const out=unseal(k,`answer|${id}|${box.slice(0,16)}`,(await res.json()).box)
   if(!out.again)return out
   session=out.session;n=Math.max(n,out.n)
  }
 }}
 return c
}
// Nothing listens until the user asks for it.
await phones.resume();assert.equal(phones.port(),undefined)
await phones.command('')
const first=code()
assert.ok(first,'the code is on the screen')
if(addresses().length){
 const drawn=()=>queue.help.filter(r=>/[▀▄█]{3}/.test(r[0]?.[0]??'')).length
 assert.ok(drawn()>15,'a code to scan');window={cols:60,rows:20};await phones.command('nonsense');assert.equal(drawn(),0,'too small to draw it');assert.equal(code(),first)
}
assert.equal(await pair(phones,'AAAA AAAA','Eve'),403)
assert.equal((await find(phones)).buffet,2,'the app can find a Buffet that shows a code')
const mine=await pair(phones,first.toLowerCase().replaceAll(' ','-').replaceAll('0','o').replaceAll('1','l'),'Pixel 9')
assert.equal(mine.name,'Pixel 9')
assert.equal(await pair(phones,first,'Eve'),403,'a code works once')
assert.equal(await find(phones),undefined,'it is silent without a code')
await phones.command('add');{const c=code();for(let k=0;k<51;k++)await raw(phones,{pair:2,pub:'AAAA',box:'A'.repeat(60)});assert.equal(await pair(phones,c,'Eve'),403,'many wrong tries end a code')}
await phones.command('add');const late=code();now+=600001
assert.equal(await pair(phones,late,'Late'),403,'a code runs out')
const c=client(phones,mine), s=await c.ask({op:'state',agent:'Chief'})
assert.deepEqual(s.agents.map(a=>a.id),['Chief','A1'])
assert.deepEqual(s.chat.lines,['❯ hello','Hi there']);assert.deepEqual(s.chat.next,['❯ next one'])
assert.equal(s.tasks[0].title,'Fix login')
assert.deepEqual(await c.ask({op:'state',agent:'Chief',have:s.mark}),{same:true})
assert.equal((await c.ask({op:'say',agent:'A1',text:' /PAUSE E1 '})).hint,'did /pause E1')
assert.deepEqual(sent,[['A1','/pause E1']])
// A recorded message does nothing the second time, also after Buffet restarted.
const old=c.last;await raw(phones,old);assert.equal(sent.length,1)
for(const text of ['/phone add','/share give A1','/addkey x','/quit','/tasks','/settings A1','/set'])assert.equal((await c.ask({op:'say',agent:'A1',text})).failed,true,text)
assert.equal((await c.ask({op:'say',agent:'B1',text:'hi'})).failed,true)
assert.equal((await c.ask({op:'say',agent:'A1',text:'  '})).failed,true)
assert.equal(sent.length,1)
await c.ask({op:'say',agent:'A1',text:'/settings reset'});assert.equal(sent.length,2)
// The tabs, the suggestions and the settings of the computer work from the phone too.
for(const view of ['Tasks','Map','Usage','Graphs','Log','PRs','Settings'])assert.equal((await c.ask({op:'state',agent:'A1',view})).view.name,view)
assert.deepEqual((await c.ask({op:'state',view:'Map'})).view.agents.map(a=>a.id),['Chief','A1'])
assert.deepEqual((await c.ask({op:'state',view:'constructor'})).view,{name:'constructor'})
{const g=(await c.ask({op:'state',view:'Graphs',range:'nope',only:'A1'})).view;assert.equal(g.only,'A1');assert.ok(g.ranges.includes(g.range));assert.ok(g.charts.every(x=>x.values.length<=40&&x.values.every(Number.isFinite)))}
{const names=(await c.ask({op:'suggest',agent:'A1',text:'/'})).list.map(x=>x.name);assert.ok(names.includes('/map')&&names.includes('/pause'));for(const no of ['/phone','/share','/addkey','/quit'])assert.ok(!names.includes(no),no)}
{const slots=async()=>(await c.ask({op:'state',view:'Settings'})).view.settings.find(s=>s.key==='slots').value, was=await slots()
 assert.equal((await c.ask({op:'set',key:'slots',value:5})).hint,'');assert.equal(await slots(),'5')
 await c.ask({op:'set',key:'slots',by:-1});assert.equal(await slots(),'4')
 for(const wrong of [{key:'slots',value:'lots'},{key:'nothing',by:1},{key:'__proto__',value:1}])assert.equal((await c.ask({op:'set',...wrong})).failed,true)
 assert.equal(await slots(),'4');await c.ask({op:'set',key:'slots',value:'reset'});assert.equal(await slots(),was)}
// A phone says which alerts it wants, and that is kept.
assert.deepEqual(await c.ask({op:'alerts',calls:true,updates:'x'}),{calls:true,updates:false})
assert.deepEqual(JSON.parse(readFileSync(home+'/phones.json')).phones[0].alerts,{calls:true,updates:false})
for(const bad of ['','{}','null','{"id":"x","box":"AAAA"}',{id:mine.id,box:'AAAA'},{...old,box:old.box.slice(0,-8)+'AAAAAAA='},'x'.repeat(300000)])assert.notEqual(await raw(phones,bad).then(r=>r.status,()=>0),200)
assert.equal((await fetch(`http://127.0.0.1:${phones.port()}/buffet`)).status,403)
await phones.stop()
const again=make();await again.resume();assert.ok(again.port(),'paired phones can connect after a restart')
await raw(again,old);assert.equal(sent.length,2)
const d=client(again,mine);assert.equal((await d.ask({op:'say',agent:'Chief',text:'go on'})).hint,'did go on')
await again.command('remove nobody');assert.match(queue.status,/Pixel 9/)
await again.command('remove pixel 9');assert.equal(await d.ask({op:'state'}),403)
await again.command('add');const two=client(again,await pair(again,code(),'Tab'));assert.ok((await two.ask({op:'state'})).agents)
await again.command('off');assert.equal(again.port(),undefined)
assert.equal(JSON.parse(readFileSync(home+'/phones.json')).on,false)
assert.equal(allowed('/phone add'),false,'the Chief cannot let phones in')
const net=a=>({family:'IPv4',internal:false,address:a})
assert.deepEqual(addresses({'vEthernet (WSL)':[net('172.20.0.1')],Tailscale:[net('100.64.0.9')],Wi:[net('192.168.1.5')],lo:[{...net('127.0.0.1'),internal:true}]}),['192.168.1.5','100.64.0.9'])
