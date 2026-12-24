import assert from 'node:assert/strict'
import {addSub,busy,message,parseTasks,providerOf,restoreSubs,stopAgent,subsOf} from '../src/team.js'
import {size} from '../src/render.js'
import {suggest} from '../src/commands.js'
import {describe,liveRows,mapRows,treeRows,pollPRs,repoFrom,elapsed} from '../src/live.js'
import {useSettings} from '../src/settings.js'
const setup=()=>new Map([['A1',{id:'A1',provider:'openai',lines:[]}],['B1',{id:'B1',provider:'claude',quota:76,lines:[]}],['Queue',{lines:[]}]])
assert.equal(providerOf('Codex'),'openai')
assert.equal(providerOf('claude'),'claude')
assert.equal(providerOf('constructor'),undefined)

let panels=setup()
assert.equal(addSub(panels,'A1','claude').id,'A1.1')
assert.equal(addSub(panels,'A1','openai').id,'A1.2')
assert.throws(()=>addSub(panels,'A1.1','claude'),/orchestrator/)
assert.throws(()=>addSub(panels,'Queue','claude'),/orchestrator/)
assert.throws(()=>addSub(panels,'A1','other'))
for(let n=0;n<6;n++)addSub(panels,'A1','claude')
assert.throws(()=>addSub(panels,'A1','claude'),/already has/)
panels=setup()
restoreSubs(panels,[{id:'B1.2',parent:'B1',provider:'openai'},{id:'B1.2',parent:'B1',provider:'openai'},{id:'Queue',parent:'B1',provider:'claude'},{id:'C1.1',parent:'C1',provider:'claude'},{id:'B1.3',parent:'B1',provider:'x'},null])
assert.deepEqual(subsOf(panels,'B1').map(s=>[s.id,s.provider]),[['B1.2','openai']])
restoreSubs(panels,'nonsense')

const block=json=>'On it.\n```delegate\n'+json+'\n```'
const subs=subsOf(panels,'B1')
assert.equal(parseTasks(block('[{"to":"b1.2","task":"go"}]'),subs).tasks[0].sub,subs[0])
assert.match(parseTasks(block('nope'),subs).errors[0],/valid JSON/)
assert.match(parseTasks(block('[{"to":"Z9","task":"go"}]'),subs).errors[0],/no sub agent/)
assert.deepEqual(parseTasks('no block',subs),{tasks:[],errors:[]})

// A fake agent answers from a script and records what it was sent.
const actor=(script,log)=>async(panel,text,{show})=>{
 log.push([panel.id,text])
 if(show!=null)panel.lines.push(show)
 panel.proc={};await new Promise(r=>setTimeout(r,5));panel.proc=null
 const answer=script[panel.id].shift()
 if(answer===undefined)return 1
 panel.lines.push(answer)
 return 0
}
panels=setup();addSub(panels,'B1','claude');addSub(panels,'B1','openai')
let log=[]
const b1=panels.get('B1')
await message(panels,b1,'build it',actor({B1:[block('[{"to":"B1.1","task":"one"},{"to":"B1.2","task":"two"}]'),'All done'],'B1.1':['did one'],'B1.2':['did two']},log))
assert.deepEqual(log.map(l=>l[0]),['B1','B1.1','B1.2','B1'])
assert.match(log[0][1],/You are B1, an orchestrator[\s\S]+B1\.2 \(.*Codex usage\)[\s\S]+build it$/)
assert.match(log[1][1],/Task from B1[\s\S]+one$/)
assert.match(log[3][1],/B1\.1:\ndid one/)
assert.match(log[3][1],/B1\.2:\ndid two/)
assert.ok(!log[3][1].includes('You are B1'),'setup is sent once')
assert.deepEqual(b1.lines,['❯ build it','On it.','→ B1.1 one','→ B1.2 two','← B1.1 reported back','← B1.2 reported back','All done'])
assert.equal(busy(b1),false)
assert.equal(panels.get('B1.1').tasked,undefined)

// A failed sub agent is reported instead of stalling its orchestrator.
log=[]
await message(panels,b1,'again',actor({B1:[block('[{"to":"B1.1","task":"x"}]'),'ok'],'B1.1':[]},log))
assert.match(log[2][1],/Did not finish \(error\)/)

// Messages sent while busy run next, in order.
log=[]
const send=actor({B1:['1','2']},log)
const first=message(panels,b1,'first',send)
assert.equal(await message(panels,b1,'second',send),'queued')
await first
assert.deepEqual(log.map(l=>l[1]),['first','second'])

// Stopping ends the round, stops the working sub agent and drops waiting messages.
log=[]
const held=async(panel,text,opts)=>{
 if(panel.id==='B1')return actor({B1:[block('[{"to":"B1.1","task":"x"}]')]},log)(panel,text,opts)
 return new Promise(resolve=>{panel.proc={kill:()=>resolve(-1)}})
}
const run=message(panels,b1,'go',held)
while(!panels.get('B1.1').proc)await new Promise(r=>setTimeout(r,2))
message(panels,b1,'later',held)
assert.equal(stopAgent(panels,b1),true)
await run
assert.equal(log.length,1)
assert.equal(busy(b1)||busy(panels.get('B1.1')),false)
assert.equal(stopAgent(panels,b1),false)

assert.deepEqual(suggest('/switch b',panels).map(c=>c.name),['/switch B1','/switch B1.1','/switch B1.2'])
assert.deepEqual(suggest('/remove ',panels).map(c=>c.name),['/remove B1.1','/remove B1.2'])
assert.match(suggest('/add ',panels)[0].desc,/Add on Claude usage, 76% left/)

assert.equal(repoFrom('https://github.com/a/b.git\n'),'a/b')
assert.equal(repoFrom('git@github.com:a/b.c.git'),'a/b.c')
assert.equal(repoFrom('https://example.com/a/b'),undefined)
const check=(status,conclusion)=>({status,conclusion})
assert.equal(describe({state:'OPEN',statusCheckRollup:[check('COMPLETED','SUCCESS'),check('IN_PROGRESS','')]}).text,'checks 1/2')
assert.equal(describe({state:'OPEN',statusCheckRollup:[check('COMPLETED','FAILURE'),{state:'PENDING'}]}).text,'1 failed')
assert.equal(describe({state:'OPEN',statusCheckRollup:[check('COMPLETED','SKIPPED'),{state:'SUCCESS'}]}).text,'passed')
assert.equal(describe({state:'OPEN',isDraft:true}).text,'draft')
assert.equal(describe({state:'MERGED'}).text,'merged')
assert.equal(elapsed(65000),'1m 5s')
const now=Date.parse('2026-12-23T12:00:00Z'), live={}
const gh=async(_,args)=>{
 if(args[3]==='a/gone')throw Object.assign(Error(),{stderr:'Could not resolve to a Repository'})
 return {stdout:JSON.stringify(args[5]==='open'?[{number:7,title:'Add a very long title that cannot fit',state:'OPEN'}]:[{number:6,title:'Done',state:'MERGED',mergedAt:'2026-12-23T11:00:00Z'},{number:1,title:'Old',state:'MERGED',mergedAt:'2026-12-01T11:00:00Z'}])}
}
await pollPRs(live,['A/B','a/b',undefined,'a/gone'],gh,now)
assert.deepEqual(live.repos.map(r=>[r.repo,r.prs.map(p=>p.number),r.error]),[['A/B',[7,6],undefined],['a/gone',[],'not found, or no access']])
b1.proc={};b1.tool='bash';b1.detail='npm test';b1.started=now-5000
const show=rows=>rows.map(row=>row.map(p=>p[0]).join(''))
const text=show(liveRows(panels,{live},44,40,now).rows)
assert.ok(text.every(l=>size(l)<=44),text.join('\n'))
assert.match(text.join('\n'),/└━► B1 .*● bash npm.* 5s\n[\s\S]+○ #7 Add a very long[^\n]*… open\n● #6 Done +merged/)
// The map: working sub agents get a bright arrow down, finished ones an arrow back.
panels.get('B1.1').tasked='B1';panels.get('B1.1').proc={};panels.get('B1.1').label='Login page'
panels.get('B1.2').reported=true;panels.get('B1.2').job='Tests'
assert.match(show(treeRows(panels,60,now)).join('\n'),/├━► B1\.1 Login page[\s\S]+└◄─ B1\.2 Tests +√ reported back/)
const map=show(mapRows(panels,110,40,now))
assert.ok(map.every(l=>size(l)<=110))
assert.match(map.join('\n'),/You ┬─► [\s\S]+└━► │[\s\S]+┬━━► │[\s\S]+└◄── │/)
assert.equal(mapRows(panels,60,40,now),null)
assert.equal(mapRows(panels,110,8,now),null)

// Team settings: how many sub agents, what new ones start with, and how much is handed out.
useSettings({settings:{subs:1,newEffort:'high',newFolder:'shared',rounds:2,handout:1}});panels=setup()
const made=addSub(panels,'B1','claude');assert.deepEqual([made.effort,made.folder],['high','shared'])
assert.throws(()=>addSub(panels,'B1','claude'),/B1 already has 1 sub agent$/)
// Sub agents from before a restart come back as they were, also over a lower limit.
restoreSubs(panels,[{id:'B1.2',parent:'B1',provider:'claude'},{id:'B1.3',parent:'B1',provider:'claude',effort:'low'}])
assert.deepEqual(subsOf(panels,'B1').map(p=>[p.id,p.effort]),[['B1.1','high'],['B1.2',undefined],['B1.3','low']])
const own=addSub(panels,'A1','claude',undefined,{effort:'low',folder:'own'});assert.deepEqual([own.effort,own.folder],['low','own'])
assert.match(parseTasks(block('[{"to":"B1.1","task":"a"},{"to":"B1.2","task":"b"}]'),subsOf(panels,'B1')).errors[0],/^Only 1 task can run per round/)
log=[];await message(panels,panels.get('B1'),'go',actor({B1:Array(9).fill(block('[{"to":"B1.1","task":"x"}]')),'B1.1':Array(9).fill('did it')},log))
assert.match(log[0][1],/up to 1 task\. /);assert.equal(log.filter(l=>l[0]==='B1').length,3);assert.match(panels.get('B1').lines.at(-1),/Paused after 2 rounds/)
