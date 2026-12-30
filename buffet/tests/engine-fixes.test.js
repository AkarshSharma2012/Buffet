// Bugs that only show over time: an agent that stops slowly, a swarm that ends, Buffet closing in the middle.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {EventEmitter} from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {findTask,newBoard,parsePlan} from '../src/board.js'
import {chat,parseEvent} from '../src/chat.js'
import {nameOf,openChats} from '../src/chats.js'
import {newChief} from '../src/chief.js'
import {saveMerged} from '../src/config.js'
import {newControl} from '../src/control.js'
import {rememberReview,resumeReviews} from '../src/dispatch.js'
import {newEngine} from '../src/engine.js'
import {useFolders,work} from '../src/folders.js'
import {newForecast,sample} from '../src/forecast.js'
import {drain} from '../src/queue.js'
import {discuss,members,newRoom,post,stopRoom} from '../src/room.js'
import {addSub,message,said,stopAgent} from '../src/team.js'
const nap=ms=>new Promise(r=>setTimeout(r,ms)), never=()=>new Promise(()=>{}), temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'buffet-engine-'))
const wait=async(ok,why)=>{for(const end=Date.now()+15000;Date.now()<end;await nap(5))if(ok())return;assert.fail(why)}
const plan=tasks=>'Splitting it.\n```tasks\n'+JSON.stringify(tasks)+'\n```', over=/tasks you planned are over/
// Stands in for jcode: `answer` returns the reply, or a number to end with that code. A stop takes `slow` ms, and `after` runs when a turn is over.
function setup(answer,{config={},slow=0,folders=false,after=()=>{},turn}={}){
 const panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',model:'claude-sonnet-5-6',lines:[]}],['A1',{id:'A1',provider:'openai',model:'gpt-6.2-sol',quota:60,lines:[]}],['B1',{id:'B1',provider:'claude',model:'claude-opus-5-6',quota:70,lines:[]}],['Queue',{id:'Queue',lines:[]}]])
 addSub(panels,'B1','claude',undefined,{model:'claude-haiku-5-5'});addSub(panels,'A1','openai',undefined,{model:'gpt-6-luna'});panels.set('Chat',newRoom())
 const log=[], beeps=[]
 const send=async(p,text,{show=`❯ ${text}`,cwd}={})=>{
  if(show!==null)p.lines.push(show)
  log.push({id:p.id,text});p.session??=`s-${p.id}`
  let stop;const stopped=new Promise(r=>{stop=()=>setTimeout(()=>r(-1),slow)}), proc=p.proc={kill:()=>stop()}
  const out=await Promise.race([Promise.resolve().then(()=>answer(p,text,cwd)),stopped])
  if(p.proc!==proc)return -1
  p.proc=null;if(typeof out!=='number')p.lines.push(out)
  await after(p);return typeof out==='number'?out:0
 }
 const board=newBoard(), forecast=newForecast(), notify=t=>{beeps.push(t)}
 const engine=newEngine({panels,config,board,forecast,notify,turn:turn??(folders?(p,text,o)=>work(p,text,{...o,send}):send)})
 const app={panels,config,engine,board,forecast,notify,save(){},news:[],later(){},hint(){},fail(){},command:async()=>({text:'',failed:false})}
 const chief=app.chief=newChief(app), control=newControl(app)
 return {panels,log,beeps,board,forecast,engine,chief,config,p:id=>panels.get(id),t:id=>findTask(board,id),cmd:line=>{control.run(line)}}
}
// A small git project, and Buffet's folders for it.
async function inProject(job){
 const box=temp(), main=path.join(box,'proj'), home=path.join(box,'home'), git=(...a)=>execFileSync('git',['-C',main,'-c','user.name=T','-c','user.email=t@localhost',...a],{stdio:'ignore'})
 fs.mkdirSync(main);fs.mkdirSync(home);git('init','-q');git('config','core.autocrlf','input');fs.writeFileSync(path.join(main,'a.txt'),'1\n');git('add','-A');git('commit','-qm','one');useFolders(home,main)
 try{await job()}finally{useFolders()}
}
// A small GitHub. It refuses to update a branch that already has everything from main, as the real one does.
function hub(prs,main='a'){
 const merged=[], open=({n,sha='s',base='a',file='x.js',text='1',state='open'})=>({n,sha,base,file,text,state}), all=new Map(prs.map(o=>[String(o.n),open(o)]))
 const api=async p=>{
  const [,n,what]=/^pulls\/(\d+)(?:\/(.+))?$/.exec(p)??[], pr=all.get(n)
  if(p==='git/ref/heads/main')return {object:{sha:main}}
  if(p.startsWith('git/blobs/'))return {content:Buffer.from(all.get(p.slice(10)).text).toString('base64')}
  if(pr&&!what)return {state:pr.state,head:{sha:pr.sha,ref:'b'},base:{ref:'main',sha:pr.base},changed_files:1}
  if(what==='files')return [{filename:pr.file,sha:n}]
  if(what==='update-branch'){assert.notEqual(pr.base,main,'There are no new commits on the base branch');pr.base=main;pr.sha+='+'}
  if(what==='merge'){pr.state='closed';merged.push(+n);return {merged:true,sha:'m'}}
  return p.startsWith('compare/')?{behind_by:0}:{}
 }
 return {g:{api,ci:async()=>'passed'},merged,jobs:agent=>prs.map(({n})=>({pr:n,agent,title:'t',branch:'b',sha:'s',base:'a',file:'x.js',before:'',text:'1'}))}
}
// Waits 1.5 seconds for GitHub to update a branch, so it runs next to the other tests.
async function resumed(prs,main,early){
 const [a1,b1]=[['A1','openai'],['B1','claude']].map(([id,provider])=>({id,provider,left:30,lines:[]})), queue={id:'Queue',lines:[],waiting:new Map()}, home=temp()
 const panels=new Map([a1,b1,queue].map(p=>[p.id,p])), config={repo:'o/r',accounts:[a1,b1],limit:3,reviewers:2,budget:9}, budget={left:9}, {g,merged,jobs}=hub(prs,main)
 for(const job of jobs(a1))rememberReview(queue,job,budget,config.repo)
 // `early` stops while GitHub is still at it, and not in the second review.
 let asked=0, stop, soon=early
 const api=async p=>{const out=await g.api(p);if(soon&&/update-branch/.test(p)){soon=false;setTimeout(()=>stop.abort(),20)}return out}
 const reviews=()=>{
  stop=new AbortController();const ask=async()=>{if(++asked===2&&main!=='a'&&!early)stop.abort();return {approve:true,reason:'fine'}}
  return resumeReviews({config,panels,signal:stop.signal,finish:ctx=>drain({...ctx,g:{...g,api},ask},home)})
 }
 await assert.rejects(reviews());await reviews();assert.deepEqual(merged,[15])
}
const reviewed=Promise.all([resumed([{n:12,state:'closed'},{n:15}],'a'),resumed([{n:15}],'moved'),resumed([{n:15}],'moved',true)]);reviewed.catch(()=>{})

test('an extra agent that just got another task is not deleted when its swarm ends',async()=>{
 const s=setup(async(p,text)=>p.chief?(over.test(text)?'Good.':plan([1,2,3].map(n=>({title:`Part ${n}`,task:'x',size:'small'})))):(await nap(20),s.panels.get(p.id)===p?'fixed':'my folder is gone'))
 for(const id of ['A1.1','B1.1'])s.engine.forget(id) // so the small task fits an extra agent best
 s.cmd('/pause');s.cmd('/swarm 3 build it');await wait(()=>s.board.tasks.length===3&&!s.chief.panel.talking,'plans')
 for(const t of s.board.tasks)t.status='done' // as it was saved when Buffet closed
 s.cmd('/task small Fix the typo');s.cmd('/go');await wait(()=>s.t('E4').status==='done','ends')
 assert.equal(s.t('E4').result,'fixed')
})
test('an orchestrator can hand out a task with a code block in it',async()=>{
 const task='Add this:\n```bash\nnpm install\n```\nThen check it.'
 const s=setup((p,text)=>p.id==='B1.1'?'did it':/Reports from your sub agents/.test(text)?'All done.':'Over to B1.1.\n```delegate\n'+JSON.stringify([{to:'B1.1',label:'Readme',task}])+'\n```')
 await message(s.panels,s.p('B1'),'update the readme',s.engine.send)
 assert.ok(s.log.find(l=>l.id==='B1.1')?.text.endsWith(task),'the whole task arrives')
 assert.deepEqual(s.p('B1').lines,['❯ update the readme','Over to B1.1.','→ B1.1 Readme','← B1.1 reported back','All done.'])
})
test('words behind the end of a block do not lose the work in it',async()=>{
 for(const end of ['\n```\n',"``` I'll wait for the report.",'\n``` Then I check it.','```.']){
  const s=setup((p,text)=>p.id==='B1.1'?'did it':/Reports from your sub agents/.test(text)?'All done.':'Over.\n```delegate\n[{"to":"B1.1","task":"Return ```json\\n{\\"a\\":1}``` only"}]'+end)
  await message(s.panels,s.p('B1'),'go',s.engine.send);assert.ok(s.log.find(l=>l.id==='B1.1')?.text.endsWith('Return ```json\n{"a":1}``` only'),end)
  assert.equal(parsePlan('Plan:\n```tasks\n[{"title":"One","task":"Do it"}]'+end).items.length,1,end)
 }
 // One without an end is not dropped in silence.
 const s=setup((p,text)=>/had no end/.test(text)?'Again then.':'Over.\n```delegate\n[{"to":"B1.1","task":"half');await message(s.panels,s.p('B1'),'go',s.engine.send);assert.equal(s.p('B1').lines.at(-1),'Again then.')
})
test('two tasks that swap agents both go on, although each agent holds files of the other task',()=>inProject(async()=>{
 let slow=true;const s=setup(async(p,text,cwd)=>{fs.writeFileSync(path.join(cwd,`${p.task}-${p.id}.txt`),'x');if(slow)await never();return 'ok'},{folders:true})
 s.cmd('/task small @B1.1 one');s.cmd('/task small @A1.1 two');await wait(()=>s.log.length===2,'both run')
 slow=false;s.cmd('/swap E1 E2');await wait(()=>{s.engine.pump();return s.board.tasks.every(t=>t.status==='done')},'both end')
 assert.deepEqual(s.board.tasks.map(t=>t.agent),['A1.1','B1.1'])
}))
test('a failed task says why it failed, not which step the agent was at',async()=>{
 const s=setup(p=>{p.onTool('todo',JSON.stringify({todos:[{content:'Write the tests',status:'in_progress'}]}));p.lines.push('✗ Your usage limit was reached');return 1})
 s.cmd('/task small @B1.1 Add tests');await wait(()=>s.t('E1').status==='failed','fails')
 assert.equal(s.t('E1').note,'Your usage limit was reached')
})
test('stopping the team chat keeps the message that waits for the agent who speaks',async()=>{
 const s=setup((p,text)=>/^\[Team chat in Buffet/.test(text)?never():'on it'), b1=s.p('B1'), room=s.p('Chat')
 discuss(s.panels,room,'@B1 which database?',s.engine.send);await wait(()=>b1.proc,'speaks')
 message(s.panels,b1,'fix the login page',s.engine.send);stopRoom(s.panels,room);await wait(()=>!b1.tasked&&!b1.talking,'is free')
 assert.deepEqual(b1.lines.slice(-2),['❯ fix the login page','on it'])
})
test('a failed task that is moved to another agent starts again there',async()=>{
 const s=setup(p=>p.id==='B1.1'?1:'ok');s.cmd('/task small @B1.1 job');await wait(()=>s.t('E1').status==='failed','fails')
 s.cmd('/move E1 A1');assert.equal(s.t('E1').status,'running')
 await wait(()=>s.t('E1').status==='done','ends');assert.equal(s.t('E1').agent,'A1')
})
test('a pause or a move still counts when Buffet closes before the agent has stopped',async()=>{
 for(const [line,...then] of [['/pause E1','paused','B1.1'],['/move E1 A1','waiting','A1'],['/move E1 auto','waiting',undefined]]){
  const s=setup(never,{slow:50});s.cmd('/task small @B1.1 job');await wait(()=>s.p('B1.1').proc,'runs');s.cmd(line)
  const {status,agent}=newBoard(JSON.parse(JSON.stringify(s.board))).tasks[0];assert.deepEqual([status,agent],then,line)
 }
})
test('a goal that goes on after /drop or /retry is reported when it ends',async()=>{
 for(const [line,ends] of [['/drop E1',1],['/retry E1',2]]){
  let broken=true;const s=setup(p=>p.chief?'Noted.':broken?1:'ok'), beeps=text=>s.beeps.filter(b=>b===text).length
  s.engine.plan([{title:'First goal',task:'x'}]);s.engine.plan([{title:'Second goal',task:'y',after:['E1']}]);s.engine.pump()
  await wait(()=>beeps('0 of 1 tasks finished')===2,'both are over');broken=false;s.cmd(line)
  await wait(()=>s.t('E2').status==='done'&&s.t('E2').told,'goes on');assert.equal(beeps('1 of 1 tasks finished'),ends,line)
 }
})
test('stopping an agent while its files are copied starts no new turn',async()=>{
 for(const out of ['ok',1]){ // files that clash, and a turn that failed
  let copied;const s=setup(()=>out,{after:p=>copied?0:new Promise(r=>{copied=()=>{p.waiting=1;r()}})})
  s.cmd('/task small job');await wait(()=>copied,'copies');const p=s.p(s.t('E1').agent);assert.ok(stopAgent(s.panels,p));copied()
  await wait(()=>!p.tasked,'ends');assert.equal(s.log.length,1);assert.equal(s.t('E1').status,'paused')
 }
 // The same in the turn that sorts out a clash.
 for(const out of ['ok',1]){
  let turns=0, copied;const s=setup(()=>++turns===2?out:'ok',{after:p=>{p.waiting=turns<3;if(turns===2)return new Promise(r=>{copied=r})}})
  s.cmd('/task small job');await wait(()=>copied,'copies');const p=s.p(s.t('E1').agent);stopAgent(s.panels,p);copied()
  await wait(()=>!p.tasked,'ends');assert.deepEqual([s.log.length,s.t('E1').status],[2,'paused'])
 }
})
test('an orchestrator that moves to the other plan between two rounds still knows its team',async()=>{
 const fill=used=>{const now=Date.now();s.forecast.samples={claude:[],openai:[]};for(const k of [3,2,1,0])for(const [name,n] of [['claude',used],['openai',10]])sample(s.forecast,name,[{name:'5-hour window',used:n,resetsAt:now+3*3600000}],now-k*300000)}
 let first=true;const s=setup(p=>{
  if(p.id==='B1.1')fill(99) // Claude runs out while the sub agent works
  if(p.id!=='B1'||!first)return 'ok'
  first=false;return 'On it.\n```delegate\n[{"to":"B1.1","task":"write the tests"}]\n```'
 },{config:{pool:true}})
 fill(20);await message(s.panels,s.p('B1'),'build it',s.engine.send);assert.equal(s.p('B1').provider,'openai')
 assert.match(s.log.at(-1).text,/You are B1, an orchestrator[\s\S]+- B1\.1/)
})
test('a review gets no task from the board and leaves the saved chat of its reviewer alone',async()=>{
 const home=temp(), s=setup(never,{config:{repo:'o/r',reviewers:1,limit:3}}), a1=s.p('A1'), b1=s.p('B1'), {g,jobs}=hub([{n:12}]);let verdict
 for(const id of ['A1.1','B1.1'])s.engine.forget(id)
 Object.assign(a1,{left:9});Object.assign(b1,{left:9,session:'s-B1',lines:['❯ remember the plan','noted']})
 const review=drain({g,agents:[a1,b1],jobs:jobs(a1),ask:()=>new Promise(r=>{verdict=()=>r({approve:true,reason:'fine'})}),panels:s.panels,config:s.config},home)
 await wait(()=>verdict,'reviews');a1.talking=b1.talking=true;s.cmd('/task large Fix the login')
 assert.equal(s.t('E1').status,'waiting','both agents are busy, and the review is not a third one')
 openChats(home,home,path.join(home,'none')).save(s.panels)
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home,'chats','s-B1.json'),'utf8')).lines,['❯ remember the plan','noted'])
 // Its panel hires nobody and takes no messages, because it goes when the review ends.
 const hired=s.engine.recruit('G1',[{priority:1,size:'small'}],3);assert.deepEqual(hired.map(id=>s.p(id).parent).filter(id=>!['A1','B1'].includes(id)),[]);assert.equal(hired.length,3)
 s.cmd('/ask R12 Is this safe?');s.cmd('/all Stop using tabs');assert.equal(s.p('R12').queued,undefined);assert.deepEqual(['A1','B1'].map(id=>s.p(id).queued?.length),[1,1])
 assert.deepEqual(members(s.panels).filter(p=>p.id==='R12'),[])
 verdict();await review;assert.ok(!s.panels.has('R12'))
})
test('/reviews goes on after a pull request was closed by hand, and after a stop in the second review',()=>reviewed)
test('a reply that starts with an arrow or a cross still counts',async()=>{
 const s=setup((p,text)=>p.chief?(over.test(text)?'Noted.':'→ One small step.\n'+plan([{title:'Run the tests',task:'x'}])):'✗ 2 tests still fail:\n- login\n- save')
 await s.chief.tell('test it');assert.equal(s.board.tasks.length,1,'the plan is carried out')
 await wait(()=>s.t('E1').status==='done','ends');assert.match(s.t('E1').result,/^✗ 2 tests still fail:\n- login/)
 // In one line it looks like one of Buffet's own, so it gets a space in front. Those stay as they are.
 for(const say of ['✗ The login test still fails','→ Moved to auth.js','■ Nothing to change'])for(const type of ['text_delta','text_replace']){
  const p={id:'B1',lines:['❯ go']};for(const event of [{type:'tool_start',name:'bash'},{type:'tool_done',name:'bash',error:'x'},{type,text:say},{type:'text_delta',text:' now'}])parseEvent(p,JSON.stringify(event))
  assert.deepEqual(p.lines,['❯ go','⚙ bash','✗ bash failed',` ${say} now`]);assert.equal(said(p.lines),`${say} now`)
 }
 const home=temp(), old='session_fox_1798323740251_a', a1=s.p('A1');fs.mkdirSync(path.join(home,'chats'))
 fs.writeFileSync(path.join(home,'chats',`${old}.json`),JSON.stringify({session:old,agent:'C1',provider:'openai',project:home,title:'plan',updated:1,lines:['❯ test it','✗ bash failed','✗ 2 tests still fail:\n- login']}))
 openChats(home,home,path.join(home,'none')).resume(a1,nameOf(old));assert.match(a1.carry,/2 tests still fail/);assert.doesNotMatch(a1.carry,/bash failed/)
})
test('a task starts by itself once /drop has freed its agent',()=>inProject(async()=>{
 const s=setup(async(p,text,cwd)=>{if(/first/.test(text)){fs.writeFileSync(path.join(cwd,'x.txt'),'half');await never()}return 'ok'},{folders:true})
 s.cmd('/task small @B1.1 first');await wait(()=>s.p('B1.1').proc,'runs');s.cmd('/pause E1');await wait(()=>s.t('E1').status==='paused','pauses')
 s.cmd('/task small @B1.1 second');s.cmd('/drop E1');await wait(()=>s.t('E2').status==='done','starts without another command')
}))
test('a pause or a restart is not a failed try',async()=>{
 let hang=true;const s=setup(()=>hang?never():1);s.cmd('/task small job');await wait(()=>s.log.length===1,'runs')
 s.cmd('/pause E1');await wait(()=>s.t('E1').status==='paused','pauses');hang=false;s.cmd('/go E1')
 await wait(()=>s.t('E1').status==='failed','gives up');assert.equal(s.log.length,3,'after two real failures')
 assert.equal(newBoard({tasks:[{id:'E1',title:'job',status:'running',tries:2}]}).tasks[0].tries,1)
})
test('a window that is open since yesterday does not reset what an agent used today',()=>{
 const file=path.join(temp(),'config.json'), old='2026-12-29', day='2026-12-30', was={today:{A1:{day:old,tokensIn:5},B1:{day:old,tokensIn:1}}}
 fs.writeFileSync(file,JSON.stringify(was))
 for(const now of [{A1:{day,tokensIn:900}},{B1:{day,tokensIn:3}}])saveMerged(file,was,{today:{...was.today,...now}}) // one window after the other
 assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).today,{A1:{day,tokensIn:900},B1:{day,tokensIn:3}})
 // A day that was written while the clock was ahead does not stop the count until that day comes.
 const ahead={today:{A1:{day:'9999-01-01',tokensIn:5}}};fs.writeFileSync(file,JSON.stringify(ahead));saveMerged(file,ahead,{today:{A1:{day,tokensIn:900}}});assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')).today,{A1:{day,tokensIn:900}})
})
test('news from the team chat comes again after a turn that failed',async()=>{
 let fail=true;const s=setup(()=>fail?1:'ok');post(s.p('Chat'),'You','Use port 3000')
 for(const text of ['start the server','try again']){await message(s.panels,s.p('B1'),text,s.engine.send);assert.match(s.log.at(-1).text,/You: Use port 3000/,text);fail=false}
 // The same for a sub agent, whose turn comes from its orchestrator.
 let turns=0;const r=setup((p,text)=>p.id==='B1.1'?++turns>1?'ok':1:turns<2?'```delegate\n[{"to":"B1.1","task":"start it"}]\n```':'done');post(r.p('Chat'),'You','Use port 3000')
 await message(r.panels,r.p('B1'),'go',r.engine.send);assert.deepEqual(r.log.filter(l=>l.id==='B1.1').map(l=>/You: Use port 3000/.test(l.text)),[true,true])
})
test('two quick messages in the team chat both get an answer',async()=>{
 let go;const s=setup(async(p,text)=>{if(!go)await new Promise(r=>{go=r});return /which/.test(text)?'8080':'PASS'}), room=s.p('Chat')
 const talk=discuss(s.panels,room,'@B1 hello',s.engine.send);await wait(()=>go,'speaks')
 for(const text of ['@A1 which port?','@B1 which colour?'])discuss(s.panels,room,text,s.engine.send)
 go();await talk;assert.deepEqual([...new Set(room.posts.map(p=>p.from))].sort(),['A1','B1','You'])
})
test('an older chat opened with /resume is still there when the first turn ends too early',async()=>{
 const home=temp(), name='session_fox_1798323740251_a', sent=[];let early=true
 fs.mkdirSync(path.join(home,'chats'));fs.writeFileSync(path.join(home,'chats',`${name}.json`),JSON.stringify({session:name,agent:'C1',provider:'openai',project:home,title:'plan',updated:1,lines:['❯ which colour?','The plan is blue.']}))
 // jcode that ends before it has named its session, such as when nobody is logged in.
 const spawnFn=(bin,args)=>{
  const proc=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){}});sent.push(args.at(-1))
  setImmediate(()=>{if(!early)proc.stdout.emit('data','{"type":"start","session_id":"s1"}\n');proc.emit('close',early?1:0)});return proc
 }
 const s=setup(null,{turn:(p,text,o)=>chat(p,text,{...o,spawnFn})}), a1=s.p('A1');openChats(home,home,path.join(home,'none')).resume(a1,nameOf(name))
 await message(s.panels,a1,'go on',s.engine.send);early=false;await message(s.panels,a1,'what was the plan?',s.engine.send);assert.match(sent[1],/The plan is blue\./)
})
test('a task that is moved away and straight back stays with its agent',async()=>{
 let hang=true;const s=setup(()=>hang?never():'ok',{slow:30});s.cmd('/task small @B1.1 job');await wait(()=>s.p('B1.1').proc,'runs')
 hang=false;s.cmd('/move E1 A1.1');s.cmd('/move E1 B1.1');await wait(()=>s.t('E1').status==='done','ends');assert.equal(s.t('E1').agent,'B1.1')
})
test('a task does not say that it comes after one that has failed',async()=>{
 const s=setup(()=>1,{after:p=>{p.waiting=1}});s.cmd('/task small @B1.1 first');await wait(()=>s.t('E1').status==='failed'&&!s.p('B1.1').tasked,'fails')
 s.cmd('/task small @B1.1 second');assert.equal(s.t('E2').note,'needs /bring B1.1')
})
test('a plan where every step names all earlier ones does not freeze the screen',()=>{
 const s=setup(never), steps=[...Array(26).keys()];s.engine.plan(steps.map(k=>({ref:`s${k}`,title:`Step ${k}`,task:'x',after:steps.slice(0,k).map(n=>`s${n}`)})));s.engine.pump()
 s.engine.plan([{title:'Next goal',task:'y',after:['E26']}]);const at=performance.now();s.engine.pump();assert.ok(performance.now()-at<500)
})
test('jcode that ends with code 2 has failed. To Buffet that number means the limit for the day',async()=>{
 const p={id:'B1',provider:'claude',model:'claude-opus-5-6',lines:[]}, ends=async code=>{const proc=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){}}), over=chat(p,'hi',{spawnFn:()=>proc,cwd:'.'});await nap(5);proc.emit('close',code);return over}
 assert.equal(await ends(2),1)
 // Something else ended it halfway, so there is no code. That is no answer either.
 assert.equal(await ends(null),1);assert.match(p.lines.at(-1),/^✗ /);assert.equal(await ends(0),0)
 // The board gives up after a few tries instead of starting it forever.
 let turns=0;const s=setup(()=>{turns++;return 1});s.engine.plan([{title:'tidy',task:'x'}]);s.engine.pump();await wait(()=>{s.engine.pump();return s.t('E1').status==='failed'},'it never gave up');assert.ok(turns<5,`${turns} turns`)
})
test('a task that was held or moved while it ran has no end and no result yet',async()=>{
 const s=setup(p=>{p.lines.push('half of it');return never()});s.engine.plan([{title:'tidy',task:'x'}]);s.engine.pump();await wait(()=>s.t('E1').status==='running','it did not start');await nap(20)
 s.cmd('/pause E1');await wait(()=>s.t('E1').status==='paused','it was not held');const {ended,result}=s.t('E1');assert.deepEqual([ended,result],[undefined,undefined])
})
test('what the Chief said keeps its place in the chat, also when it begins with one of the signs of Buffet',async()=>{
 const s=setup(p=>{parseEvent(p,JSON.stringify({type:'text_delta',text:'→ first the tests\n```commands\n/go\n```'}));p.reply=null;return 0});s.chief.tell('What comes first?')
 await wait(()=>s.log.length&&!s.p('Chief').proc&&s.p('Chief').lines.some(l=>/first the tests$/.test(l)),'no answer');assert.deepEqual(s.p('Chief').lines.filter(l=>/first the tests/.test(l)),[' → first the tests'])
})
test('the short title of a long task ends with a whole word',()=>{
 const s=setup(never);s.cmd('/task Write a note about the new login page and why the old one had to go last week');assert.equal(s.t('E1').title,'Write a note about the new login page and why the old one…')
 s.cmd(`/task Read https://example.com/${'x'.repeat(80)}`);assert.equal(s.t('E2').title.length,60)
})
