import assert from 'node:assert/strict'
import {existsSync,mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {chat,stopChat} from '../src/chat.js'
// A stand-in for jcode that starts its own long command, which must not outlive a stop,
// or move on to the second half of "a && b".
const dir=mkdtempSync(path.join(tmpdir(),'buffet-stop-')), ready=path.join(dir,'ready'), late=path.join(dir,'late')
writeFileSync(path.join(dir,'wait.js'),"require('fs').writeFileSync('ready','');setTimeout(()=>{},10000)")
writeFileSync(path.join(dir,'late.js'),"require('fs').writeFileSync('late','')")
const parent="require('child_process').spawn('node wait.js && node late.js',{shell:true,stdio:'ignore',windowsHide:true});setInterval(()=>{},1000)"
const panel={provider:'claude',lines:[]}
const done=chat(panel,'hi',{cwd:dir,spawnFn:(bin,args,opts)=>spawn(process.execPath,['-e',parent],opts)})
for(let n=0;n<800&&!existsSync(ready);n++)await delay(25)
assert.ok(existsSync(ready))
const began=Date.now()
assert.equal(stopChat(panel),true)
assert.ok(Date.now()-began<500,'stopping must not freeze the screen')
assert.equal(await done,-1)
await panel.ending
await delay(Math.max(0,began+10500-Date.now()))
assert.equal(existsSync(late),false)
