// What only the newer app asks for: the team chat, no chat at all, the last words of every agent and one whole task.
// Older apps never ask for these, and they get what they always got.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {addTask,newBoard} from '../src/board.js'
import {learn,newForecast} from '../src/forecast.js'
import {newPhones,seal,unseal} from '../src/phone.js'
import {newRoom,post} from '../src/room.js'
import {closePanel} from '../src/team.js'
import {usageRows} from '../src/usage-view.js'
const pixel={id:'p1',name:'Pixel 9',key:Buffer.alloc(32,7).toString('base64'),added:1}
// Each window waits for the end of the process, and Node warns when more than ten do.
process.setMaxListeners(20)
const agent=(id,more)=>[id,{id,provider:'claude',lines:[],...more}]
// One Buffet window with a paired phone. look() and say() are the phone, and `sent` is what reached the prompt line.
async function buffet(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-app-')), sent=[], queue={id:'Queue',lines:[],status:'ready'}, room=newRoom(), board=newBoard(), forecast=newForecast(), hint=text=>{queue.status=text}
 fs.writeFileSync(path.join(home,'phones.json'),JSON.stringify({on:true,phones:[pixel]}))
 const panels=new Map([agent('Chief',{chief:true,lines:['❯ hello','Hi there']}),agent('A1'),agent('A1.1',{parent:'A1'}),['Queue',queue],['Chat',room]])
 const phones=newPhones({panels,board,forecast,engine:{lanes:()=>1},chief:{queue:[]},hint,fail:hint},{home,port:0,host:'127.0.0.1',submit:(line,{focus})=>{sent.push([focus,line]);hint(`did ${line}`)}})
 t.after(()=>phones.stop());await phones.resume()
 const key=Buffer.from(pixel.key,'base64');let session='', n=0
 async function ask(value){
  for(let go=0;go<2;go++){
   const box=seal(key,'ask|p1',{...value,session,n:++n}), res=await fetch(`http://127.0.0.1:${phones.port()}/buffet`,{method:'POST',body:JSON.stringify({id:'p1',box})})
   const out=unseal(key,`answer|p1|${box.slice(0,16)}`,(await res.json()).box)
   if(!out.again)return out
   session=out.session
  }
 }
 return {panels,room,board,forecast,sent,ask,look:(agent,more)=>ask({op:'state',agent,...more}),say:(agent,text)=>ask({op:'say',agent,text})}
}
test('a phone that shows no chat gets none, and one whose agent is gone gets the first agent',async t=>{
 const {look}=await buffet(t), none=await look(null)
 assert.equal(none.chat,null);assert.deepEqual(none.agents.map(a=>a.id),['Chief','A1','A1.1'])
 for(const id of ['Z9','Queue','chat','',undefined])assert.equal((await look(id)).chat.id,'Chief',`for ${id}`)
 const {talk,...rest}=(await look('A1')).chat;assert.deepEqual(rest,{id:'A1',from:0,lines:[],next:[],doing:''});assert.ok(talk)
})
test('the phone can tell where the lines of a long chat belong, and when it is another chat',async t=>{
 const {look,panels}=await buffet(t), a1=panels.get('A1'), chat=async()=>(await look('A1')).chat, line=k=>`line ${k}`
 a1.lines=Array.from({length:150},(_,k)=>line(k));const one=await chat();assert.deepEqual([one.from,one.lines[0]],[0,'line 0'])
 for(let k=150;k<190;k++)a1.lines.push(line(k))
 const two=await chat();assert.deepEqual([two.from,two.lines[0],two.lines.length],[40,'line 40',150]);assert.equal(two.talk,one.talk)
 // /new empties the panel, and /resume puts the old lines back as a new list.
 const before=a1.lines;a1.lines=[];const three=await chat();assert.deepEqual([three.from,three.lines],[0,[]]);assert.notEqual(three.talk,one.talk)
 a1.lines=[...before];const four=await chat();assert.equal(four.from,40);assert.ok(![one.talk,three.talk].includes(four.talk))
 assert.notEqual((await look('Chief')).chat.talk,four.talk)
})
test('every answer says in one line how the team chat stands',async t=>{
 const {look,room}=await buffet(t)
 assert.equal((await look('Chief')).room,null,'nobody has written yet')
 post(room,'You','Tabs\n or   spaces?');assert.deepEqual((await look('A1')).room,{id:'Chat',talking:false,speaker:'',last:'You: Tabs or spaces?',count:1})
 room.talking=true;room.speaker='A1.1';post(room,'A1','x'.repeat(200))
 assert.deepEqual((await look(null)).room,{id:'Chat',talking:true,speaker:'A1.1',last:'A1: '+'x'.repeat(156),count:2})
 post(room,'A1','x'.repeat(155)+'😀');assert.equal((await look(null)).room.last,'A1: '+'x'.repeat(155),'no half emoji')
})
test('the team chat opens like the chat of an agent, also before the first message and while its panel is closed',async t=>{
 const {look,panels,room}=await buffet(t), chat=async()=>(await look('Chat')).chat
 assert.deepEqual(await chat(),{id:'Chat',posts:[],next:[],doing:''})
 closePanel(panels,room);for(let k=0;k<101;k++)post(room,'A1',`post ${k}`,new Date(2026,0,2,9,5).getTime())
 const {posts}=await chat();assert.equal(posts.length,100);assert.deepEqual(posts[0],{from:'A1',text:'post 1',t:'09:05'})
 post(room,'You','y'.repeat(7000));assert.equal((await chat()).posts.at(-1).text,'y'.repeat(6000)+'\n(cut short)')
 room.talking=true;assert.equal((await chat()).doing,'talking');room.speaker='A1';assert.equal((await chat()).doing,'A1 is writing')
 for(const id of ['Chief','A1','A1.1'])closePanel(panels,panels.get(id))
 assert.equal((await chat()).id,'Chat');assert.equal((await look('Chief')).chat,null)
})
test('a message to the team chat goes there, and /stop there never stops an agent',async t=>{
 const {say,sent,panels,room}=await buffet(t)
 assert.deepEqual(await say('Chat',' Tabs or spaces? '),{hint:'did Tabs or spaces?',failed:false})
 closePanel(panels,room);for(const text of ['also closed','/STOP ','/pause E1'])await say('Chat',text)
 assert.deepEqual(sent.splice(0),[['Chat','Tabs or spaces?'],['Chat','also closed'],['Chief','/stop Chat'],['Chief','/pause E1']])
 await say('A1','/stop');assert.deepEqual(sent.pop(),['A1','/stop'],'the chat of an agent is as before')
 assert.equal((await say('Chat','/chat')).hint,'/chat only works on the computer');assert.equal((await say('Queue','hi')).hint,'Queue is not open any more')
 closePanel(panels,panels.get('Chief'));assert.deepEqual(await say('Chief','hi'),{hint:'Chief is not open any more',failed:true})
 await say('Chat','/go');assert.deepEqual(sent.splice(0),[['A1','/go']],'the first one that is open')
 closePanel(panels,panels.get('A1'));for(const text of ['hi','/stop','/go'])assert.deepEqual(await say('Chat',text),{hint:'Every agent is closed',failed:true})
 assert.deepEqual(sent,[])
})
test('a phone can bring agents back when this one or all of them are closed',async t=>{
 const {ask,say,sent,panels}=await buffet(t)
 closePanel(panels,panels.get('A1'));await say('A1','/open A1');await say('Chief','/open A1');assert.deepEqual(sent.splice(0).map(s=>s[1]),['/open A1','/open A1'])
 closePanel(panels,panels.get('Chief'))
 for(const id of ['Chief','A1','Z9','Chat',null,undefined])assert.deepEqual(await say(id,'/OPEN all'),{hint:'did /open all',failed:false},`from ${id}`)
 assert.equal(sent.splice(0).length,6)
 assert.deepEqual((await ask({op:'suggest',agent:'Chief',text:'/open '})).list.map(c=>[c.name,c.run]),['Chief','A1','A1.1','all'].map(id=>[`/open ${id}`,true]))
 // Nothing else starts work with an agent that is closed.
 for(const id of ['Chief','A1','Chat'])for(const text of ['/opener','/go','open A1','/close A1'])assert.equal((await say(id,text)).failed,true,`${id} ${text}`)
 assert.deepEqual(sent,[])
})
test('the map says where every agent works and what was said last',async t=>{
 const {look,panels}=await buffet(t), map=async()=>(await look(null,{view:'Map'})).view.agents, a1=panels.get('A1')
 assert.deepEqual((await map()).map(a=>[a.id,a.folder,a.last]),[['Chief','shared','Hi there'],['A1','shared',''],['A1.1','own','']])
 a1.folder='own';panels.get('A1.1').folder='shared';assert.deepEqual((await map()).map(a=>a.folder),['shared','own','shared'])
 for(const [last,...lines] of [
  ['Done','Done','⚙ bash','→ A1.1 Tests','← A1.1 reported back','',' \n'],
  ['❯ Fix it','Done','❯ Fix it\nand test it'],['✗ bash failed','Done','✗ bash failed'],['■ stopped','Done','■ stopped'],
  ['Two things:','❯ Go','\n\nTwo   things:\n- one\n- two'],['const a=1','```js\nconst a=1\n```\nThat is it'],['Done','Done','\n```js\n'],
  // An answer may begin with an arrow. Buffet's own are one line.
  ['→ First this','→ First this\n→ then that'],
  ['z'.repeat(160),'z'.repeat(300)],['✗ '+'z'.repeat(158),'✗ '+'z'.repeat(300)],['','Done',...Array(5000).fill('⚙ bash')]
 ]){a1.lines=lines;assert.equal((await map())[1].last,last)}
})
test('the phone can open one task',async t=>{
 const {look,board}=await buffet(t), tasks=async only=>(await look('Chief',{view:'Tasks',only})).view, waits={E3:['E2']}
 addTask(board,{title:'Fix login',text:'a'.repeat(5000),size:'large',kind:'code'});addTask(board,{title:'Test it',text:'Run all tests',kind:'test',after:['E1'],swarm:'G1'});addTask(board,{title:'Ship it',after:['E2']})
 Object.assign(board.tasks[0],{status:'done',agent:'A1',why:'free and strong',result:'b'.repeat(5000),started:1e12,ended:1e12+240000,steps:{done:3,total:3}})
 Object.assign(board.tasks[1],{status:'running',agent:'A1.1',note:'npm test',started:1e12,ended:undefined,steps:{done:1,total:4}})
 assert.deepEqual(await tasks('E1'),{name:'Tasks',waits,task:{id:'E1',text:'a'.repeat(4000),result:'b'.repeat(4000),why:'free and strong',note:'',size:'large',kind:'code',after:[],swarm:'',steps:{done:3,total:3},took:'4m'}})
 assert.deepEqual((await tasks('E2')).task,{id:'E2',text:'Run all tests',result:'',why:'',note:'npm test',size:'medium',kind:'test',after:['E1'],swarm:'G1',steps:{done:1,total:4},took:''})
 assert.equal((await tasks('E3')).task.steps,null)
 // An older app sends the agent of its graphs along.
 for(const only of ['E9','A1','',undefined])assert.deepEqual(await tasks(only),{name:'Tasks',waits},`for ${only}`)
})
test('a guess that was far off is not a number with four digits',async t=>{
 const {look,board,forecast}=await buffet(t), says=async()=>[(await look(null,{view:'Usage'})).view.guess,usageRows({state:forecast,board,slots:1},100).flat().map(p=>p[0]).find(s=>s.startsWith('Guesses'))]
 // One second of work that was guessed at a minute.
 const three=guess=>{forecast.history=[];for(let k=0;k<3;k++)learn(forecast,{size:'small',ms:1000,guess,ok:true})}
 three(65250);assert.deepEqual(await says(),['Guesses are usually more than 100% off','Guesses are usually more than 100% off, from the last 3 tasks'])
 three(2000);assert.deepEqual(await says(),['Guesses are usually 100% off','Guesses are usually 100% off, from the last 3 tasks'])
})
test('an older app gets the same as before, with only the new names added',async t=>{
 const {look,board,room}=await buffet(t), names=(o,...fresh)=>Object.keys(o).filter(k=>!fresh.includes(k)).join(' ')
 addTask(board,{title:'Fix login'});post(room,'You','hi')
 const old=await look('Chief',{range:'',only:'A1',have:null})
 assert.equal(names(old,'room','alerts'),'views away project hint paused progress agents tasks chat mark')
 assert.equal(names(old.agents[0]),'id chief parent provider plan model job busy task quota effort');assert.equal(names(old.tasks[0]),'id title status agent priority note pct')
 assert.equal(names(old.chat,'talk','from'),'id lines next doing');assert.deepEqual(old.chat.lines,['❯ hello','Hi there'])
 const {view}=await look('Chief',{view:'Map'});assert.equal(names(view),'name agents');assert.equal(names(view.agents[0],'folder','last'),'id text time active warn effort speed link')
})
test('an answer is not sent twice, and news in the team chat is a new one',async t=>{
 const {look,room}=await buffet(t)
 for(const id of ['Chief',null,'Chat']){
  const {mark}=await look(id);assert.deepEqual(await look(id,{have:mark}),{same:true})
  post(room,'A1','news');assert.equal((await look(id,{have:mark})).room.last,'A1: news')
 }
})
test('the phone counts every task on the board, like the list under it',async t=>{
 const {board,look}=await buffet(t), progress=async()=>{const {done,total,pct}=(await look(null)).progress;return [done,total,pct]}
 for(const title of ['one','two','three'])Object.assign(addTask(board,{title}),{status:'done',started:1,ended:2})
 // This one starts a new job, and the three before it are still in the list.
 addTask(board,{title:'four'});assert.deepEqual(await progress(),[3,4,75])
})
test('an answer that begins with a sign of Buffet is not taken for one of its lines in the list of agents',async t=>{
 const {panels,look}=await buffet(t), last=async()=>(await look(null,{view:'Map'})).view.agents.find(a=>a.id==='A1').last
 for(const [line,shown] of [[' ❯ npm test runs them',' ❯ npm test runs them'],['❯ run them','❯ run them'],['  All green','All green'],['✗ bash failed','✗ bash failed'],['```\n✗ 2 tests failed\n```',' ✗ 2 tests failed']]){panels.get('A1').lines=[line];assert.equal(await last(),shown)}
})
test('a task that needs someone is on the phone however many were done after it, and 100% means that nothing is left',async t=>{
 const {board,look}=await buffet(t)
 Object.assign(addTask(board,{title:'broken'}),{status:'failed',started:1,ended:2});for(let k=0;k<70;k++)Object.assign(addTask(board,{title:`done ${k}`}),{status:'done',started:1,ended:2})
 addTask(board,{title:'next'});const {tasks,progress}=await look(null);assert.deepEqual([tasks.length,tasks[0].id,tasks[0].status,tasks.at(-1).id],[61,'E1','failed','E72']);assert.deepEqual([progress.done,progress.total,progress.pct],[70,72,97])
})
