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
 put(main,'a.txt',lines('1','2','3','4','5','6','7','8','9'));put(main,'win.txt','a\r\nb\r\nc\r\n');put(main,'gone.txt','x\n');put(main,'app/x.js','1\n')
 put(main,'.gitignore','secret\n');put(main,'secret','s');put(main,'pic.bin',Buffer.from([0,1,2,13,10,255]))
 git('add','-A');git('commit','-qm','one')
 // Uncommitted, staged and untracked work in the main folder all has to reach the copy.
 put(main,'a.txt',lines('1','2','3','4','5','6','7','8','nine'));put(main,'new file.txt','n\n');put(main,'staged.txt','s\n');git('add','staged.txt')
 const before=git('status','--porcelain')
 useFolders(home,path.join(main,'app'))
 const one=await prepare('A1.1'), two=await prepare('A1.2')
 assert.equal(path.basename(one.cwd),'app','keeps the folder Buffet was started in')
 assert.match(get(one.dir,'a.txt'),/nine/);assert.equal(get(one.dir,'new file.txt'),'n\n');assert.equal(get(one.dir,'staged.txt'),'s\n')
 assert.ok(!fs.existsSync(path.join(one.dir,'secret')),'ignored files stay out')
 assert.equal(git('status','--porcelain'),before,'staging and changes in the main folder are untouched')
 assert.deepEqual(await waiting('A1.1'),[])

 // Two agents edit the same file in different places, and both changes land.
 put(one.dir,'a.txt',lines('ONE','2','3','4','5','6','7','8','nine'));put(two.dir,'a.txt',lines('1','2','3','4','FIVE','6','7','8','nine'))
 put(one.dir,'win.txt','a\r\nB\r\nc\r\n');fs.rmSync(path.join(one.dir,'gone.txt'));put(one.dir,'pic.bin',Buffer.from([0,9,9,13,10,1]));put(one.dir,'deep/n.txt','deep\n')
 assert.equal((await waiting('A1.1')).length,5)
 assert.equal(get(main,'a.txt').split('\n')[0],'1','nothing arrives before it is brought')
 assert.deepEqual((await bring('A1.1')).files.sort(),['a.txt','deep/n.txt','gone.txt','pic.bin','win.txt'])
 assert.deepEqual((await bring('A1.2')).files,['a.txt'])
 assert.equal(get(main,'a.txt'),lines('ONE','2','3','4','FIVE','6','7','8','nine'))
 assert.equal(get(main,'win.txt'),'a\r\nB\r\nc\r\n','Windows line endings survive')
 assert.deepEqual([...fs.readFileSync(path.join(main,'pic.bin'))],[0,9,9,13,10,1])
 assert.ok(!fs.existsSync(path.join(main,'gone.txt')))
 assert.match(git('diff','--cached','--name-only'),/^staged\.txt\n$/,'arrivals are not staged')
 assert.deepEqual((await bring('A1.1')).files,[],'nothing is copied twice')

 // An edit of the same length in the same second as the checkout looks unchanged, unless the index keeps its age.
 git('config','core.trustctime','false')
 const three=await prepare('A1.3'), file=path.join(three.dir,'app/x.js'), index=path.join(git('rev-parse','--absolute-git-dir').trim(),'worktrees','A1.3','index'), then=new Date('2026-01-01T00:00:00Z')
 fs.utimesSync(file,then,then);execFileSync('git',['-C',three.dir,'add','app/x.js'])
 put(three.dir,'app/x.js','2\n');for(const f of [file,index])fs.utimesSync(f,then,then)
 assert.deepEqual(await waiting('A1.3'),['app/x.js'])

}finally{useFolders();fs.rmSync(box,{recursive:true,force:true,maxRetries:8,retryDelay:150})}
