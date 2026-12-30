// Bugs between the phone and the computer. The phone and Cloudflare are pretend ones, so nothing leaves this computer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {generateKeyPairSync} from 'node:crypto'
import dns from 'node:dns'
import {EventEmitter} from 'node:events'
import fs from 'node:fs'
import {createServer} from 'node:http'
import os from 'node:os'
import path from 'node:path'
import {newBoard} from '../src/board.js'
import {newCloud} from '../src/cloud.js'
import {newForecast} from '../src/forecast.js'
import {codeKey,newPhones,seal,unseal} from '../src/phone.js'
import {relay as invitations,secret,serve} from '../src/relay.js'
import {broker,sharing} from '../src/share.js'
const nap=ms=>new Promise(r=>setTimeout(r,ms)), temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'buffet-phones-'))
const wait=async(ok,why)=>{for(const end=Date.now()+15000;Date.now()<end;await nap(5))if(ok())return;assert.fail(why)}
const pixel={id:'p1',name:'Pixel 9',key:Buffer.alloc(32,7).toString('base64'),added:1}, relay={url:'https://buffet-0a0a0a0a.someone.workers.dev',key:'ab'.repeat(32),name:'buffet-0a0a0a0a'}
const works=/can connect from anywhere/, saved=home=>JSON.parse(fs.readFileSync(path.join(home,'phones.json'),'utf8'))
// Each window waits for the end of the process, and Node warns when more than ten do.
process.setMaxListeners(20)
// A folder with this phones.json in it.
const folder=s=>{const home=temp();fs.writeFileSync(path.join(home,'phones.json'),typeof s==='string'?s:JSON.stringify(s));return home}
const listen=async(t,s)=>{await new Promise(done=>s.listen(0,'127.0.0.1',done));t.after(()=>{s.closeAllConnections();s.close()});return s.address().port}
// A pretend connection to the relay. say() is what comes from there.
const socket=()=>{const heard={}, s={sent:[],addEventListener:(name,go)=>{heard[name]=go},send:m=>{if(m!=='ping')s.sent.push(JSON.parse(m))},close(){},say:(name,e={})=>heard[name](e)};return s}
// One Buffet window. `runs` are the tunnels it has started, `sockets` its connections to the relay, and up() is a tunnel that works.
function buffet(t,home,more={},tunnel={}){
 const queue={id:'Queue',lines:[],status:''}, sent=[], runs=[], sockets=[], hint=text=>{queue.status=text}
 const run=()=>{const c=Object.assign(new EventEmitter(),{stderr:new EventEmitter(),kill(){}});runs.push(c);return c}
 const phones=newPhones({panels:new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['Queue',queue]]),board:newBoard(),forecast:newForecast(),engine:{lanes:()=>1},chief:{queue:[]},hint,fail:hint},
  {home,port:0,host:'127.0.0.1',submit:line=>{sent.push(line)},cloud:{open:()=>{const s=socket();sockets.push(s);return s}},away:{program:async()=>'tool',run,get:async()=>new Response('{}'),resolve:async()=>'127.0.0.1',call:async()=>true,check:5,soon:5,pause:1,...tunnel},...more})
 t.after(()=>phones.stop())
 return {phones,queue,sent,runs,sockets,async up(name){await wait(()=>runs.length,'the tunnel starts');runs.at(-1).stderr.emit('data',`https://${name}.trycloudflare.com\nRegistered tunnel connection\n`);await wait(()=>works.test(queue.status),'the tunnel works')}}
}
// The app. Like Link.java it keeps the address for outside until Buffet names another one, and without one it cannot look for a new one.
function app(){
 const key=Buffer.from(pixel.key,'base64');let session='', n=0, at=0
 const phone={away:'https://last.trycloudflare.com',async ask(port,value){
  for(let go=0;go<3;go++){
   const box=seal(key,'ask|p1',{...value,session,n:++n,at}), res=await fetch(`http://127.0.0.1:${port}/buffet`,{method:'POST',body:JSON.stringify({id:'p1',box})}).catch(()=>({}))
   if(!res.ok)return 'refused'
   const out=unseal(key,`answer|p1|${box.slice(0,16)}`,(await res.json()).box)
   if(!out.again){if('away' in out)phone.away=out.away;return out}
   session=out.session;at=out.time;n=Math.max(n,out.n)
  }
 }}
 return phone
}
test('a phone opened at home before the tunnel is ready still connects from outside later',async t=>{
 const b=buffet(t,folder({on:true,anywhere:true,phones:[pixel]})), phone=app(), look=()=>phone.ask(b.phones.port(),{op:'state'})
 await b.phones.resume();assert.ok((await look()).agents);assert.equal(phone.away,'https://last.trycloudflare.com')
 await b.up('new');await look();assert.equal(phone.away,'https://new.trycloudflare.com')
 await b.phones.command('wifi');await look();assert.equal(phone.away,'','after /phone wifi there is nothing to keep')
})
test('/phone wifi in one window also shuts out phones that come in through another',async t=>{
 const home=folder({on:true,anywhere:true,phones:[pixel]}), one=buffet(t,home), two=buffet(t,home), phone=app();await one.phones.resume()
 const far=one.phones.farPort(), say=(port,text)=>phone.ask(port,{op:'say',agent:'Chief',text})
 await say(far,'before');await two.phones.command('wifi');await say(far,'after');await say(one.phones.port(),'at home');assert.deepEqual(one.sent,['before','at home'])
 // A 403 would tell the phone that it is not paired any more.
 const knock=port=>fetch(`http://127.0.0.1:${port}/buffet`,{method:'POST',body:JSON.stringify({id:'nobody',box:'x'})}).then(r=>r.status);assert.deepEqual([await knock(far),await knock(one.phones.port())],[503,403])
})
test('/phone off and /phone wifi still count when Cloudflare is ready a minute later',async t=>{
 for(const [words,on,anywhere] of [['off',false,false],['wifi',true,false],['wifi anywhere',true,true]]){
  const home=folder({on:true,anywhere:false,phones:[pixel]});let ready
  const b=buffet(t,home,{setup:()=>new Promise(done=>{ready=done})});await b.phones.resume()
  for(const word of ['cloudflare',...words.split(' ')])await b.phones.command(word)
  ready(relay);await wait(()=>saved(home).relay,'the relay is kept');await (anywhere?wait(()=>b.sockets.length,'it connects'):nap(50))
  assert.deepEqual([saved(home).on,!!b.phones.port(),saved(home).anywhere,!!b.phones.farPort(),b.sockets.length],[on,on,anywhere,anywhere,+anywhere],words)
 }
})
test('some minutes without internet do not cost the tunnel its address',async t=>{
 // Offline, Windows and macOS say of every name that it does not exist.
 let gone=()=>false, looks=0
 const no=code=>{throw Object.assign(Error(code),{code})}
 t.mock.method(dns.promises,'resolveNs',async()=>no('ECONNREFUSED'));t.mock.method(dns.promises,'lookup',async host=>{looks+=host.startsWith('one.');return gone(host)?no('ENOTFOUND'):{address:'127.0.0.1',family:4}})
 const b=buffet(t,folder({on:true,anywhere:true,phones:[pixel]}),{},{resolve:undefined});await b.phones.resume();await b.up('one')
 gone=()=>true;looks=0;await wait(()=>looks>12||b.runs.length>1,'it looks again and again');assert.equal(b.runs.length,1)
 gone=host=>host.startsWith('one.');await wait(()=>b.runs.length>1,'an address that is really gone is replaced')
})
test('phones.json with a byte order mark still works, and one with a typo is kept',async t=>{
 const good=JSON.stringify({on:true,phones:[pixel]}), marked=buffet(t,folder('\ufeff'+good));await marked.phones.resume();assert.ok((await app().ask(marked.phones.port(),{op:'state'})).agents)
 const home=folder(good.replace(']',',]'));await buffet(t,home).phones.command('');assert.ok(fs.readdirSync(home).some(f=>fs.readFileSync(path.join(home,f),'utf8').includes(pixel.key)),'the key is still there')
})
test('the line at the bottom says when it works from anywhere, also the second time',async t=>{
 const b=buffet(t,folder({on:true,anywhere:true,phones:[pixel]}),{setup:async()=>relay});await b.phones.resume();await b.up('one')
 await b.phones.command('cloudflare');await wait(()=>b.sockets.length,'it connects');assert.doesNotMatch(b.queue.status,works);b.sockets.at(-1).say('open');assert.match(b.queue.status,works)
 await b.phones.command('wifi');await b.phones.command('anywhere');assert.doesNotMatch(b.queue.status,works);b.sockets.at(-1).say('open');assert.match(b.queue.status,works)
})
test('a phone is not refused because Buffet stood still for some seconds',async t=>{
 // Buffet's server ends a connection that has waited for some seconds, and a message that comes on it just then gets no answer.
 const used=new Set(), port=await listen(t,createServer((q,r)=>{if(used.has(q.socket))return q.socket.destroy();used.add(q.socket);q.resume().on('end',()=>r.end('fine'))}))
 const s=socket(), cloud=newCloud({relay:()=>relay,changed(){},open:()=>s});t.after(cloud.stop);cloud.start(port);s.say('open')
 for(const id of ['1','2']){s.say('message',{data:JSON.stringify({id,body:'hi'})});await wait(()=>s.sent.at(-1)?.id===id,'an answer')}
 assert.deepEqual(s.sent.map(a=>a.status),[200,200])
})
test('an invitation still works after a try without BUFFET_VAULT',async t=>{
 const at=async handle=>`http://127.0.0.1:${await listen(t,serve(handle))}`, owner=secret(), config={accounts:[{id:'A1',provider:'openai'}],broker:await at(broker(owner,()=>({}))),relay:await at(invitations())}
 const code=await sharing(temp(),config,{BUFFET_ADMIN:owner}).command('/share give A1'), home=temp(), add=env=>sharing(home,config,env).command('/share add '+code)
 await assert.rejects(add({}));assert.match(await add({BUFFET_VAULT:secret()}),/Connected/)
})
test('a phone with a long name can be removed by the name on the screen',async t=>{
 const home=temp(), b=buffet(t,home);await b.phones.command('')
 const code=b.queue.help.flat().map(p=>p[0]).find(s=>/^\w{4} \w{4}$/.test(s)), pub=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'der',type:'spki'}).toString('base64')
 await fetch(`http://127.0.0.1:${b.phones.port()}/buffet`,{method:'POST',body:JSON.stringify({pair:2,pub,box:seal(await codeKey(code),`pair|${pub}`,{name:'Lenovo Legion Tablet Y700 Gen 3 Pro'})})})
 const [{name}]=saved(home).phones;assert.match(name,/^Lenovo/)
 // The prompt cuts off spaces at the end.
 await b.phones.command(`remove ${name}`.trim());assert.deepEqual(saved(home).phones,[])
})
