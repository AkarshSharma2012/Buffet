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
