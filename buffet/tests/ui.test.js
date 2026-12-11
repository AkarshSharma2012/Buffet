import {tiles,preset} from '../src/ui.js'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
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
