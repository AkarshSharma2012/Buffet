// Bugs found by trying every command by hand.
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtempSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {newBoard,addTask} from '../src/board.js'
import {allowed,newChief} from '../src/chief.js'
import {suggest} from '../src/commands.js'
import {newControl} from '../src/control.js'
import {trackPR} from '../src/dispatch.js'
import {newEngine} from '../src/engine.js'
import {newForecast} from '../src/forecast.js'
import {ciState} from '../src/github.js'
import {restoreQueue,switchQueue} from '../src/queue.js'
import {newRoom} from '../src/room.js'
import {get} from '../src/settings.js'
import {addSub,closePanel,failure} from '../src/team.js'
import {startUI} from '../src/ui.js'
const home=mkdtempSync(path.join(tmpdir(),'buffet-fixes-'))

// Waiting pull requests belong to the repository they are in, also when that is set while Buffet runs.
const queue={id:'Queue',lines:[],...restoreQueue(home,'')}
switchQueue(queue,home,'o/one');trackPR(queue,7,1000)
assert.deepEqual([...restoreQueue(home,'o/one').waiting.keys()],[7],'still there after a restart')
switchQueue(queue,home,'o/two');assert.equal(queue.waiting.size,0)
switchQueue(queue,home,'o/one');assert.deepEqual([...queue.waiting.keys()],[7])
writeFileSync(path.join(home,readdirSync(home)[0]),'broken')
switchQueue(queue,home,'o/one');assert.equal(queue.blocked,true)
switchQueue(queue,home,'o/two');assert.equal(queue.blocked,false)

// A check that GitHub skipped does not fail the rest, and alone it proves nothing.
const run=(name,conclusion,status='completed')=>({name,status,conclusion}), none={total_count:0,state:'pending',statuses:[]}
const ci=(list,required)=>ciState({check_runs:list,total_count:list.length},none,required)
assert.equal(ci([run('a','success'),run('b','skipped'),run('c','neutral')]),'passed')
assert.equal(ci([run('b','skipped')]),'absent')
assert.equal(ci([run('a','success'),run('b','skipped')],['check:b']),'pending')
assert.equal(ci([run('b','skipped'),run('a','cancelled')]),'failed')
assert.equal(ci([run('b','skipped'),run('a',null,'in_progress')]),'pending')

// The Chief cannot end its own turn, and can still stop and close others.
for(const no of ['/stop','/stop Chief','/close chief','/close Chief now'])assert.ok(!allowed(no),no)
for(const yes of ['/stop B1','/close B1','/close B1 now'])assert.ok(allowed(yes),yes)

// The error itself says more than the exit code after it.
const exit='✗ jcode exited with code 1. Check that you are logged in for claude'
assert.equal(failure(['hi','✗ no usage left',exit]),'no usage left')
assert.equal(failure(['✗ bash failed',exit]),exit.slice(2));assert.equal(failure(['hi']),undefined)

const panels=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['A1',{id:'A1',provider:'openai',lines:[]}],['B1',{id:'B1',provider:'claude',lines:[]}],['Queue',queue],['Chat',newRoom()]])
const said=[], config={}, board=newBoard(), forecast=newForecast()
const engine=newEngine({panels,config,board,forecast,turn:async p=>{p.lines.push('ok');return 0}})
const app={panels,config,engine,board,forecast,news:[],later(){},notify(){},save(){},hint:t=>{said.push(t)},fail:t=>{said.push('! '+t)}}
app.chief=newChief(app)
const control=newControl(app), last=line=>{control.run(line);return said.at(-1)}
// A command that is not complete gets an answer in words.
board.paused=true;addTask(board,{title:'One'})
assert.match(last('/swap E1'),/^! Say which two tasks/)
assert.match(last('/notify maybe'),/^! Say \/notify on/);assert.equal(get('notify'),true)
last('/notify off');assert.equal(get('notify'),false)
// A new agent would be out of sight, and so would the Chief's answer.
closePanel(panels,panels.get('A1'))
assert.throws(()=>addSub(panels,'A1','claude'),/A1 is closed\. \/open A1 first/)
closePanel(panels,panels.get('Chief'));control.run('/chief hello');assert.ok(!panels.get('Chief').closed)
// Only what can be stopped is offered.
assert.deepEqual(suggest('/stop ',panels).map(c=>c.name),['/stop Chief','/stop B1','/stop Chat'])
// Every way to use /phone can be picked.
assert.deepEqual(suggest('/phone ',panels).map(c=>c.name),['/phone add','/phone anywhere','/phone cloudflare','/phone wifi','/phone remove','/phone off'])
assert.deepEqual(suggest('/phone an',panels).map(c=>[c.name,c.run]),[['/phone anywhere',true]])

// Layout commands take an ID in any case and say so when it is wrong.
delete panels.get('A1').closed
const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), frames=[], sent=[]
const close=startUI({config:{},home,panels,submit:line=>{sent.push(line)}},{stdin:input,stdout:{columns:140,rows:40,write:s=>frames.push(s)}})
const type=text=>{input.emit('data',text);return frames.at(-1).replace(/\x1b\[\d+;1H/g,'\n').replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'')}
assert.match(type('/pop b1\r'),/⧉ B1/);assert.doesNotMatch(type('/pop B1\r'),/⧉/)
for(const op of ['pop','split','stack'])assert.match(type(`/${op} zz\r`),/There is no open panel called "zz"/)
assert.match(type('/layout nope\r'),/There is no saved layout called "nope"/)
assert.match(type('/save mine\r'),/Saved this layout as mine/);assert.ok(JSON.parse(readFileSync(path.join(home,'layout-mine.json'),'utf8')))
assert.match(type('/layout mine\r'),/Now using the layout mine/)
// Backspace takes a whole emoji.
type('hi 😀');type('\x7f');type('\r');assert.equal(sent.at(-1),'hi')
close()
