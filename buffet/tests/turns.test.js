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
 const two=await prepare('A1.2')

 // A stopped or failed turn leaves its work in the folder until the next good one.
 await work(sub,'half',{send:agent(()=>put(two.dir,'half.txt','h\n'),-1)})
 assert.ok(!fs.existsSync(path.join(main,'half.txt')));assert.equal(sub.waiting,1);assert.match(sub.outcome,/half\.txt/)
 // Stopping while the folder is being prepared means the agent never starts.
 sent=null;const early=work(sub,'no',{send:agent()});sub.halt=true;assert.equal(await early,-1);assert.equal(sent,null)
 // A commit in the main folder reaches the copies too.
 put(main,'late.txt','l\n');git('add','-A');git('commit','-qm','two');await work(sub,'go',{send:agent()})
 assert.ok(fs.existsSync(path.join(two.dir,'late.txt')))
 assert.ok(fs.existsSync(path.join(main,'half.txt')))
 assert.equal(execFileSync('git',['-C',two.dir,'rev-parse','HEAD'],{encoding:'utf8'}),git('rev-parse','HEAD'))
 // A file that is ignored in the main folder is never overwritten.
 put(two.dir,'.gitignore','');put(two.dir,'secret','other')
 assert.equal((await deliver(sub)).ok,false);assert.equal(get(main,'secret'),'s')

 // Removing a copy does not follow links out of it.
 fs.mkdirSync(path.join(main,'node_modules'));put(main,'node_modules/keep.js','k')
 fs.symlinkSync(path.join(main,'node_modules'),path.join(two.dir,'node_modules'),'junction')
 await removeFolder('A1.2')
 assert.ok(!fs.existsSync(two.dir));assert.equal(get(main,'node_modules/keep.js'),'k')
 assert.equal(git('worktree','list').trim().split('\n').length,1);assert.deepEqual(await waiting('A1.2'),[])

 assert.equal(ownFolder({provider:'claude'}),false);assert.equal(ownFolder({provider:'claude',folder:'own'}),true);assert.equal(ownFolder({provider:'claude',parent:'A1',folder:'shared'}),false)
 // Without git, agents fall back to the main folder and say so once.
 const plain=path.join(box,'plain');fs.mkdirSync(plain);useFolders(home,plain)
 const p={id:'B1.1',parent:'B1',provider:'claude',lines:[]}
 await work(p,'x',{send:agent()});await work(p,'y',{send:agent()})
 assert.equal(p.lines.filter(l=>/not a git project/.test(l)).length,1);assert.equal(sent.cwd,undefined)
}finally{useFolders();fs.rmSync(box,{recursive:true,force:true,maxRetries:8,retryDelay:150})}
