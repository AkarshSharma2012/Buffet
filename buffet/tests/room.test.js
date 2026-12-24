import assert from 'node:assert/strict'
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {EventEmitter} from 'node:events'
import {addSub,busy,closePanel,message,openPanel,settings,subsOf} from '../src/team.js'
import {discuss,mentions,newRoom,stopRoom} from '../src/room.js'
import {speedEnv,effortArgs,findModel,loadModels,modelArgs,modelName,modelsFor} from '../src/models.js'
import {events,logRows,openLog,record} from '../src/log.js'
import {aim,suggest} from '../src/commands.js'
import {size} from '../src/render.js'
import {startUI} from '../src/ui.js'
import {useSettings} from '../src/settings.js'
const setup=()=>{
 const panels=new Map([['A1',{id:'A1',provider:'openai',lines:[]}],['B1',{id:'B1',provider:'claude',quota:76,lines:[]}],['Queue',{id:'Queue',lines:[]}],['Chat',newRoom()]])
 addSub(panels,'B1','claude');return panels
}
const actor=(script,log)=>async(panel,text,{show})=>{
 log.push([panel.id,text])
 if(show!=null)panel.lines.push(show)
 panel.proc={};await new Promise(r=>setTimeout(r,3));panel.proc=null
 const answer=script[panel.id]?.shift()??'PASS'
 panel.lines.push(answer)
 return 0
}

// Models come from jcode, including ones Buffet has never heard of.
assert.equal(modelName('claude-opus-5-6'),'Opus 5.6')
assert.equal(modelName('claude-haiku-4-5-20251001'),'Haiku 4.5')
assert.equal(modelName('gpt-6-luna'),'Luna 6')
const listed={claude:'claude-opus-5-6\nclaude-opus-5-5\nclaude-sonnet-5-6\nclaude-nova-9\nwarning: something\n',openai:'gpt-6.2-sol\ngpt-6.3-astra\ngpt-6.2-astra\ngpt-reserve\n'}
await loadModels(async(_,args)=>({stdout:listed[args[1]]}))
assert.deepEqual(modelsFor('claude').map(m=>m.name),['Opus 5.6','Sonnet 5.6','Nova 9','Opus 5.5'])
await loadModels(async()=>{throw Error('offline')})
assert.equal(modelsFor('openai').length,4,'the last good list survives a failure')
assert.equal(findModel('astra').id,'gpt-6.3-astra')
assert.equal(findModel('Opus 5.5').id,'claude-opus-5-5')
assert.equal(findModel('nova').provider,'claude')
assert.equal(findModel('--help'),undefined)
assert.deepEqual(modelArgs({provider:'claude'}),['--model','claude-opus-5-6'])
assert.deepEqual(modelArgs({provider:'openai'}),[])
assert.deepEqual(modelArgs({provider:'openai',model:'gpt-6.2-sol'}),['--model','gpt-6.2-sol'])
assert.deepEqual(effortArgs({effort:'high'}),['--effort','high'])
assert.deepEqual(effortArgs({effort:'swarm'}),[])
assert.equal(speedEnv({provider:'openai',speed:'fast'}).env.JCODE_OPENAI_SERVICE_TIER,'priority')
for(const speed of [undefined,'x'])assert.equal(speedEnv({provider:'openai',speed}).env.JCODE_OPENAI_SERVICE_TIER,'off')
assert.deepEqual(speedEnv({provider:'claude',speed:'fast'}),{})
assert.deepEqual(settings({model:'--evil',effort:'x',job:'  Tests '}),{job:'Tests'})

let panels=setup()
assert.deepEqual(aim('b1.1 sonnet 5.6',panels,'A1'),{id:'B1.1',rest:'sonnet 5.6',named:true})
assert.deepEqual(aim('sonnet',panels,'A1'),{id:'A1',rest:'sonnet',named:false})
assert.deepEqual(suggest('/model b1.1 so',panels,'A1').map(c=>c.name),['/model B1.1 Sonnet 5.6','/model B1.1 Sol 6.2'])
assert.deepEqual(suggest('/effort x',panels,'A1').map(c=>c.name),['/effort A1 xhigh'])
assert.equal(suggest('/add ',panels)[0].name,'/add Opus 5.6')

// Agents answer each other until everyone passes.
let log=[],room=panels.get('Chat')
await discuss(panels,room,'Tabs or spaces?',actor({A1:['Tabs, @B1?'],B1:['Spaces.'],'B1.1':[]},log))
assert.deepEqual(room.posts.map(p=>[p.from,p.text]),[['You','Tabs or spaces?'],['A1','Tabs, @B1?'],['B1','Spaces.']])
assert.match(log[1][1],/You: Tabs or spaces\?[\s\S]+A1: Tabs, @B1\?/)
assert.equal(log.at(-1)[0],'A1');assert.equal(log.length,4,'an agent with nothing new to read is not asked again')
assert.equal(room.talking,false)
assert.ok([...panels.values()].every(p=>!busy(p)))
// Nobody can keep a discussion going forever.
log=[]
await discuss(panels,room,'Go',async(p,t,o)=>actor({[p.id]:['more']},log)(p,t,o))
assert.equal(log.length,9)
// A name limits who answers, and "@B1" does not also mean "@B1.1".
assert.deepEqual(mentions(panels,'ask @b1.1.').map(p=>p.id),['B1.1'])
assert.deepEqual(mentions(panels,'@B1, ok').map(p=>p.id),['B1'])
log=[]
await discuss(panels,room,'@B1 ready?',actor({B1:['Yes']},log))
assert.deepEqual(log.map(l=>l[0]),['B1'])
// Agents can post while they work, the text leaves their reply, and the one they name answers.
log=[]
await message(panels,panels.get('A1'),'work',actor({A1:['Done.\n```team\n@B1 I changed api.js\n```'],B1:['Thanks']},log))
while(room.talking)await new Promise(r=>setTimeout(r,3))
assert.deepEqual(room.posts.slice(-2).map(p=>p.from+': '+p.text),['A1: @B1 I changed api.js','B1: Thanks'])
assert.ok(!panels.get('A1').lines.some(l=>l.includes('```')))
// Stopping ends the current turn and the rest of the discussion.
log=[]
const run=discuss(panels,room,'Long talk',(p)=>new Promise(resolve=>{log.push(p.id);p.proc={kill:()=>resolve(-1)}}))
await new Promise(r=>setTimeout(r,5))
assert.equal(stopRoom(panels,room),true)
await run
assert.equal(log.length,1);assert.equal(stopRoom(panels,room),false)

// Closing takes the sub agents along, and opening brings them back.
closePanel(panels,panels.get('B1'))
assert.ok(panels.get('B1.1').closed);assert.equal(subsOf(panels,'B1').length,0)
openPanel(panels,panels.get('B1'))
assert.equal(subsOf(panels,'B1').length,1)

// Everything lands in one log, in a file as well.
const home=mkdtempSync(path.join(tmpdir(),'buffet-log-')), folder=openLog(home)
record('B1','tool','bash npm\ntest')
assert.match(readFileSync(path.join(folder,readdirSync(folder)[0]),'utf8'),/^\d\d:\d\d:\d\d B1 tool bash npm test\n$/)
assert.ok(events.some(e=>e.kind==='chat'&&e.id==='A1'))
assert.ok(logRows(panels,40).every(row=>row.reduce((n,[t])=>n+size(t),0)<=40))

// Buttons: click the close mark, the model, a tab and the map.
const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), sent=[], grid=[]
const write=s=>{let x=0,y=0;for(const m of s.matchAll(/\x1b\[(\d+);(\d+)H|\x1b\[[0-9;?]*[A-Za-z]|([^\x1b])/gu)){if(m[1]){y=+m[1]-1;x=+m[2]-1;grid[y]??=[]}else if(m[3])grid[y][x++]=m[3]}}
const close=startUI({config:{},home,panels,submit:c=>{sent.push(c)}},{stdin:input,stdout:{columns:140,rows:40,write}})
const lines=()=>grid.map(r=>r.join('')), find=(t,n=0)=>{const y=lines().findIndex(l=>l.includes(t));assert.ok(y>=0,`${t} is on screen`);return [lines()[y].indexOf(t)+1+n,y+1]}
const click=([x,y])=>input.emit('data',`\x1b[<0;${x};${y}M\x1b[<0;${x};${y}m`)
const [,row]=find('A1 OpenAI'), dots=()=>click([lines()[row-1].indexOf(' ... ')+2,row])
dots()
assert.match(lines().join('\n'),/A1 settings[\s\S]+Model[\s\S]+Effort[\s\S]+Speed[\s\S]+Update[\s\S]+Close/)
assert.doesNotMatch(lines().join('\n'),/Delete/,'an orchestrator can only be closed')
click(find('  Close ',3))
click([lines()[row-1].indexOf(' ... ')+2,row]);click(find('Effort   ',1));click(find('Balanced'))
dots();click(find('Speed   ',1));click(find('Priority speed'))
dots();dots();assert.doesNotMatch(lines().join('\n'),/A1 settings/)
assert.deepEqual(sent.splice(0),['/close A1','/effort A1 medium','/speed A1 fast'])
const own=lines().findIndex(l=>l.includes('B1.1 Claude')), sub=()=>click([lines()[own].indexOf(' ... ',lines()[own].indexOf('B1.1'))+2,own+1])
sub();click(find('Delete   ',1));assert.match(lines().join('\n'),/Delete B1\.1\?/);assert.equal(sent.length,0)
click(find('Yes, delete it'));assert.deepEqual(sent.splice(0),['/remove B1.1'])
click(find('Opus 5.6 ▾'))
assert.match(lines().at(-1),/❯ \/model B1/)
input.emit('data','\x15')
click(find(' Map ',1))
assert.match(lines().join('\n'),/You ┬─► │ Default model/)
click(find(' Map ',1))
assert.match(lines().join('\n'),/A1 OpenAI/)
click(find(' Log ',1))
assert.match(lines().join('\n'),/bash npm test/)
close()

// How long discussions go on is a setting. A big team gets one round less, but never none.
const spoken=async(rounds,extra)=>{
 useSettings({settings:{chatRounds:rounds}});const all=setup(), said=[]
 for(let k=0;k<extra;k++)addSub(all,'A1','openai')
 await discuss(all,all.get('Chat'),'Go',actor(Object.fromEntries([...all.keys()].map(id=>[id,Array(50).fill('More.')])),said));return said.length
}
assert.deepEqual([await spoken(2,0),await spoken(1,0),await spoken(2,2),await spoken(1,2)],[6,3,5,5])
