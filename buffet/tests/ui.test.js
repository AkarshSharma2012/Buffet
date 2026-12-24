import {tiles,preset,startUI,queueRows,wrap} from '../src/ui.js'
import {COMMANDS} from '../src/commands.js'
import {chatRows,size,fit} from '../src/render.js'
import {trackPR} from '../src/dispatch.js'
import {EventEmitter} from 'node:events'
const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}})
const commands=[],frames=[]
const output={columns:100,rows:24,write:s=>frames.push(s)}
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
const queue={lines:['Ready']}
trackPR(queue,12,1000)
trackPR(queue,15,4500)
trackPR(queue,12,5000)
assert.deepEqual(queueRows(queue,6500),['2 waiting','#12 5s','#15 2s'])
queue.waiting.delete(12)
assert.deepEqual(queueRows(queue,8500),['1 waiting','#15 4s'])
const home=mkdtempSync(tmpdir()+'/buffet-')
const state={ratio:.4,focus:'B'}
preset(home,'pair',state)
assert.deepEqual(preset(home,'pair'),state)
assert.throws(()=>preset(home,'../escape',state))
assert.equal(tiles(['A','B'],80,20,state)[1].w,48)
assert.equal(tiles(['A','B'],80,20,{...state,zoom:true})[0].id,'B')
import {move,arrange} from '../src/layout.js'
const ids=['A','B','Queue']
tiles(ids,80,20,state)
move(state,'Queue','B','y')
const boxes=tiles(ids,80,20,state)
assert.deepEqual(boxes.map(b=>b.h),[20,10,10])
arrange(state,boxes[1],'down')
const saved=preset(home,'nested',state)
assert.deepEqual(tiles(ids,80,20,saved).map(b=>b.h),[20,11,9])
tiles([...ids,'R42'],80,20,saved)
assert.deepEqual(tiles(ids,80,20,saved).map(b=>b.h),[20,11,9])
import {pop} from '../src/layout.js'
pop(saved,'B')
const floated=preset(home,'floating',saved)
const windows=tiles(ids,80,20,floated)
assert.equal(windows.at(-1).floating,true)
assert.equal(windows.at(-1).id,'B')
assert.equal(windows[1].h,20)
const close=startUI({config:{},home,panels:new Map([['Queue',{lines:[]}]]),submit:s=>commands.push(s)}, {stdin:input,stdout:output})
const feed=s=>input.emit('data',s)
feed('/st');feed('op\r\n')
assert.deepEqual(commands,['/stop'])
feed('\x1b[20');feed('0~  /share add example\n/undo 3\x1b[201~')
assert.equal(commands.length,1)
assert.ok(!frames.join('').includes('example'))
feed('\x15');feed('hello\x03ignored')
assert.deepEqual(commands,['/stop','/stop'])
const plain=()=>frames.at(-1).replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'')
feed('\x15');feed('/')
for(let n=0;n<12;n++)feed('\x1b[B')
assert.match(plain(),new RegExp(`▌ ${COMMANDS[12].name}`))
assert.match(plain(),new RegExp(`13 of ${COMMANDS.length}`))
feed('\x15');feed('/sh')
assert.match(plain(),/\/share give\|add\|list\|revoke +Share team usage grants/)
close()
assert.deepEqual(wrap('a gentle tartness near',10),['a gentle','tartness','near'])
assert.deepEqual(wrap('abcdefghijkl',5),['abcde','fghij','kl'])
assert.deepEqual(wrap('  indented words\n\nend',10),['  indented','words','','end'])
assert.deepEqual(wrap('exact fits',10),['exact fits'])
const text=(...a)=>chatRows(...a).map(row=>row.map(p=>p[0]).join(''))
assert.deepEqual(text(['❯ hi','⚙ read','⚙ read','⚙ bash','- one two three\n**ok** `x`'],10,''),
 ['❯ hi      ','','⚙ read ×2,','  bash','• one two','  three','ok x'])
assert.deepEqual(text(['```js\nlet a = 1\n```\n# Title'],20,''),['│ let a = 1','Title'])
assert.equal(size('日本🍇e\u0301'),7)
assert.equal(fit('truncate me',6),'trunc…')
assert.deepEqual(wrap('日本語',4),['日本','語'])
arrange(floated,windows.at(-1),'left')
assert.ok(tiles(ids,80,20,floated).at(-1).x<windows.at(-1).x)
pop(floated,'B')
assert.deepEqual(tiles(ids,80,20,floated).map(b=>b.h),[20,11,9])

// Typing a whole ID means that one, also when only longer IDs are left in the list.
const task=(id,status)=>({id,title:id,status,after:[],priority:3}), sent=[], keys=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), shots=[]
const team=new Map([['Chief',{id:'Chief',chief:true,provider:'claude',lines:[]}],['A1',{id:'A1',provider:'openai',lines:[],quota:40}],['B1',{id:'B1',provider:'groq',model:'llama',lines:[]}],['B1.1',{id:'B1.1',parent:'B1',provider:'claude',lines:['hi']}],
 ['Queue',{id:'Queue',lines:[],status:'',app:{config:{},forecast:{},board:{tasks:[task('E1','done'),task('E10','waiting'),task('E11','running')],paused:true},engine:{lanes:()=>2,slots:()=>4}}}]])
const stop=startUI({config:{repo:''},home,panels:team,submit(cmd){sent.push(cmd)}},{stdin:keys,stdout:{columns:140,rows:50,write:x=>shots.push(x)}})
const type=(text,...more)=>{keys.emit('data','\x15');keys.emit('data',text);for(const k of ['\r',...more])keys.emit('data',k);return sent.splice(0)}, seen=()=>shots.findLast(x=>x.startsWith('\x1b[?25l')).replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'')
assert.deepEqual([type('/drop E1'),type('/pause e1'),type('/go E1'),type('/drop E10')],[['/drop E1'],['/pause e1'],['/go E1'],['/drop E10']])
// Capitals work, and the whole board is the first choice for /pause.
assert.deepEqual([type('/PAUSE'),type('/pau','\r'),type('/MOVE E10 b1')],[['/pause'],['/pause'],['/move E10 B1']])
assert.deepEqual(type('/switch to b1'),[]);assert.match(seen(),/Now talking to B1/)
// Deleting an agent asks first, and Enter alone goes back.
assert.deepEqual(type('/remove B1.1','\r'),[]);assert.deepEqual(type('/remove B1.1','\x1b[B','\r'),['/remove B1.1'])
// Usage that nobody reported is not shown as 100%, and a key says that it costs money.
assert.match(seen(),/40% left/);assert.match(seen(),/Usage unknown/);assert.match(seen(),/Paid by key, 0 of 300k tokens/);assert.ok(!/100% left/.test(seen()))
stop()
