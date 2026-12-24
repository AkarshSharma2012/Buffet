// Gives an agent its own copy of the project, so agents cannot overwrite each other.
// A copy is a git worktree. Before a turn it gets what is new in the main folder. After a finished turn its
// changes are merged back into the main folder, uncommitted. When both changed the same lines nothing is
// overwritten: the work waits in the copy, and the agent's next turn starts with both versions to sort out.
import {execFile} from 'node:child_process'
import {createHash} from 'node:crypto'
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
 return (await exec('git',['-C',dir,...fixed.flatMap(c=>['-c',c]),...args],{env:{...clean,...env},windowsHide:true,timeout:180000,maxBuffer:64e6})).stdout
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
 return {gitDir:path.resolve(at.dir,/^gitdir: (.+)$/m.exec(link)[1].trim()),base:await line(at.top,['rev-parse','--verify','-q',`${at.ref}^{tree}`])}
}
// Everything in a folder as a git tree, through a spare index so the user's staging is left alone.
async function snapshot(at,dir,gitDir){
 const spare=`${at.dir}.${dir===at.top?'main':'mine'}`, env={GIT_INDEX_FILE:spare}
 try{
  await fs.copyFile(path.join(gitDir,'index'),spare).catch(()=>{})
  await git(dir,['add','-A'],env)
  const [tree,list]=await Promise.all([line(dir,['write-tree'],env),git(dir,['ls-files','-s','-z'],env)])
  // Repositories inside this one are links, not files. Leave them out on both sides.
  const links=list.split('\0').filter(l=>l.startsWith('160000 ')).map(l=>l.slice(l.indexOf('\t')+1))
  for(let k=0;k<links.length;k+=50)await git(dir,['update-index','--force-remove','--',...links.slice(k,k+50)],env)
  return links.length?await line(dir,['write-tree'],env):tree
 }finally{await fs.rm(spare,{force:true})}
}
const both=(at,copy)=>Promise.all([snapshot(at,at.top,at.gitDir),snapshot(at,at.dir,copy.gitDir)])
// Files that differ between two states, each with its git status letter.
async function changed(at,from,to){
 if(from===to)return []
 const out=(await git(at.top,['diff-tree','-r','-z','--name-status','--no-renames','--ignore-submodules',from,to])).split('\0'), list=[]
 for(let k=0;k+1<out.length;k+=2)list.push({how:out[k],file:out[k+1]})
 return list
}
async function merge(at,base,main,mine){
 if(mine===base||mine===main)return {tree:main,clash:[]}
 if(main===base)return {tree:mine,clash:[]}
 let out
 try{out=await git(at.top,['merge-tree','--write-tree','--name-only','--no-messages','-z',`--merge-base=${base}`,main,mine])}
 catch(e){if(e.code!==1||!e.stdout)throw e;out=e.stdout}
 const [tree,...files]=out.split('\0').filter(Boolean)
 return {tree,clash:[...new Set(files)]}
}
const crlf=async file=>{const b=await fs.readFile(file).catch(()=>null);return b&&!b.includes(0)&&b.includes('\r\n')?b.toString('latin1'):null}
// Change a folder's files from one snapshot to another. Git refuses, and changes nothing, if a file moved on meanwhile.
async function apply(at,dir,from,to,check){
 if(from===to)return []
 const patch=`${at.dir}.patch`
 try{
  const [files]=await Promise.all([changed(at,from,to),git(at.top,['diff-tree','-r','-p','--binary','--full-index','--no-renames','--ignore-submodules',`--output=${patch}`,from,to])])
  if(!files.length)return []
  if(check){
   const text=await fs.readFile(patch,'latin1')
   if(/^\+<{7} /m.test(text)&&/^\+>{7} /m.test(text))throw new Plain('it still has clash markers (<<<<<<<) to sort out')
  }
  // Git may write plain line endings where the folder has Windows ones, so put those back.
  const windows=[]
  for(const {how,file} of files)if(how==='M'){const was=await crlf(path.join(dir,file));if(was&&!/[^\r]\n/.test(was))windows.push(path.join(dir,file))}
  await git(dir,['apply','--whitespace=nowarn',patch])
  for(const file of windows){
   const now=await fs.readFile(file)
   if(!now.includes(0)&&!now.includes('\r\n'))await fs.writeFile(file,Buffer.from(now.toString('latin1').replace(/\n/g,'\r\n'),'latin1'))
  }
  return files.map(f=>f.file)
 }finally{await fs.rm(patch,{force:true})}
}
// One change to the project at a time.
let last=Promise.resolve()
const alone=job=>{const next=last.then(job,job);last=next.catch(()=>{});return next}
const keep=(at,sha)=>git(at.top,['update-ref',at.ref,sha])
// Get a folder ready for a turn: make it if needed, then add what is new in the main folder.
export const prepare=(id,{chatting=false}={})=>alone(async()=>{
 const at=await locate(id)
 let copy=await present(at)
 if(!copy){
  await fs.mkdir(path.dirname(at.dir),{recursive:true})
  await git(at.top,['worktree','prune'])
  await git(at.top,['worktree','add','--detach',at.dir,at.head])
  await keep(at,at.head)
  copy=await present(at)
 }
 const [main,mine]=await both(at,copy), {tree,clash}=await merge(at,copy.base,main,mine)
 if(clash.length&&chatting)return {...at,clash:[]}
 await apply(at,at.dir,mine,tree)
 if(main!==copy.base)await keep(at,main)
 if((await fs.readFile(path.join(copy.gitDir,'HEAD'),'utf8')).trim()!==at.head)await git(at.dir,['reset','-q',at.head])
 await fs.mkdir(at.cwd,{recursive:true})
 return {...at,clash}
})
// Merge a folder's changes into the main one. Returns the files that arrived, or those that clash.
export const bring=id=>alone(async()=>{
 const at=await locate(id), copy=await present(at)
 if(!copy)return {files:[],clash:[]}
 const [main,mine]=await both(at,copy), {tree,clash}=await merge(at,copy.base,main,mine)
 if(clash.length)return {files:[],clash}
 const files=await apply(at,at.top,main,tree,true)
 // The main folder now has all of this work, so a failure below cannot copy it twice.
 if(mine!==copy.base)await keep(at,mine)
 await apply(at,at.dir,mine,tree)
 if(tree!==mine)await keep(at,tree)
 return {files,clash}
})
// What a folder's changes look like, for someone who has to judge them.
export const diffOf=(id,most=6000)=>alone(async()=>{
 const at=await locate(id), copy=await present(at)
 if(!copy)return ''
 const text=await git(at.top,['diff-tree','-r','-p','--stat','--no-renames','--ignore-submodules',copy.base,await snapshot(at,at.dir,copy.gitDir)])
 return text.length>most?`${text.slice(0,most)}\n(cut short)`:text
})
// Files changed in a folder that have not reached the main one.
export const waiting=id=>alone(async()=>{
 if(!place)return []
 let at
 try{at=await locate(id)}catch{return []}
 const copy=await present(at)
 return copy?(await changed(at,copy.base,await snapshot(at,at.dir,copy.gitDir))).map(f=>f.file):[]
})
// Node removes links without following them, so a link to the real node_modules is safe here.
export const removeFolder=id=>alone(async()=>{
 if(!place)return
 let at
 try{at=await locate(id)}catch{return}
 await fs.rm(at.dir,{recursive:true,force:true,maxRetries:8,retryDelay:150})
 await git(at.top,['worktree','prune'])
 await git(at.top,['update-ref','-d',at.ref])
})
export const names=files=>files.length>4?`${files.slice(0,3).join(', ')} and ${files.length-3} more`:files.join(', ')
const count=files=>`${files.length} file${files.length===1?'':'s'}`
const reason=e=>e instanceof Plain?e.message:String(e?.stderr||e?.message||'unknown error').trim().split('\n').at(-1).slice(0,160)
// Bring work over and say what happened, on the panel and for the orchestrator.
export async function deliver(panel){
 let note,ok=true
 try{
  const {files,clash}=await bring(panel.id)
  panel.waiting=clash.length?(await waiting(panel.id)).length:0
  if(clash.length){
   ok=false
   note=`Nothing was copied to the main folder: ${names(clash)} also changed there. The work is safe in ${panel.id}'s own folder. Ask ${panel.id} to sort out the clash and it will get both versions`
  }else if(files.length)note=`${count(files)} copied to the main folder: ${names(files)}`
 }catch(e){
  ok=false
  panel.waiting=(await waiting(panel.id).catch(()=>[])).length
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
  if(!(e instanceof Plain)){
   const why=`Could not get ${panel.id}'s folder ready: ${reason(e)}. /folder ${panel.id} shared lets it use the main folder`
   panel.lines.push(`✗ ${why}`);record(panel.id,'fail',why)
   return 1
  }
  if(!panel.warned)panel.lines.push(`■ ${panel.id} uses the main folder, because ${e.message}`)
  panel.warned=true
 }finally{panel.syncing=null}
 if(panel.halt)return -1
 moved(panel,at?.cwd??place.cwd)
 if(!at)return send(panel,text,{...rest,show:null})
 const parts=[]
 if(!panel.session)parts.push(rules(at,place.cwd))
 if(at.clash.length){
  panel.lines.push(`■ Both versions of ${names(at.clash)} are in its folder to sort out`)
  parts.push(`[Buffet: these files changed both in your copy and in the main folder: ${at.clash.join(', ')}. Your copy now has both versions. Where git could not join them, <<<<<<< markers show the main folder's lines first and yours second. Sort these out first, keep what both sides intended, and remove every marker.]`)
 }
 const code=await send(panel,[...parts,text].join('\n\n'),{...rest,show:null,cwd:at.cwd})
 if(chatting)return code
 panel.syncing='copying its work over'
 try{
  if(hold)panel.waiting=(await waiting(panel.id).catch(()=>[])).length
  else if(code===0)panel.outcome=(await deliver(panel)).note??''
  else{
   const left=await waiting(panel.id).catch(()=>[])
   panel.waiting=left.length
   if(left.length){
    panel.outcome=`${count(left)} stay in ${panel.id}'s own folder: ${names(left)}`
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
