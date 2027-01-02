// The helper behind the PC app, and what the app does with files and Git.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {newBoard} from '../src/board.js'
import {newForecast} from '../src/forecast.js'
import {newDesktop} from '../src/desktop.js'
import {newRoom} from '../src/room.js'
import {newProject} from '../desktop/project.js'
const agent=(id,more)=>[id,{id,provider:'claude',lines:[],...more}]
function desk(){
 const queue={id:'Queue',lines:[],status:'ready'}, sent=[], said=[]
 const panels=new Map([agent('Chief',{chief:true,lines:['❯ hello','Hi']}),agent('A1'),['Queue',queue],['Chat',newRoom()]])
 const app={panels,board:newBoard(),forecast:newForecast(),engine:{lanes:()=>1,slots:()=>1},chief:{queue:[]},config:{},changed(){}}
 const d=newDesktop(app,{submit:async(text,{focus})=>{said.push([focus,text]);queue.status=`did ${text}`},send:m=>sent.push(m)})
 return {...d,panels,said,sent,chats:()=>sent.splice(0).filter(m=>m.type==='chat').map(m=>m.chat)}
}
test('only what changed in a chat is sent',async()=>{
 const d=desk(), lines=d.panels.get('Chief').lines
 await d.receive({n:1,op:'watch',ids:['Chief']});assert.deepEqual(d.chats()[0].lines,['❯ hello','Hi'])
 d.tick();assert.equal(d.chats().length,0)
 lines[1]='Hi there';lines.push('More');d.tick()
 const [c]=d.chats();assert.equal(c.from,1);assert.deepEqual(c.lines,['Hi there','More'])
})
test('messages reach the agent in front, and unknown requests are refused',async()=>{
 const d=desk()
 await d.receive({n:4,op:'say',agent:'A1',text:' /STOP A1 '});assert.deepEqual(d.said,[['A1','/stop A1']])
 assert.equal(d.sent.find(m=>m.type==='answer'&&m.n===4).value.hint,'did /stop A1')
 for(const op of ['nothing','constructor']){await d.receive({n:5,op});assert.equal(d.sent.at(-1).error,'unknown request')}
})
function project(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-pc-')), git=(...a)=>execFileSync('git',a,{cwd:dir}).toString()
 git('init','-q');git('config','user.name','T');git('config','user.email','t@example.com');git('config','core.autocrlf','false')
 fs.writeFileSync(path.join(dir,'a.txt'),'one\n');git('add','.');git('commit','-qm','init')
 const p=newProject(dir,()=>{});t.after(()=>p.close())
 return {dir,git,...p}
}
test('a file someone else changed is not overwritten',async t=>{
 const {dir,calls}=project(t), file=path.join(dir,'a.txt'), {at}=await calls.read('a.txt')
 fs.writeFileSync(file,'theirs\n');fs.utimesSync(file,1,1)
 assert.deepEqual(await calls.write('a.txt','mine\n',{at}),{clash:true});assert.equal(fs.readFileSync(file,'utf8'),'theirs\n')
 await assert.rejects(async()=>calls.read('../secret'),/outside/)
})
test('a commit holds only the picked files, and discarding brings the old text back',async t=>{
 const {dir,git,calls,discard}=project(t), file=path.join(dir,'a.txt'), gone=[]
 fs.writeFileSync(file,'two\n');fs.writeFileSync(path.join(dir,'-b [x].txt'),'new\n');fs.writeFileSync(path.join(dir,'c.txt'),'new\n')
 assert.deepEqual((await calls.changes()).files.map(f=>[f.path,f.kind]).sort(),[['-b [x].txt','new'],['a.txt','changed'],['c.txt','new']])
 await calls.commit('Add b',['-b [x].txt']);assert.equal(git('show','--format=','--name-only','HEAD').trim(),'-b [x].txt')
 await discard([{path:'a.txt'},{path:'c.txt'}],async f=>{gone.push(path.basename(f))})
 assert.equal(fs.readFileSync(file,'utf8'),'one\n');assert.deepEqual(gone,['c.txt'])
})
