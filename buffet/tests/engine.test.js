import assert from 'node:assert/strict'
import {newBoard,addTask,findTask} from '../src/board.js'
import {newForecast,sample} from '../src/forecast.js'
import {newEngine,today} from '../src/engine.js'
import {allowed,newChief,parseCommands,snapshot} from '../src/chief.js'
import {newControl} from '../src/control.js'
import {addSub,message} from '../src/team.js'
import {liveRows,treeRows} from '../src/live.js'
import {size} from '../src/render.js'
const wait=async(ok,why)=>{for(let k=0;k<400;k++){if(ok())return;await new Promise(r=>setTimeout(r,5))}assert.fail(why)}
function setup(answer,config={}){
 const panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',model:'claude-sonnet-5-6',lines:[]}],['A1',{id:'A1',provider:'openai',model:'gpt-6.2-sol',quota:60,lines:[]}],['B1',{id:'B1',provider:'claude',model:'claude-opus-5-6',quota:70,lines:[]}],['Queue',{id:'Queue',lines:[]}]])
 addSub(panels,'B1','claude',undefined,{model:'claude-haiku-5-5'});addSub(panels,'A1','openai',undefined,{model:'gpt-6-luna'})
 const log=[], beeps=[], hints=[]
 // Stands in for jcode: `answer` returns the reply text, or a number to end with that code.
 const turn=async(p,text,{show}={})=>{
  if(show!==null)p.lines.push(show??text)
  log.push({id:p.id,text});p.started=Date.now();p.session??='s'
  await new Promise(r=>setTimeout(r,4));let stop;const stopped=new Promise(r=>{stop=()=>r(-1)});p.proc={kill:stop}
  const out=await Promise.race([Promise.resolve(answer(p,text,log)),stopped]);if(p.proc)p.proc=null
  p.today={day:today(),tasks:1,tokensIn:(p.today?.tokensIn??0)+1000,tokensOut:(p.today?.tokensOut??0)+100,ms:1}
  if(typeof out==='number')return out
  p.lines.push(out);return 0
 }
 const board=newBoard(), forecast=newForecast(), notify=t=>beeps.push(t)
 const engine=newEngine({panels,config,board,forecast,turn,notify})
 const app={panels,config,engine,board,forecast,notify,save(){},news:[],later(t){this.news.push(t)},hint:t=>{hints.push(t);return undefined},fail:t=>{hints.push('! '+t)},
  command:async line=>{const before=hints.length;await control.run(line,'Chief')?.value;const text=hints.slice(before).join(' ');return {text,failed:text.startsWith('! ')}}}
 const chief=app.chief=newChief(app), control=newControl(app)
 panels.get('Queue').app=app
 return {panels,log,beeps,hints,board,forecast,engine,app,chief,control,cmd:line=>control.run(line)?.value}
}
const plan=json=>'Splitting it.\n```tasks\n'+JSON.stringify(json)+'\n```'

// The Chief plans, Buffet hands small work to small models and large work to big ones, and the Chief hears the result.
let s=setup((p,text)=>p.chief?(/tasks you planned are over/.test(text)?'All good.':plan([{ref:'a',title:'Big one',task:'do it',size:'large',kind:'code'},{title:'Tiny',task:'t',size:'small',kind:'code'},{title:'Check',task:'c',size:'small',kind:'test',after:['a']}])):`did it as ${p.id}`)
await s.chief.tell('build x')
await wait(()=>s.log.filter(l=>l.id==='Chief').length===2&&!s.chief.panel.talking,'the Chief is told once')
const [e1,e2,e3]=s.board.tasks
assert.ok(['A1','B1'].includes(e1.agent),`large goes to a big model, not ${e1.agent}`)
assert.ok(['A1.1','B1.1'].includes(e2.agent),`small goes to a small model, not ${e2.agent}`)
assert.ok(e3.started>=e1.ended,'waits for the task it depends on')
assert.deepEqual(s.board.tasks.map(t=>t.status),['done','done','done'])
assert.match(s.log[0].text,/You are the Chief[\s\S]+Buffet right now[\s\S]+B1\.1: Haiku 5\.5[\s\S]+build x$/)
assert.match(s.log.at(-1).text,/did it as/)
assert.ok(!s.log.at(-1).text.includes('You are the Chief'),'setup is sent once')
assert.equal(s.forecast.history.length,3);assert.equal(s.beeps.length,1)
assert.ok(!s.chief.panel.lines.join('\n').includes('```'),'blocks do not show in the chat')

// "Switch E3 to A1, before E4": while running, the task stops and starts again on the new agent.
let hold=true
s=setup((p,text)=>p.chief?'```commands\n/move E1 A1\n/priority E1 1\n/remove B1.1\n```':hold&&p.id==='B1.1'?new Promise(()=>{}):'ok')
s.cmd('/task small @B1.1 first');s.cmd('/task small @A1 second')
await wait(()=>findTask(s.board,'E1').status==='running','starts')
assert.ok(s.panels.get('B1.1').task==='E1')
await s.chief.tell('switch priority E1 to agent A1')
await wait(()=>s.board.tasks.every(t=>t.status==='done'),'both finish')
const moved=findTask(s.board,'E1')
assert.equal(moved.agent,'A1');assert.equal(moved.priority,1);assert.ok(s.panels.has('B1.1'),'the Chief cannot delete agents')
assert.match(s.log.filter(l=>l.id==='Chief')[1].text,/only the user can run this/)

// Failing twice gives up, stopping pauses, and a limit is a hard stop.
s=setup(()=>1);s.cmd('/task small broken')
await wait(()=>findTask(s.board,'E1').status==='failed','gives up');assert.equal(s.log.length,2);assert.match(s.beeps[0],/E1 failed/)
s=setup(()=>new Promise(()=>{}));s.cmd('/task small @B1.1 slow');await wait(()=>s.panels.get('B1.1').proc,'runs')
s.cmd('/pause E1');await wait(()=>findTask(s.board,'E1').status==='paused','pauses')
s=setup(()=>'ok',{limits:{B1:500}});await message(s.panels,s.panels.get('B1'),'one',s.engine.send);await message(s.panels,s.panels.get('B1'),'two',s.engine.send)
assert.equal(s.log.length,1);assert.match(s.panels.get('B1').lines.join('\n'),/reached its limit of 500 tokens/)

// Only as many run at once as there are slots, and a paused board starts nothing.
let live=0,most=0
s=setup(async()=>{most=Math.max(most,++live);await new Promise(r=>setTimeout(r,10));live--;return 'ok'},{slots:2})
s.cmd('/pause');for(let k=0;k<5;k++)s.cmd(`/task small job ${k}`)
await new Promise(r=>setTimeout(r,20));assert.equal(s.log.length,0);s.cmd('/go')
await wait(()=>s.board.tasks.every(t=>t.status==='done'),'all run');assert.equal(most,2)

// Pooling moves an agent whose plan is nearly out, with the end of its chat, and only when it is on.
for(const pool of [false,true]){
 s=setup(()=>'ok',{pool});const now=Date.now(), at=now+3*3600000
 for(const k of [3,2,1,0]){sample(s.forecast,'openai',[{name:'7-day window',used:98,resetsAt:at}],now-k*300000);sample(s.forecast,'claude',[{name:'5-hour window',used:20,resetsAt:at}],now-k*300000)}
 const a1=s.panels.get('A1');a1.session='old';a1.lines.push('❯ hi','the plan is blue')
 await message(s.panels,a1,'go on',s.engine.send)
 assert.equal(a1.provider,pool?'claude':'openai')
 if(pool){assert.match(s.log[0].text,/taking over from Sol 6\.2[\s\S]+the plan is blue[\s\S]+go on$/);assert.match(a1.lines.join('\n'),/Pool: moved/)}
}

// A swarm brings its own agents and sends them home afterwards.
s=setup((p,text)=>p.chief?(/are over/.test(text)?'Done.':plan([1,2,3].map(n=>({title:`Part ${n}`,task:'x',size:'small'})))):new Promise(r=>setTimeout(()=>r('ok'),15)))
s.cmd('/swarm 3 test everything')
await wait(()=>s.panels.size>6,'recruits');const extra=[...s.panels.values()].filter(p=>p.temp)
assert.equal(extra.length,3);assert.ok(extra.every(p=>p.tucked&&p.parent))
await wait(()=>s.log.some(l=>/are over/.test(l.text)),'finishes')
assert.equal([...s.panels.values()].filter(p=>p.temp).length,0,'extra agents leave')

// Merging asks different models and shows one answer.
s=setup(p=>/judge/.test(p.id)?'Together: yes':`answer from ${p.id}`)
s.cmd('/merge is it good?');await wait(()=>s.chief.panel.lines.some(l=>/Together: yes/.test(l)),'merges')
assert.ok(new Set(s.log.map(l=>l.id)).size>=3);assert.equal(s.app.news.length,1);assert.equal(s.control.helpers.size,0)

assert.ok(allowed('/move E3 A1')&&allowed('/add sonnet B1'))
for(const no of ['/remove A1.1','/build x','/limit A1 off','/pool on','/addkey groq','/quit','/repo a/b','/undo 3','/moved','rm -rf','/add openrouter x'])assert.ok(!allowed(no),no)
assert.deepEqual(parseCommands('hi\n```commands\n/go\n/quit\n```').refused,['/quit'])
for(const bad of ['/task','/move E9 A1','/move E9','/priority','/swap','/swap E1','/drop E9','/slots 99','/slots','/limit','/limit A1 lots','/ask','/ask Z hi','/merge','/race','/swarm','/addkey nope','/loadteam x','/saveteam','/all','/retry','/pause E9','/go E9']){const n=s.hints.length;s.cmd(bad);assert.ok(s.hints.length>n&&s.hints.at(-1).startsWith('! '),`${bad}: ${s.hints.at(-1)}`)}
assert.equal(s.control.run('/nothing'),undefined);assert.equal(s.control.run('/constructor'),undefined)
assert.match(snapshot(s.app),/Tasks:\nnone/)
s.cmd('/task small @B1.1 a very long title that goes on and on for ever and ever so it has to be cut')
for(const tab of ['All','Tasks','Team','Usage','PRs','Log'])for(const w of [20,34,60,140]){
 s.panels.get('Queue').tab=tab
 for(const row of liveRows(s.panels,s.panels.get('Queue'),w,30).rows)assert.ok((row??[]).reduce((n,[t])=>n+size(t),0)<=w,`${tab} at ${w}: ${JSON.stringify(row)}`)
}
assert.match(treeRows(s.panels,60)[0].map(r=>r[0]).join(''),/^You ─► Chief Sonnet 5\.6/)
