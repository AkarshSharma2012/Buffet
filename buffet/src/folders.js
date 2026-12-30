// Gives an agent its own copy of the project, so agents cannot overwrite each other.
// A copy is a git worktree. Before a turn it gets what is new in the main folder. After a finished turn its
// changes are merged back into the main folder, uncommitted. When both changed the same lines nothing is
// overwritten: the work waits in the copy, and the agent's next turn starts with both versions to sort out.
import {execFile} from 'node:child_process'
import {createHash,randomUUID} from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import {promisify} from 'node:util'
import {chat} from './chat.js'
import {record} from './log.js'
const exec=promisify(execFile), hash=text=>createHash('sha256').update(text).digest('hex').slice(0,10)
let place
// Until this is called every agent works in the main folder.
export const useFolders=(home,cwd)=>{place=home?{home,cwd}:undefined}
// Sub agents get their own folder unless told otherwise. Orchestrators work in the main one.
export const ownFolder=p=>!!p.provider&&(p.folder?p.folder==='own':!!p.parent)
class Plain extends Error{}
async function git(dir,args,env){
 const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR)$/i.test(k)))
 const fixed=['core.hooksPath=/dev/null','core.longpaths=true','core.safecrlf=false','advice.addEmbeddedRepo=false','core.quotePath=false']
 return (await exec('git',['-C',dir,...fixed.flatMap(c=>['-c',c]),...args],{env:{...clean,LANGUAGE:'en',...env},windowsHide:true,timeout:180000,maxBuffer:64e6})).stdout
}
const line=async(...a)=>(await git(...a)).trim()
// Starting git is slow on Windows, so ask for several things at once and read what is plain text directly.
async function locate(id){
 const {home,cwd}=place
 let out
 try{out=await git(cwd,['rev-parse','--show-toplevel','--absolute-git-dir','--show-prefix','HEAD'])}
 catch(e){throw new Plain(e.code==='ENOENT'?'git is not installed':/HEAD/.test(e.stderr)?'this project has no commits yet':'this folder is not a git project')}
 const [root,gitDir,prefix,head]=out.split('\n').map(l=>l.trimEnd()), top=path.resolve(root)
 const dir=path.join(home,'folders',`${path.basename(top).replace(/[^\w-]/g,'')||'project'}-${hash(top)}`,id)
 return {top,gitDir,head,dir,cwd:path.join(dir,prefix),ref:`refs/buffet/${hash(dir)}`}
}
// The copy's own git folder and the state both sides last shared, or null when there is no copy yet.
async function present(at){
 const link=await fs.readFile(path.join(at.dir,'.git'),'utf8').catch(()=>null)
 if(!link)return null
 return {gitDir:path.resolve(at.dir,/^gitdir: (.+)$/m.exec(link)[1].trim()),base:await line(at.top,['rev-parse','--verify','-q',`${at.ref}^{tree}`]).catch(e=>{if(e.code===1)return null;throw e})}
}
// Names of its own for every step, so neither a second Buffet nor a crash can mix them up.
const spareName=at=>`${at.dir}.${process.pid}-${randomUUID().slice(0,8)}`
// Everything in a folder as a git tree, through a spare index so the user's staging is left alone.
async function snapshot(at,dir,gitDir,base){
 const spare=spareName(at), env={GIT_INDEX_FILE:spare}
 try{
  // Git reads a file again when it is as new as the index, so the copy must not look newer. Otherwise an edit of the same length right after a checkout is missed.
  const index=path.join(gitDir,'index'), age=await fs.stat(index).catch(()=>null)
  await fs.copyFile(index,spare).then(()=>fs.utimes(spare,age.atime,age.mtime)).catch(()=>{})
  // What both sides shared stays tracked, also when a new .gitignore names it. Otherwise it would look deleted.
  if(base)await git(dir,['read-tree','--reset','-i',base],env)
  await git(dir,['add','-A','--ignore-errors'],env).catch(e=>{
   // A repository without commits cannot be added. It is left out like other repositories inside this one.
   const errors=String(e.stderr).split('\n').filter(l=>/^(error|fatal):/.test(l)), empty=errors.map(l=>/'(.+?)\/?' does not have a commit checked out$/.exec(l)?.[1]).filter(Boolean)
   if(!empty.length||!errors.every(l=>empty.some(n=>l.includes(`'${n}`))))throw e
   if(dir===at.dir)at.nested=empty
  })
  const [tree,list]=await Promise.all([line(dir,['write-tree'],env),git(dir,['ls-files','-s','-z'],env)])
  if(!list&&await git(dir,['ls-tree','HEAD']))throw Error(`git sees no files in ${dir}`)
  // Repositories inside this one are links, not files. Leave them out on both sides.
  const links=list.split('\0').filter(l=>l.startsWith('160000 ')).map(l=>l.slice(l.indexOf('\t')+1))
  // Work in one that is only in the agent's folder is not copied, so it has to be mentioned.
  if(dir===at.dir)for(const l of links)if((await fs.readdir(path.join(dir,l)).catch(()=>[])).length)(at.nested??=[]).push(l)
  for(let k=0;k<links.length;k+=50)await git(dir,['update-index','--force-remove','--',...links.slice(k,k+50)],env)
  return links.length?await line(dir,['write-tree'],env):tree
 }finally{await fs.rm(spare,{force:true})}
}
const both=(at,copy)=>Promise.all([snapshot(at,at.top,at.gitDir),snapshot(at,at.dir,copy.gitDir,copy.base)])
// Files that differ between two states, each with its git status letter.
async function changed(at,from,to){
 if(from===to)return []
 const out=(await git(at.top,['diff-tree','-r','-z','--name-status','--no-renames','--ignore-submodules',from,to])).split('\0'), list=[]
 for(let k=0;k+1<out.length;k+=2)list.push({how:out[k],file:out[k+1]})
 return list
}
// Git before 2.45 merges only commits, so there each state gets a commit that no branch points to.
let wraps=false
const someone=Object.fromEntries(['AUTHOR','COMMITTER'].flatMap(w=>[[`GIT_${w}_NAME`,'Buffet'],[`GIT_${w}_EMAIL`,'buffet@localhost'],[`GIT_${w}_DATE`,'1000000000 +0000']]))
async function merge(at,base,main,mine){
 if(mine===base||mine===main)return {tree:main,clash:[]}
 if(main===base)return {tree:mine,clash:[]}
 const states=wraps?await Promise.all([base,main,mine].map(tree=>line(at.top,['commit-tree','-m','Buffet',tree],someone))):[base,main,mine]
 let out
 try{out=await git(at.top,['merge-tree','--write-tree','--name-only','--no-messages','-z',`--merge-base=${states[0]}`,states[1],states[2]])}
 catch(e){
  if(!e.stdout&&!wraps&&/expected commit type|not something we can merge/.test(e.stderr)){wraps=true;return merge(at,base,main,mine)}
  if(e.code!==1||!e.stdout)throw e
  out=e.stdout
 }
 const [tree,...files]=out.split('\0').filter(Boolean)
 return {tree,clash:[...new Set(files)]}
}
const crlf=async file=>{const b=await fs.readFile(file).catch(()=>null);return b&&!b.includes(0)&&b.includes('\r\n')?b.toString('latin1'):null}
// Put files back as they were. What cannot be put back is kept in Buffet's own folder.
async function restore(saved){
 const lost=[]
 for(const {file,bytes,mode} of saved){
  const now=await fs.readFile(file).catch(()=>null)
  if(bytes?now?.equals(bytes):!now)continue
  try{
   if(!bytes){await fs.rm(file);continue}
   await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,bytes,{mode})
  }catch{if(bytes){const safe=path.join(place.home,'set-aside',`${Date.now()}-${path.basename(file)}`);await fs.mkdir(path.dirname(safe),{recursive:true});await fs.writeFile(safe,bytes);lost.push(`${file} is now in ${safe}`)}}
 }
 return lost
}
// Change a folder's files from one snapshot to another. Git refuses, and changes nothing, if a file moved on meanwhile.
async function apply(at,dir,from,to,check){
 if(from===to)return []
 const patch=`${spareName(at)}.patch`
 try{
  const [files]=await Promise.all([changed(at,from,to),git(at.top,['diff-tree','-r','-p','--binary','--full-index','--no-renames','--ignore-submodules',`--output=${patch}`,from,to])])
  if(!files.length)return []
  if(check){
   const marks=await git(at.top,['diff-tree','-r','-p','-U0','--text','--no-renames','--ignore-submodules','-G^(<{7}|>{7}) ',from,to])
   if(/^\+(<{7}|>{7}) /m.test(marks))throw new Plain('it still has clash markers (<<<<<<<) to sort out')
   // Whatever git says, a file the agent still has was not deleted by it. A name that only changed case is fine.
   for(const {how,file} of files)if(how==='D'&&!files.some(f=>f.file!==file&&f.file.toLowerCase()===file.toLowerCase())&&(await fs.lstat(path.join(at.dir,file)).catch(()=>null))?.isFile())throw new Plain(`${file} would be deleted, but ${path.basename(at.dir)} still has it`)
  }
  // Git may write plain line endings where the folder has Windows ones, so put those back.
  const windows=[], saved=[]
  for(const {how,file} of files)if(how==='M'){const was=await crlf(path.join(dir,file));if(was)windows.push([path.join(dir,file),was])}
  // When one file cannot be written, git stops halfway with others already gone.
  // ponytail: held in memory, copy to disk first if agents ever change gigabytes at once.
  for(const {file:f} of files){const file=path.join(dir,f);saved.push({file,bytes:await fs.readFile(file).catch(e=>{if(['ENOENT','ENOTDIR','EISDIR'].includes(e.code))return null;throw e}),mode:(await fs.stat(file).catch(()=>null))?.mode})}
  try{await git(dir,['apply','--whitespace=nowarn',patch])}
  catch(e){const lost=await restore(saved);if(lost.length)throw Error(lost.join('. '));throw e}
  for(const [file,was] of windows){
   const now=await fs.readFile(file), all=!/[^\r]\n/.test(was), had=new Set(was.split('\n').filter(l=>l.endsWith('\r')).map(l=>l.slice(0,-1)))
   if(!now.includes(0)&&!now.includes('\r\n'))await fs.writeFile(file,Buffer.from(now.toString('latin1').split('\n').map((l,k,ls)=>k<ls.length-1&&(all||had.has(l))?l+'\r':l).join('\n'),'latin1'))
  }
  // A new file keeps the line endings the agent gave it.
  if(check)for(const {how,file} of files)if(how==='A'){
   const was=await crlf(path.join(at.dir,file)), now=was&&await fs.readFile(path.join(dir,file),'latin1')
   if(was&&was!==now&&was.replace(/\r\n/g,'\n')===now)await fs.writeFile(path.join(dir,file),Buffer.from(was,'latin1'))
  }
  return files.map(f=>f.file)
 }finally{await fs.rm(patch,{force:true})}
}
// One change to the project at a time, also when Buffet is open twice.
let last=Promise.resolve()
const alone=job=>{const run=()=>locked(job), next=last.then(run,run);last=next.catch(()=>{});return next}
async function locked(job){
 if(!place)return job()
 const file=path.join(place.home,'folders.lock'), until=Date.now()+120000
 for(;;){
  try{await fs.writeFile(file,String(process.pid),{flag:'wx'});break}
  catch(e){
   if(e.code==='ENOENT'){await fs.mkdir(place.home,{recursive:true});continue}
   // Windows says EPERM while the other one is just removing it.
   if(!['EEXIST','EPERM','EBUSY'].includes(e.code))throw e
  }
  const [pid,stat]=await Promise.all([fs.readFile(file,'utf8').catch(()=>''),fs.stat(file).catch(()=>null)])
  let gone=stat&&Date.now()-stat.mtimeMs>600000
  if(+pid)try{process.kill(+pid,0)}catch(e){gone||=e.code==='ESRCH'}
  if(gone)await fs.rm(file,{force:true}).catch(()=>{})
  else if(Date.now()>until)throw Error('another Buffet window is busy with this project')
  else await new Promise(r=>setTimeout(r,50))
 }
 try{return await job()}finally{await fs.rm(file,{force:true,maxRetries:5}).catch(()=>{})}
}
const keep=(at,sha)=>git(at.top,['update-ref',at.ref,sha])
// Get a folder ready for a turn: make it if needed, then add what is new in the main folder.
export const prepare=(id,{chatting=false}={})=>alone(async()=>{
 const at=await locate(id)
 let copy=await present(at)
 if(!copy?.base){
  await fs.mkdir(path.dirname(at.dir),{recursive:true})
  // Something was left half done, such as after a crash. Keep it aside and start over.
  const old=`${at.dir}.old-${Date.now()}`
  if(await fs.rename(at.dir,old).then(()=>true,e=>{if(e.code==='ENOENT')return false;throw ['EPERM','EBUSY','EACCES'].includes(e.code)?Error('a program still has its old folder open. Close it and try again'):e}))at.old=old
  // The user's own worktrees are none of our business, so no `git worktree prune` here.
  await git(at.top,['worktree','add','-f','--detach',at.dir,at.head])
  await keep(at,at.head)
  copy=await present(at)
 }
 const [main,mine]=await both(at,copy), {tree,clash}=await merge(at,copy.base,main,mine)
 if(clash.length&&chatting)return {...at,clash:[]}
 const own=await Promise.all(clash.map(f=>fs.readFile(path.join(at.dir,f)).catch(()=>null)))
 await apply(at,at.dir,mine,tree)
 // Git cannot put both versions of a picture in one file, so the agent's goes beside it.
 at.beside=[]
 for(const [k,f] of clash.entries()){
  const now=await fs.readFile(path.join(at.dir,f)).catch(()=>null)
  if(!own[k]||now?.equals(own[k])||now&&/^<{7} /m.test(now.toString('latin1')))continue
  const {dir,name,ext}=path.posix.parse(f), mine=path.posix.join(dir,`${name}.mine${ext}`)
  await fs.mkdir(path.join(at.dir,dir),{recursive:true});await fs.writeFile(path.join(at.dir,mine),own[k]);at.beside.push(mine)
 }
 if(main!==copy.base)await keep(at,main)
 if((await fs.readFile(path.join(copy.gitDir,'HEAD'),'utf8')).trim()!==at.head){
  // Let go of a branch the agent switched to, so the branch itself does not move.
  await git(at.dir,['update-ref','--no-deref','HEAD',at.head]);await git(at.dir,['reset','-q'])
 }
 await fs.mkdir(at.cwd,{recursive:true})
 return {...at,clash}
})
// Merge a folder's changes into the main one. Returns the files that arrived, or those that clash.
export const bring=id=>alone(async()=>{
 const at=await locate(id), copy=await present(at)
 if(!copy)return {files:[],clash:[]}
 const [main,mine]=await both(at,copy), {tree,clash}=await merge(at,copy.base,main,mine)
 if(clash.length)return {files:[],clash,nested:at.nested}
 const files=await apply(at,at.top,main,tree,true)
 // The main folder now has all of this work, so a failure below cannot copy it twice.
 if(mine!==copy.base)await keep(at,mine)
 await apply(at,at.dir,mine,tree)
 if(tree!==mine)await keep(at,tree)
 return {files,clash,nested:at.nested}
})
// What a folder's changes look like, for someone who has to judge them.
export const diffOf=(id,most=6000)=>alone(async()=>{
 const at=await locate(id), copy=await present(at)
 if(!copy)return ''
 const text=await git(at.top,['diff-tree','-r','-p','--stat','--no-renames','--ignore-submodules',copy.base,await snapshot(at,at.dir,copy.gitDir,copy.base)])
 return text.length>most?`${text.slice(0,most)}\n(cut short)`:text
})
// Take unfinished changes out of an agent's folder. They stay in a patch file, so nothing is gone for good.
export const setAside=(id,name)=>alone(async()=>{
 const at=await locate(id), copy=await present(at)
 if(!copy)return
 const mine=await snapshot(at,at.dir,copy.gitDir,copy.base)
 if(mine===copy.base)return
 const file=path.join(place.home,'set-aside',`${name}-${Date.now()}.patch`)
 await fs.mkdir(path.dirname(file),{recursive:true})
 await git(at.top,['diff-tree','-r','-p','--binary','--no-renames','--ignore-submodules',`--output=${file}`,copy.base,mine])
 await apply(at,at.dir,mine,copy.base)
 return file
})
// Files changed in a folder that have not reached the main one.
export const waiting=id=>alone(async()=>{
 if(!place)return []
 let at
 try{at=await locate(id)}catch(e){if(e instanceof Plain)return [];throw e}
 const copy=await present(at)
 if(!copy)return []
 if(!copy.base)throw Error('its folder was only half made')
 const files=await changed(at,copy.base,await snapshot(at,at.dir,copy.gitDir,copy.base))
 return [...files.map(f=>f.file),...(at.nested??[]).map(n=>`${n}/`)]
})
// Node removes links without following them, so a link to the real node_modules is safe here.
export const removeFolder=id=>alone(async()=>{
 if(!place)return
 let at
 try{at=await locate(id)}catch(e){if(e instanceof Plain)return;throw e}
 await fs.rm(at.dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 // Only this one. Fails when git never knew it, which is fine.
 await git(at.top,['worktree','remove','-f','-f',at.dir]).catch(()=>{})
 await git(at.top,['update-ref','-d',at.ref])
})
export const names=files=>files.length>4?`${files.slice(0,3).join(', ')} and ${files.length-3} more`:files.join(', ')
const UNKNOWN=['files Buffet could not check']
const count=files=>`${files.length} file${files.length===1?'':'s'}`
const reason=e=>e instanceof Plain?e.message:String(e?.stderr||e?.message||'unknown error').trim().split('\n').at(-1).slice(0,160)
// Bring work over and say what happened, on the panel and for the orchestrator.
export async function deliver(panel){
 let note,ok=true
 try{
  const {files,clash,nested}=await bring(panel.id)
  panel.waiting=clash.length?(await waiting(panel.id)).length:0
  if(nested?.length)panel.lines.push(`■ ${names(nested)} is a git repository of its own, so Buffet does not copy it. It stays in ${panel.id}'s folder`)
  if(clash.length){
   ok=false
   note=`Nothing was copied to the main folder: ${names(clash)} also changed there. The work is safe in ${panel.id}'s own folder. Ask ${panel.id} to sort out the clash and it will get both versions`
  }else if(files.length)note=`${count(files)} copied to the main folder: ${names(files)}`
 }catch(e){
  ok=false
  // Unknown is not nothing: someone must look before the folder may go.
  panel.waiting=(await waiting(panel.id).catch(()=>UNKNOWN)).length||1
  note=`Nothing was copied to the main folder: ${reason(e)}. The work is safe in ${panel.id}'s own folder`
 }
 if(note){panel.lines.push(`${ok?'→':'■'} ${note}`);record(panel.id,ok?'info':'fail',note)}
 return {ok,note}
}
const rules=(at,main)=>`[Your folder, set by Buffet]
You work in your own copy of the project: ${at.cwd}
The main folder is ${main}. When you finish, Buffet copies your changes there and leaves them uncommitted. Change files only inside your copy, even if a message names a path in the main folder.
Do not commit, push, switch branches or open pull requests here. If you are asked to, say that your orchestrator can do it once your changes are in the main folder.
Files that git ignores, such as node_modules or .env, are not in your copy. Install what you need, and say so if something else is missing.
[End of your folder]`
// A turn for any agent. Same shape as chat(), which does the talking.
export async function work(panel,text,opts={}){
 const {send=chat,show=`❯ ${text}`,hold=false,...rest}=opts
 panel.outcome=''
 if(!place||!ownFolder(panel)){moved(panel,place?.cwd);return send(panel,text,{...rest,show})}
 const chatting=panel.tasked==='Chat'
 if(show!=null)panel.lines.push(show)
 panel.halt=false;panel.syncing='getting its folder ready';panel.started=Date.now()
 let at
 try{at=await prepare(panel.id,{chatting})}
 catch(e){
  // Held work must not touch the main folder, so without a folder of its own there is no turn.
  if(hold||!(e instanceof Plain)){
   const why=`Could not get ${panel.id}'s folder ready: ${reason(e)}${hold?'':`. /folder ${panel.id} shared lets it use the main folder`}`
   panel.lines.push(`✗ ${why}`);record(panel.id,'fail',why)
   return 1
  }
  if(!panel.warned)panel.lines.push(`■ ${panel.id} uses the main folder, because ${e.message}`)
  panel.warned=true
 }finally{panel.syncing=null}
 if(panel.halt)return -1
 moved(panel,at?.cwd??place.cwd)
 if(!at)return send(panel,text,{...rest,show:null})
 if(at.old)panel.lines.push(`■ ${panel.id}'s folder was left half done, so it has a new one. The old one is ${at.old}`)
 const parts=[]
 if(!panel.session)parts.push(rules(at,place.cwd))
 if(at.clash.length){
  panel.lines.push(`■ Both versions of ${names(at.clash)} are in its folder to sort out`)
  parts.push(`[Buffet: these files changed both in your copy and in the main folder: ${at.clash.join(', ')}. Your copy now has both versions. Where git could not join them, <<<<<<< markers show the main folder's lines first and yours second. ${at.beside.length?`For files that cannot hold both, your version is beside them: ${at.beside.join(', ')}. `:''}Sort these out first, keep what both sides intended, and remove every marker${at.beside.length?' and every .mine file':''}.]`)
 }
 const code=await send(panel,[...parts,text].join('\n\n'),{...rest,show:null,cwd:at.cwd})
 if(chatting)return code
 panel.syncing='copying its work over'
 try{
  if(hold)panel.waiting=(await waiting(panel.id).catch(()=>UNKNOWN)).length
  else if(code===0)panel.outcome=(await deliver(panel)).note??''
  else{
   const left=await waiting(panel.id).catch(()=>UNKNOWN)
   panel.waiting=left.length
   if(left.length){
    panel.outcome=`${count(left)} stay${left.length===1?'s':''} in ${panel.id}'s own folder: ${names(left)}`
    panel.lines.push(`■ ${panel.outcome}. They are copied after its next finished turn, or now with /bring ${panel.id}`)
   }
  }
 }finally{panel.syncing=null}
 return code
}
// A conversation belongs to the folder it started in, so a new folder needs a new one.
function moved(panel,cwd){
 if(panel.session&&panel.at!==undefined&&panel.at!==cwd){
  panel.lines.push('■ Now in another folder. It starts fresh and does not remember the messages above')
  delete panel.session;delete panel.briefed;delete panel.seen
 }
 panel.at=cwd
}
