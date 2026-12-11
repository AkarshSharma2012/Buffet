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
