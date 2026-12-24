// The user's files survive whatever an agent does in its own folder.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {useFolders,waiting,work} from '../src/folders.js'
const box=fs.mkdtempSync(path.join(os.tmpdir(),'buffet-keep-')), main=path.join(box,'proj'), home=path.join(box,'home')
const git=(dir,...a)=>execFileSync('git',['-C',dir,'-c','user.name=T','-c','user.email=t@localhost',...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
const put=(dir,f,text)=>{fs.mkdirSync(path.dirname(path.join(dir,f)),{recursive:true});fs.writeFileSync(path.join(dir,f),text)}
const get=f=>fs.readFileSync(path.join(main,f),'utf8')
let sent
const p={id:'A1.1',parent:'A1',provider:'claude',lines:[]}, turn=fn=>work(p,'x',{send:async(_,text,o)=>{sent={text,cwd:o.cwd};p.session='s';fn(o.cwd);return 0}})
try{
 fs.mkdirSync(main);git(main,'init','-q')
 put(main,'.gitignore','*.log\n');put(main,'a.txt','1\n2\n3\n');put(main,'z.txt','1\n2\n3\n');put(main,'pic.png','\0old');git(main,'add','-A');git(main,'commit','-qm','one')
 git(main,'checkout','-qb','dev');git(main,'commit','-qm','dev only','--allow-empty');const dev=git(main,'rev-parse','dev');git(main,'checkout','-q','-')
 // Untracked, force added, and not committed anywhere: these exist only here.
 put(main,'.env','KEY=1\n');put(main,'data/db.txt','rows\n');put(main,'site/index.html','mine\n');put(main,'keep.log','log\n');git(main,'add','-f','keep.log');useFolders(home,main)
 await turn(cwd=>{
  git(cwd,'checkout','-q','-f','dev');put(cwd,'.gitignore','*.log\n.env\ndata/\ncache/\n');put(cwd,'run.bat','@echo off\r\n');put(cwd,'tool/x.js','x\n');git(path.join(cwd,'tool'),'init','-q');git(path.join(cwd,'site'),'init','-q')
 })
 assert.deepEqual([get('.env'),get('data/db.txt'),get('keep.log'),get('site/index.html'),get('run.bat')],['KEY=1\n','rows\n','log\n','mine\n','@echo off\r\n'])
 assert.match(p.lines.join('\n'),/tool is a git repository of its own/);assert.deepEqual(await waiting('A1.1'),['tool/'])
 // Git stops halfway when a file cannot be written. Everything goes back, with the user's own lines.
 put(main,'cache/x','user\n');put(main,'z.txt','1\n2\n3\nuser line\n')
 await turn(cwd=>{put(cwd,'a.txt','agent\n2\n3\n');put(cwd,'cache','file\n');put(cwd,'z.txt','agent\n2\n3\nuser line\n')})
 assert.equal(git(main,'rev-parse','dev'),dev,'the branch did not move')
 assert.deepEqual([get('a.txt'),get('z.txt'),get('cache/x')],['1\n2\n3\n','1\n2\n3\nuser line\n','user\n']);assert.match(p.lines.at(-1),/Nothing was copied/);assert.ok(p.waiting>=3)
 // Two versions of a picture: the agent gets both.
 await turn(cwd=>{fs.rmSync(path.join(cwd,'cache'));put(cwd,'pic.png','\0agent');put(main,'pic.png','\0user')})
 assert.match(p.lines.at(-1),/pic\.png also changed there/)
 await turn(cwd=>{assert.deepEqual(['pic.png','pic.mine.png'].map(f=>fs.readFileSync(path.join(cwd,f),'utf8')),['\0user','\0agent']);fs.rmSync(path.join(cwd,'pic.mine.png'))})
 assert.match(sent.text,/beside them: pic\.mine\.png/);assert.equal(get('pic.png'),'\0user');assert.equal(get('a.txt'),'agent\n2\n3\n');assert.ok(!fs.existsSync(path.join(main,'pic.mine.png')))
}finally{useFolders();fs.rmSync(box,{recursive:true,force:true,maxRetries:8,retryDelay:150})}
