import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {bring,deliver,ownFolder,prepare,removeFolder,useFolders,waiting,work} from '../src/folders.js'
const box=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-folders-')), main=path.join(box,'proj'), home=path.join(box,'home')
const git=(...a)=>execFileSync('git',['-C',main,'-c','user.name=T','-c','user.email=t@localhost',...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']})
const put=(dir,f,text)=>{fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),text)}
const get=(dir,f)=>fs.readFileSync(path.join(dir,f),'utf8')
const lines=(...l)=>l.join('\n')+'\n'
try{
 fs.mkdirSync(main);fs.mkdirSync(home);git('init','-q');git('config','core.autocrlf','input')
 put(main,'a.txt',lines('1','2','3','4','FIVE','6','7','8','9'));put(main,'.gitignore','secret\nnode_modules\n');put(main,'secret','s');put(main,'app/x.js','1\n')
 git('add','-A');git('commit','-qm','one');useFolders(home,path.join(main,'app'))
 let sent
 const agent=(fn,code=0)=>async(p,text,o)=>{sent={text,...o};p.session='s1';p.lines.push('done');fn?.(o.cwd);return code}
 const sub={id:'A1.2',parent:'A1',provider:'claude',lines:[]}

 // The same line changed on both sides: nothing is lost, and the next turn gets both versions.
 const one=await prepare('A1.1'), two=await prepare('A1.2')
 put(one.dir,'a.txt',get(one.dir,'a.txt').replace('FIVE','from one'));put(two.dir,'a.txt',get(two.dir,'a.txt').replace('FIVE','from two'));put(two.dir,'also.txt','x\n')
 await bring('A1.1')
 const clash=await deliver(sub)
 assert.equal(clash.ok,false);assert.match(clash.note,/a\.txt also changed/);assert.equal(sub.waiting,2)
 assert.match(get(main,'a.txt'),/from one/);assert.ok(!fs.existsSync(path.join(main,'also.txt')),'all or nothing')
 assert.match(get(two.dir,'a.txt'),/from two/)
 // Markers left in place are never copied over.
 assert.equal(await work(sub,'fix it',{send:agent()}),0)
 assert.match(sent.text,/^\[Your folder, set by Buffet\][\s\S]+both in your copy and in the main folder: a\.txt[\s\S]+fix it$/)
 assert.equal(sent.cwd,two.cwd)
 const both=get(two.dir,'a.txt');assert.match(both,/<<<<<<<[\s\S]+from one[\s\S]+from two[\s\S]+>>>>>>>/)
 assert.match(sub.outcome,/clash markers/);assert.doesNotMatch(get(main,'a.txt'),/<<<</)
 await work(sub,'again',{send:agent(()=>put(two.dir,'a.txt',both.replace(/<<<[\s\S]+>>>.*/,'from both')))})
 assert.doesNotMatch(sent.text,/Your folder, set by Buffet/,'rules are sent once per conversation')
 assert.match(get(main,'a.txt'),/from both/);assert.ok(fs.existsSync(path.join(main,'also.txt')));assert.equal(sub.waiting,0)
 assert.match(sub.outcome,/2 files copied to the main folder/)

}finally{useFolders();fs.rmSync(box,{recursive:true,force:true,maxRetries:8,retryDelay:150})}
