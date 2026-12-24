import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {loadConfig,saveMerged} from '../src/config.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-config-')), file=path.join(home,'config.json'), read=()=>JSON.parse(fs.readFileSync(file,'utf8'))
try{
 // The first start, and files that are damaged, empty, old or edited by hand.
 assert.deepEqual(loadConfig(file).config.accounts.map(a=>a.id),['A1','B1']);assert.equal(read().maxOpen,5)
 for(const text of ['','{"repo":','null','[]','5']){
  fs.writeFileSync(file,text);const {config,trouble}=loadConfig(file)
  assert.equal(config.accounts.length,2,text);assert.match(trouble,/kept as (config\.broken-\d+\.json)/)
  assert.equal(fs.readFileSync(path.join(home,/config\.broken-\d+\.json/.exec(trouble)[0]),'utf8'),text)
 }
 for(const [text,ids] of [['{}',['A1','B1']],['{"repo":7,"accounts":"x"}',['A1','B1']],['\ufeff{"accounts":[{"id":"Z1","provider":"claude"},{"id":3},null],"subs":[1]}',['Z1']]]){
  fs.writeFileSync(file,text);const {config,trouble}=loadConfig(file);assert.equal(trouble,undefined);assert.deepEqual(config.accounts.map(a=>a.id),ids);assert.equal(typeof config.repo,'string');assert.equal(config.limit,3)
 }
 // The app itself starts with them.
 fs.writeFileSync(file,'{"accounts":')
 const run=spawnSync(process.execPath,[new URL('../src/main.js',import.meta.url).pathname.replace(/^\/(\w:)/,'$1').replaceAll('%20',' ')],{env:{...process.env,BUFFET_HOME:home},encoding:'utf8',timeout:20000})
 assert.equal(run.status,0,run.stderr);assert.match(run.stdout,/Chief A1 B1/)
 // Two windows: each keeps what the other changed, and tokens used today add up.
 const day='2026-12-23', was={repo:'',settings:{theme:'mono',subs:4},limits:{B1:5},today:{B1:{day,tokensIn:100},A1:{day:'old',tokensIn:9}},subs:[]}
 fs.writeFileSync(file,JSON.stringify({...was,settings:{theme:'ocean',subs:4},limits:{B1:5,A1:7},today:{B1:{day,tokensIn:150},A1:{day,tokensIn:20}},subs:['B1.1'],mine:'by hand'}))
 saveMerged(file,was,{...was,settings:{theme:'mono',rounds:3},today:{B1:{day,tokensIn:130},A1:{day,tokensIn:1}}})
 assert.deepEqual(read(),{repo:'',settings:{theme:'ocean',rounds:3},limits:{B1:5,A1:7},today:{B1:{day,tokensIn:180},A1:{day,tokensIn:21}},subs:['B1.1'],mine:'by hand'})
 // A file that cannot be written keeps what it had, and the caller hears about it.
 fs.mkdirSync(file+'.new');assert.throws(()=>saveMerged(file,was,{...was,repo:'a/b'}));assert.equal(read().repo,'')
}finally{fs.rmSync(home,{recursive:true,force:true})}
