import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {createHash} from 'node:crypto'
import {existsSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import os from 'node:os'
import {getProgram,newAway,topic} from '../src/away.js'
import {newPhones,seal,unseal} from '../src/phone.js'
import {newBoard} from '../src/board.js'
import {newForecast} from '../src/forecast.js'
const until=async(what,why)=>{for(let k=0;k<200;k++){if(what())return;await new Promise(done=>setTimeout(done,5))}assert.fail(why)}
const temp=()=>mkdtempSync(os.tmpdir()+'/buffet-away-')
const key=Buffer.alloc(32,7).toString('base64'), phone={id:'p1',name:'Pixel',key}, k=Buffer.from(key,'base64')
// A download that is not the expected file is neither kept nor run.
{const home=temp(), body=Buffer.from('program'), sum=createHash('sha256').update(body).digest('hex');let asked=0
 const get=async()=>{asked++;return new Response(body)}
 await assert.rejects(getProgram(home,{get,files:{x:['tool','0'.repeat(64)]},system:'x'}),/expected file/)
 assert.ok(!existsSync(home+'/cloudflared/2026.12.2/tool'))
 const file=await getProgram(home,{get,files:{x:['tool',sum]},system:'x'});assert.equal(readFileSync(file,'utf8'),'program')
 await getProgram(home,{get,files:{x:['tool',sum]},system:'x'});assert.equal(asked,2,'it is downloaded once')
 writeFileSync(file,'changed');await getProgram(home,{get,files:{x:['tool',sum]},system:'x'});assert.equal(readFileSync(file,'utf8'),'program','a changed file is replaced')
 await assert.rejects(getProgram(home,{system:'amiga-m68k'}),/no program/)}
// A pretend cloudflared, and a pretend internet that knows the tunnel and ntfy.sh.
function cloud(){
 const w={runs:[],posts:[],alive:true}
 w.run=(file,args,options)=>{const c=new EventEmitter();c.stderr=new EventEmitter();c.kill=()=>{c.killed=true};w.runs.push({c,args,options});return c}
 w.up=(name,n=w.runs.length-1)=>{const {c}=w.runs[n];c.stderr.emit('data',`INF |  https://${name}.trycloud`);c.stderr.emit('data','flare.com  |\n');c.stderr.emit('data','INF Registered tunnel connection connIndex=0\n')}
 w.get=async(url,o={})=>{if(url.startsWith('https://ntfy.sh/')){w.posts.push({url,body:o.body});return new Response('{}')}assert.fail(url)}
 w.resolve=async host=>{if(w.known===false)throw Object.assign(Error(),{code:'ENOTFOUND'});if(w.offline)throw Object.assign(Error(),{code:'ETIMEDOUT'});return '1.2.3.4'}
 w.call=async()=>w.alive
 w.options={program:async()=>'tool',run:w.run,get:w.get,resolve:w.resolve,call:w.call,check:10,soon:5,pause:1}
 return w
}
{const w=cloud(), home=temp();let changes=0
 process.env.TUNNEL_TOKEN='secret'
 const away=newAway({home,phones:()=>[phone],changed:()=>changes++,now:()=>5000,...w.options})
 await away.start(1234)
 const {c,args,options}=w.runs[0]
 assert.ok(args.includes('http://127.0.0.1:1234'));assert.equal(options.env.TUNNEL_TOKEN,undefined,"the user's own tunnels stay out of it");delete process.env.TUNNEL_TOKEN
 c.stderr.emit('data','failed to ask https://api.trycloudflare.com/tunnel\n');assert.equal(away.url(),'')
 // Cloudflare hands out an address long before it works. Until then no phone hears of it, and Buffet does not start over.
 w.known=false;w.up('one-two');await new Promise(done=>setTimeout(done,120));assert.equal(away.url(),'');assert.match(away.note(),/Waiting/);assert.equal(w.posts.length,0);assert.equal(w.runs.length,1)
 w.known=true;await until(()=>away.url(),'the address works');assert.equal(away.url(),'https://one-two.trycloudflare.com');assert.ok(changes)
 await until(()=>w.posts.length,'the address is left for the phone')
 const {url,body}=w.posts[0];assert.equal(url,'https://ntfy.sh/'+topic(key));assert.ok(!body.includes('one-two')&&!url.includes(phone.id))
 assert.deepEqual(unseal(k,'away|p1',body),{url:'https://one-two.trycloudflare.com',at:5000})
 w.offline=true;await new Promise(done=>setTimeout(done,150));assert.equal(w.runs.length,1,'being offline does not cost the address');w.offline=false
 // An address that no longer leads here is replaced, and so is a program that ended.
 w.alive=false;await until(()=>w.runs.length===2,'a dead address is noticed');assert.ok(c.killed);assert.equal(away.url(),'');w.alive=true
 w.up('three');await until(()=>away.url(),'the new address works');assert.equal(away.url(),'https://three.trycloudflare.com')
 w.runs[1].c.emit('exit',1);await until(()=>w.runs.length===3,'it starts again')
 w.up('four');away.stop();assert.ok(w.runs[2].c.killed);assert.equal(away.url(),'')
 w.runs[2].c.emit('exit',0);await new Promise(done=>setTimeout(done,50));assert.equal(w.runs.length,3,'it stays off')}
// The end of the tunnel in Buffet.
{const w=cloud(), home=temp(), sent=[], queue={id:'Queue',lines:[]};let now=1e12
 const panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['Queue',queue]]), hint=t=>{queue.status=t}
 const app={panels,board:newBoard(),forecast:newForecast(),engine:{lanes:()=>1},chief:{queue:[]},hint,fail:t=>{queue.failed=true;hint(t)}}
 writeFileSync(home+'/phones.json',JSON.stringify({on:true,phones:[phone]}))
 const phones=newPhones(app,{home,port:0,host:'127.0.0.1',now:()=>now,submit:line=>{sent.push(line)},away:w.options})
 const post=(port,body)=>fetch(`http://127.0.0.1:${port}/buffet`,{method:'POST',body:JSON.stringify(body)})
 let session='',n=0,heard=0
 const make=value=>({id:'p1',box:seal(k,'ask|p1',{...value,session,n:++n,at:heard})})
 const give=async(port,ask)=>{const res=await post(port,ask);if(!res.ok)return res.status;const out=unseal(k,`answer|p1|${ask.box.slice(0,16)}`,(await res.json()).box);if(out.again){session=out.session;n=Math.max(n,out.n);heard=out.time}return out}
 await phones.resume();assert.equal(phones.farPort(),undefined,'only the local network until the user asks')
 await phones.command('anywhere');await until(()=>w.runs.length,'the tunnel starts')
 assert.match(queue.status,/Connecting to Cloudflare/);w.up('five');await until(()=>/anywhere$/.test(queue.status),'it works')
 assert.equal(queue.status,'Paired phones can connect from anywhere');assert.ok(queue.help.flat().some(p=>p[0]==='Works from anywhere'))
 const far=phones.farPort();assert.notEqual(far,phones.port());assert.ok(w.runs[0].args.includes(`http://127.0.0.1:${far}`))
 assert.ok((await give(far,make({op:'state'}))).again)
 assert.equal((await give(far,make({op:'state'}))).away,'https://five.trycloudflare.com')
 assert.equal((await give(phones.port(),make({op:'state'}))).away,'https://five.trycloudflare.com','the phone learns the address at home')
 // Whoever carries the messages can repeat or delay one, and it does nothing.
 const order=make({op:'say',agent:'Chief',text:'go'});await give(far,order);assert.deepEqual(sent,['go'])
 assert.ok((await give(far,order)).again);assert.ok((await give(phones.port(),order)).again)
 const held=make({op:'say',agent:'Chief',text:'late'});now+=61000;assert.ok((await give(far,held)).late)
 await give(far,make({op:'say',agent:'Chief',text:'fresh'}));await give(far,held);assert.deepEqual(sent,['go','fresh'])
 const {at,...bare}={op:'say',agent:'Chief',text:'no time',session,n:++n};assert.ok((await give(far,{id:'p1',box:seal(k,'ask|p1',bare)})).late)
 // Pairing stays at home, also while a code is on the screen.
 await phones.command('add');const code=queue.help.flat().map(p=>p[0]).find(t=>/^\w{4} \w{4}$/.test(t));assert.ok(code)
 for(let i=0;i<60;i++)assert.equal((await post(far,{pair:2,pub:'AAAA',box:'A'.repeat(60)})).status,403)
 const {codeKey}=await import('../src/phone.js');const {generateKeyPairSync}=await import('node:crypto')
 const pub=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).publicKey.export({format:'der',type:'spki'}).toString('base64'), knock={pair:2,pub,box:seal(await codeKey(code),`pair|${pub}`,{name:'Eve'})}
 assert.equal((await post(far,knock)).status,403,'even the right code does not pair from outside')
 assert.equal((await post(phones.port(),knock)).status,200,'and tries from outside do not use up the code')
 assert.equal(JSON.parse(readFileSync(home+'/phones.json')).anywhere,true,'pairing keeps the choice')
 for(const bad of [{id:'p2',box:order.box},{id:'p1',box:'AAAA'},{}])assert.equal((await post(far,bad)).status,403)
 await phones.command('remove pixel');assert.equal(await give(far,make({op:'state'})),403,'a removed phone is out everywhere')
 await phones.command('wifi');assert.equal(phones.farPort(),undefined);assert.ok(w.runs.at(-1).c.killed);assert.ok(phones.port())
 await phones.command('anywhere');await phones.command('off');assert.equal(phones.farPort(),undefined);assert.equal(phones.port(),undefined)}
