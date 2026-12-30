// Bugs that people saw on the screen. Terminal and jcode are pretend ones, so this needs no pty and runs on Windows too.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {EventEmitter} from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {newBoard} from '../src/board.js'
import {loadConfig} from '../src/config.js'
import {newControl} from '../src/control.js'
import {newEngine} from '../src/engine.js'
import {newForecast} from '../src/forecast.js'
import {setKeyModels} from '../src/models.js'
import {get,useSettings} from '../src/settings.js'
import {addSub} from '../src/team.js'
import {startUI} from '../src/ui.js'
const nap=ms=>new Promise(r=>setTimeout(r,ms)), temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'buffet-screen-'))
const rows=frame=>frame.replace(/\x1b\[\d+;1H/g,'\n').replace(/\x1b\[[0-9;?]*[A-Za-z]/g,'').split('\n').slice(1)
// The columns a terminal needs for a row. A flag is two letters of one column each. Terminals do not agree on U+FE0F and skin tones, so one on the screen counts as far too wide.
const cells=row=>[...row].reduce((n,c)=>n+(/[\ufe0f\p{Emoji_Modifier}]/u.test(c)?99:/\p{Mn}|\p{Me}|\p{Cf}/u.test(c)?0:/[\u2e80-\ua4cf\uff00-\uff60]|(?![\u{1f1e6}-\u{1f1ff}])\p{Emoji_Presentation}/u.test(c)?2:1),0)
const straight=(screen,w)=>screen.forEach((row,k)=>assert.equal(cells(row),w,`row ${k} is not ${w} columns wide: ${row}`))
const team=(lines=[])=>new Map([['B1',{id:'B1',provider:'claude',model:'claude-opus-5-6',lines}],['Queue',{id:'Queue',lines:[]}]])
const commands=(panels,config={},hint=()=>{})=>newControl({panels,config,hint,fail:hint,save(){},engine:newEngine({panels,config,board:newBoard(),forecast:newForecast(),turn:async()=>0})})
// The real screen for these panels. type() returns its rows after the keys, and type('') only draws again.
function open(t,panels,{w=100,h=24,submit=()=>{}}={}){
 const keys=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), shots=[]
 const window={columns:w,rows:h,write:s=>shots.push(s)}
 t.after(startUI({config:{},home:temp(),panels,submit},{stdin:keys,stdout:window}))
 return Object.assign(text=>{keys.emit('data',text);return rows(shots.findLast(s=>s.startsWith('\x1b[?25l')))},{window})
}
// The whole app in a process of its own. Its agents answer nothing until they are stopped, and every other program fails.
const pretend=`import cp from 'node:child_process';import {EventEmitter} from 'node:events';import {syncBuiltinESMExports} from 'node:module'
Object.assign(process.stdin,{isTTY:true,setRawMode(){}});Object.assign(process.stdout,{isTTY:true,columns:120,rows:34})
cp.execFile=(...all)=>{setImmediate(all.at(-1),Error('not here'))}
cp.spawn=()=>{console.error('turn starts');const p=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),kill(){console.error('turn stopped');p.emit('close',1)}});return p}
syncBuiltinESMExports()`
async function app(t,config){
 const dir=temp();if(config){fs.mkdirSync(path.join(dir,'buffet'));fs.writeFileSync(path.join(dir,'buffet','config.json'),JSON.stringify(config))}
 const child=spawn(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(pretend),fileURLToPath(new URL('../src/main.js',import.meta.url))],{cwd:dir,env:{...process.env,BUFFET_HOME:path.join(dir,'buffet'),JCODE_HOME:dir,HOME:dir,USERPROFILE:dir}})
 t.after(()=>child.kill())
 const out={screen:'',errors:''};child.stdout.setEncoding('utf8').on('data',s=>{out.screen+=s});child.stderr.setEncoding('utf8').on('data',s=>{out.errors+=s})
 const last=()=>{const end=out.screen.lastIndexOf('\x1b[?25h');return rows(out.screen.slice(out.screen.lastIndexOf('\x1b[?25l',end),end))}
 const until=async(ok,why)=>{for(const end=Date.now()+10000;Date.now()<end;await nap(10))if(ok())return last();assert.fail(`${why}\n${last().join('\n')}\n${out.errors}`)}
 const shows=(text,why)=>until(()=>text.test(last().join('\n')),why), turns=word=>out.errors.split(`turn ${word}`).length-1
 await shows(/Message Chief/,'Buffet did not start')
 return {type:text=>child.stdin.write(text),until,shows,turns}
}

test('a long log pasted on the prompt line does not freeze the screen',t=>{
 const type=open(t,team()), log='12:00:01 INFO request handled\n'.repeat(400), began=performance.now()
 assert.match(type(`\x1b[200~${log}the end\x1b[201~`).at(-1),/handled the end *$/)
 const ms=performance.now()-began;assert.ok(ms<1000,`one paste took ${Math.round(ms)} ms`)
})
for(const [when,first,tasks,who,ask=''] of [['a task runs and the Chief is in front','/task tidy the readme\r',1,'\\w+'],['the agent that is speaking is in front','/switch A1\r',0,'A1'],['the Chief is speaking and in front','',0,'Chief','@Chief @A1 ']])test(`Ctrl-C stops the team chat while ${when}`,async t=>{
 const {type,until,shows,turns}=await app(t)
 type(first);await until(()=>turns('starts')===tasks,'the task did not start')
 type(`/discuss ${ask}Tabs or spaces?\r`);await until(()=>turns('starts')===tasks+1,'the discussion did not start');await shows(RegExp(`Team chat: ${who} is writing`),'nobody writes')
 type('\x03');await shows(/Stopped the team chat/,'Ctrl-C did not stop the team chat')
 // Nobody else goes on, and the task does.
 await nap(150);assert.deepEqual([turns('starts'),turns('stopped')],[tasks+1,1])
})
test('flags, warning signs and skin tones do not move the border of a panel',t=>{
 const type=open(t,team([['⚠','❤','✔','➡','1'].join('\ufe0f ')+'\ufe0f\u20e3 signs','🇺🇸 🇩🇪 flags','👍\u{1f3fd} ☝\u{1f3fd} thumbs'])), screen=type('')
 straight(screen,100);for(const text of [/⚠ ❤ ✔ ➡ .+ signs/,/🇺🇸 🇩🇪 flags/,/👍 ☝ thumbs/])assert.match(screen.join('\n'),text)
})
test('a chat that was scrolled back stays in place while the agent goes on writing',t=>{
 // With 500 lines it has more than Buffet shows, and the oldest go.
 for(const many of [60,500]){
  const lines=Array.from({length:many},(_,k)=>`- step ${k}.`), type=open(t,team(lines)), top=screen=>/step \d+\./.exec(screen.join('\n'))[0]
  const before=top(type('\x1b[<64;5;10M'.repeat(5)))
  for(let k=many;k<many+15;k++){lines.push(`- step ${k}.`);assert.equal(top(type('')),before)}
  // At the end it follows the newest line again.
  type('\x1b[<65;5;10M'.repeat(40));lines.push('- step 999.');assert.match(type('').join('\n'),/step 999\./)
 }
 // In a narrow window the same text has twice as many rows. That is no reason to go up.
 const type=open(t,team(Array.from({length:120},(_,k)=>`- step ${k} ${'checks the password before it sends anything '.repeat(4)}`)),{w:140,h:30});type('\x1b[<64;5;10M')
 type.window.columns=70;assert.match(type('').join('\n'),/step 11\d /)
})
test('a menu over Chinese text keeps its border',t=>{
 const type=open(t,team(Array.from({length:40},(_,k)=>(k%2?'a':'')+'中文说明修复登录页面的错误并且更新了文档中文说明修复登录页面的错误并且更新了文档')))
 straight(type(''),100);straight(type('/'),100);straight(type('\x15/format\r'),100)
})
test('the list of models shows their names in full, and cuts them with a mark when there is no room',t=>{
 setKeyModels('openrouter',['anthropic/claude-sonnet-5.6','openai/gpt-6.2-sol']);t.after(()=>setKeyModels('openrouter',[]))
 assert.match(open(t,team(),{w:80})('/model B1 openrouter').join('\n'),/\/model B1 openrouter anthropic\/claude-sonnet-5\.6 +OpenRouter usage +│/)
 const narrow=open(t,team(),{w:60})('/model B1 openrouter')
 assert.match(narrow.join('\n'),/\/model B1 openrouter anthropic\S*… OpenRouter usage +│/);straight(narrow,60)
})
test('a message that starts with a path is not thrown away',async t=>{
 const {type,shows}=await app(t);type('/src/login.js crashes without a name\r')
 const screen=await shows(/Unknown command \/src\/login\.js/,'no answer');assert.match(screen.at(-1),/❯ \/src\/login\.js crashes without a name/)
})
test('/addkey shows the whole command to run on a screen of 80 columns',t=>{
 // Windows opens a window for this instead.
 const real=Object.getOwnPropertyDescriptor(process,'platform');Object.defineProperty(process,'platform',{...real,value:'linux'});t.after(()=>Object.defineProperty(process,'platform',real))
 const panels=team(), control=commands(panels,{},text=>{panels.get('Queue').status=text})
 assert.match(open(t,panels,{w:80,submit:line=>{control.run(line)}})('/addkey openrouter\r').at(-2),/ jcode login --provider openrouter /)
})
test('a config.json with damaged settings and limits works, and keeps what is changed',t=>{
 t.after(()=>useSettings({}))
 for(const bad of ['"x"','[]']){
  const file=path.join(temp(),'config.json');fs.writeFileSync(file,`{"settings":${bad},"limits":${bad}}`)
  const {config}=loadConfig(file), panels=team(), type=open(t,panels), control=commands(panels,config), kept=()=>JSON.parse(JSON.stringify(config))
  useSettings(config);type('/set\r');type('\x1b[C');assert.equal(get('speedTeam'),10);assert.equal(kept().settings.speedTeam,10)
  control.run('/limit B1 5k');assert.equal(kept().limits.B1,5000)
 }
})
test('/undo says when Buffet did not merge that pull request',async t=>{
 const {type,shows}=await app(t,{repo:'a/b'});type('/undo 5\r')
 const screen=await shows(/Buffet did not merge #5/,'no plain answer');assert.doesNotMatch(screen.join('\n'),/ENOENT|jcode login/)
})
for(const front of ['Live','Team chat'])test(`a message typed while every agent is closed is kept with ${front} in front, and a click on Chief sends it`,async t=>{
 const {type,until,shows,turns}=await app(t);for(const id of ['Chief','A1','B1']){type(`/close ${id}\r`);await shows(RegExp(`Closed ${id}\\.`),`${id} is still open`)}
 if(front==='Team chat')type('/chat\r')
 type('look at the login form\r');const screen=await shows(/Every agent is closed/,'no answer');assert.match(screen.at(-1),/❯ look at the login form/)
 type(`\x1b[<0;${screen[0].indexOf(' Chief ')+2};1M`);await shows(/╭─ Chief/,'the Chief did not open');type('\r');await until(()=>turns('starts')===1,'the message was not sent')
 await shows(/❯ look at the login form(?=[^]*❯ Message Chief)/,'the message is not in the chat')
})
test('Ctrl-C in a quiet team chat stops nobody, and it takes away what the last command said',async t=>{
 const {type,until,shows,turns}=await app(t)
 type('hello\r');await until(()=>turns('starts')===1,'the Chief did not start')
 type('/switch Chat\r');await shows(/Now talking to the team/,'the team chat is not in front')
 type('\x03');await shows(/The team chat is quiet/,'Ctrl-C did not say that it is quiet');await nap(150);assert.equal(turns('stopped'),0)
 type('/switch Chief\r');await shows(/Now talking to Chief/,'the Chief is not in front')
 type('\x03');await shows(/Stopped the Chief/,'what Ctrl-C did stayed hidden');assert.equal(turns('stopped'),1)
})
test('a sub agent never works for the panel that shows a review',()=>{
 const panels=new Map([['R12',{id:'R12',provider:'claude',tasked:'Review',lines:[]}],['B1',{id:'B1',provider:'claude',lines:[]}]])
 assert.throws(()=>addSub(panels,'R12','claude'),/works for an orchestrator/);assert.equal(addSub(panels,'B1','claude').id,'B1.1')
})
