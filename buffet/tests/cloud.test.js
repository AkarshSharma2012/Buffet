import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createServer} from 'node:http'
import {existsSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {isRelay,newCloud,setUp} from '../src/cloud.js'
import {newPhones} from '../src/phone.js'
import {newBoard} from '../src/board.js'
import {newForecast} from '../src/forecast.js'
const temp=()=>mkdtempSync(path.join(os.tmpdir(),'buffet-cloud-')), wait=ms=>new Promise(done=>setTimeout(done,ms))
const until=async(what,why)=>{for(let k=0;k<400;k++){if(what())return;await wait(5)}assert.fail(why)}
const url='https://buffet-0a0a0a0a.someone.workers.dev', relay={url,key:'ab'.repeat(32),name:'buffet-0a0a0a0a'}
for(const bad of [undefined,{},{...relay,url:'https://evil.example'},{...relay,url:url+'.evil.example'},{...relay,key:'x'},{...relay,name:'a & b'}])assert.ok(!isRelay(bad))
// Setting it up: log in only when needed, keep the key here, and leave no login behind.
{const home=temp(), runs=[], said=[];let reply={ok:true,out:`Deployed\n  ${url}\n`}, known=false
 const run=async(args,dir,env)=>{runs.push(args[0]);assert.ok(env.XDG_CONFIG_HOME.startsWith(home));if(args[0]==='login')writeFileSync(env.XDG_CONFIG_HOME+'/secret','x');return args[0]==='whoami'?{ok:true,out:known?'You are logged in with an OAuth Token':'You are not authenticated'}:args[0]==='deploy'?reply:{ok:true,out:''}}
 const got=await setUp(home,undefined,{run,tell:t=>said.push(t)})
 assert.ok(isRelay(got));assert.deepEqual(runs.splice(0),['whoami','login','deploy','logout']);assert.ok(said.includes('Click Allow in the browser'))
 assert.ok(!existsSync(home+'/cloudflare/login'))
 const config=readFileSync(home+'/cloudflare/wrangler.json','utf8');assert.ok(!config.includes(got.key));assert.equal(JSON.parse(config).vars.KEY,createHash('sha256').update(got.key).digest('hex'))
 known=true;assert.deepEqual(await setUp(home,got,{run}),{...got});assert.deepEqual(runs.splice(0),['whoami','deploy'],"a login that was there before stays")
 known=false;reply={ok:false,out:'You need to register a workers.dev subdomain\nhttps://dash.cloudflare.com/123/workers/onboarding'}
 await assert.rejects(setUp(home,got,{run}),/first choose a name at https:\/\/dash\.cloudflare\.com\/123\/workers\/onboarding/);assert.equal(runs.at(-1),'logout')
 reply={ok:true,out:'no address'};await assert.rejects(setUp(home,got,{run}),/no address/)}
// A pretend connection to the relay.
const sockets=[]
const open=(to,key)=>{const heard={}, s={to,key,sent:[],addEventListener:(name,go)=>{heard[name]=go},send:t=>s.sent.push(t),close:()=>{s.closed=true},say:(name,e={})=>heard[name]?.(e)};sockets.push(s);return s}
{const buffet=createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;r.writeHead(b==='bad'?403:200).end('got '+b)}).listen(0,'127.0.0.1');await new Promise(done=>buffet.once('listening',done))
 let changes=0;const c=newCloud({relay:()=>relay,changed:()=>changes++,open,beat:30,pause:1})
 c.start(buffet.address().port);const a=sockets[0]
 assert.equal(a.to,'wss://buffet-0a0a0a0a.someone.workers.dev/computer');assert.equal(a.key,relay.key)
 assert.equal(c.url(),'');assert.equal(c.address(),url,'the phone keeps the address while the connection is down')
 a.say('open');assert.equal(c.url(),url);assert.equal(changes,1)
 a.say('message',{data:JSON.stringify({id:'1',body:'hi'})});a.say('message',{data:JSON.stringify({id:'2',body:'bad'})});a.say('message',{data:'junk'})
 const answers=()=>a.sent.filter(t=>t!=='ping').map(t=>JSON.parse(t)).sort((x,y)=>x.id-y.id)
 await until(()=>answers().length===2,'answers');assert.deepEqual(answers(),[{id:'1',status:200,text:'got hi'},{id:'2',status:403,text:'got bad'}])
 // Silence means that the connection is gone, even when nothing says so.
 await until(()=>sockets.length===2,'a silent connection is replaced');assert.ok(a.sent.includes('ping')&&a.closed);assert.equal(c.url(),'')
 const b=sockets[1];b.say('open');const beat=setInterval(()=>b.say('message',{data:'pong'}),10);await wait(150);clearInterval(beat);assert.equal(sockets.length,2,'one that answers stays')
 b.say('close',{code:1006});await until(()=>sockets.length===3,'a closed connection is replaced')
 a.say('close',{});await wait(10);assert.equal(sockets.length,3,'an old connection no longer matters')
 c.stop();assert.ok(sockets[2].closed);sockets[2].say('close',{});await wait(30);assert.equal(sockets.length,3,'it stays off');buffet.close()}
// The command.
{const home=temp(), queue={id:'Queue',lines:[]}, panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['Queue',queue]]), hint=t=>{queue.status=t}
 let finish, asked=0;const before=sockets.length, setup=(_,old,{tell})=>{asked++;tell('Click Allow in the browser');return new Promise((done,fail)=>{finish={done,fail}})}
 const phones=newPhones({panels,board:newBoard(),forecast:newForecast(),engine:{lanes:()=>1},chief:{queue:[]},hint,fail:t=>{queue.failed=true;hint(t)}},{home,port:0,host:'127.0.0.1',submit:()=>{},setup,cloud:{open,pause:1},away:{program:()=>assert.fail('no tunnel')}})
 await phones.command('cloudflare');assert.equal(queue.status,'Click Allow in the browser');assert.ok(queue.help.flat().some(p=>p[0]==='Click Allow in the browser'))
 await phones.command('cloudflare');assert.equal(asked,1,'once at a time')
 finish.fail(Error('no'));await until(()=>/not set up: no/.test(queue.status),'it says why')
 await phones.command('cloudflare');finish.done(relay);await until(()=>sockets.length>before,'it connects');sockets.at(-1).say('open')
 assert.equal(queue.status,'Paired phones can connect from anywhere');assert.deepEqual(JSON.parse(readFileSync(home+'/phones.json')).relay,relay)
 await phones.command('wifi');assert.ok(sockets.at(-1).closed);assert.equal(phones.farPort(),undefined)
 await phones.command('anywhere');assert.equal(sockets.at(-1).to,'wss://buffet-0a0a0a0a.someone.workers.dev/computer');await phones.stop()}
