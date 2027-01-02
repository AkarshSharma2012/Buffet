// Files, search and Git of the open project.
import {execFile} from 'node:child_process'
import {isUtf8} from 'node:buffer'
import fs from 'node:fs'
import path from 'node:path'
const BIG=4_000_000, PICTURES={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.ico':'image/x-icon','.avif':'image/avif'}
const SKIP=new Set(['.git','node_modules'])
export function newProject(root,tell){
 // Names from the page are always inside the project, with / between folders.
 const inside=name=>{const full=path.resolve(root,String(name));if(full!==root&&!full.startsWith(root.endsWith(path.sep)?root:root+path.sep))throw Error('That is outside the project');return full}
 const git=(args,{ok=[0],input}={})=>new Promise((done,fail)=>{
  const child=execFile('git',['-c','core.quotePath=false',...args],{cwd:root,windowsHide:true,maxBuffer:128e6,timeout:120000,env:{...process.env,GIT_TERMINAL_PROMPT:'0',LANGUAGE:'en',GIT_LITERAL_PATHSPECS:'1'}},(error,out,err)=>{
   if(!error||ok.includes(error.code))return done(out)
   fail(Error(error.code==='ENOENT'?'Git is not installed':(err||out||error.message).trim().split('\n').slice(-3).join('\n')))
  })
  if(input!=null)child.stdin.end(input)
 })
 let known
 async function list(){
  if(known)return known
  let names
  try{names=[...new Set((await git(['ls-files','-co','--exclude-standard','-z'])).split('\0').filter(Boolean))]}
  catch{
   names=[]
   const walk=async dir=>{for(const e of await fs.promises.readdir(path.join(root,dir),{withFileTypes:true}).catch(()=>[])){if(names.length>20000)return;const name=dir?`${dir}/${e.name}`:e.name;if(e.isDirectory()){if(!SKIP.has(e.name))await walk(name)}else names.push(name)}}
   await walk('')
  }
  return known=names
 }
 const calls={
  list,
  async dir(name){
   const all=await fs.promises.readdir(inside(name),{withFileTypes:true})
   const rows=await Promise.all(all.filter(e=>e.name!=='.git').map(async e=>({name:e.name,dir:e.isDirectory()||e.isSymbolicLink()&&await fs.promises.stat(path.join(inside(name),e.name)).then(s=>s.isDirectory(),()=>false)})))
   return rows.sort((a,b)=>b.dir-a.dir||a.name.localeCompare(b.name,undefined,{numeric:true}))
  },
  async read(name){
   const file=inside(name), stat=await fs.promises.stat(file), kind=PICTURES[path.extname(file).toLowerCase()]
   if(stat.isDirectory())throw Error('That is a folder')
   if(stat.size>BIG*(kind?5:1))return {big:stat.size}
   const data=await fs.promises.readFile(file)
   if(kind)return {picture:`data:${kind};base64,${data.toString('base64')}`}
   // Saving a file that is not plain text would damage it.
   if(data.includes(0)||!isUtf8(data))return {binary:true}
   const text=data.toString('utf8'), bom=text.startsWith('\ufeff')
   return {text:bom?text.slice(1):text,bom,at:stat.mtimeMs}
  },
  // `at` is when the file was last changed as far as the editor knows. An agent may have been faster.
  async write(name,text,{at,bom}={}){
   const file=inside(name)
   if(at!=null){const now=await fs.promises.stat(file).then(s=>s.mtimeMs,()=>null);if(now!=null&&now!==at)return {clash:true}}
   await fs.promises.writeFile(file,(bom?'\ufeff':'')+text)
   return {at:(await fs.promises.stat(file)).mtimeMs}
  },
  async make(name,dir){
   const file=inside(name)
   if(fs.existsSync(file))throw Error('That name is taken')
   if(dir)await fs.promises.mkdir(file,{recursive:true})
   else{await fs.promises.mkdir(path.dirname(file),{recursive:true});await fs.promises.writeFile(file,'',{flag:'wx'})}
  },
  async rename(from,to){
   const a=inside(from),b=inside(to)
   if(fs.existsSync(b)&&a.toLowerCase()!==b.toLowerCase())throw Error('That name is taken')
   await fs.promises.mkdir(path.dirname(b),{recursive:true});await fs.promises.rename(a,b)
  },
  async search(text,{exact}={}){
   if(!text)return {files:[],more:false}
   const repo=await git(['rev-parse','--is-inside-work-tree']).then(()=>true,()=>false)
   const out=await git(['grep','-n','-I','-F','-z','--full-name',...exact?[]:['-i'],...repo?['--untracked']:['--no-index','--exclude-standard'],'-m','30','-e',text,'--','.'].filter(a=>repo||a!=='--full-name'),{ok:[0,1]})
   const prefix=repo?(await git(['rev-parse','--show-prefix'])).trim():'', files=new Map();let n=0
   for(const row of out.split('\n')){
    const [name,line,...rest]=row.split('\0');if(!rest.length)continue
    if(++n>1500)break
    const short=prefix&&name.startsWith(prefix)?name.slice(prefix.length):name
    if(!files.has(short))files.set(short,[])
    files.get(short).push({line:+line,text:rest.join('').trim().slice(0,240)})
   }
   return {files:[...files].map(([path,hits])=>({path,hits})),more:n>1500}
  },
  async changes(){
   let out
   try{out=await git(['status','--porcelain=v2','--branch','--no-renames','-uall','-z','--','.'])}catch(error){return {none:/not a git repo/i.test(error.message)?'This folder is not a Git project':error.message}}
   const prefix=(await git(['rev-parse','--show-prefix'])).trim(), files=[], info={branch:'',ahead:0,behind:0,upstream:false}
   for(const row of out.split('\0')){
    if(row.startsWith('# branch.head '))info.branch=row.slice(14)
    else if(row.startsWith('# branch.upstream '))info.upstream=true
    else if(row.startsWith('# branch.ab ')){const [,a,b]=/\+(\d+) -(\d+)/.exec(row);info.ahead=+a;info.behind=+b}
    else{
     const m=/^1 (..) (?:\S+ ){6}([^]*)$/.exec(row)??/^u (..) (?:\S+ ){8}([^]*)$/.exec(row)??/^(\?) ([^]*)$/.exec(row)
     if(!m)continue
     const [,xy,name]=m, kind=row[0]==='u'?'clash':xy==='?'?'new':xy[1]==='D'||xy==='D.'?'deleted':xy[0]==='A'?'new':'changed'
     files.push({path:prefix&&name.startsWith(prefix)?name.slice(prefix.length):name,kind})
    }
   }
   return {...info,files}
  },
  // The file as it was at the last commit.
  async before(name){inside(name);return git(['show',`HEAD:./${String(name)}`]).catch(()=>'')},
  async commit(message,names){
   if(!String(message).trim())throw Error('Write what changed first')
   if(!names.length)throw Error('Pick a file first')
   for(const n of names)inside(n)
   const list=names.join('\0')
   await git(['add','-A','--pathspec-from-file=-','--pathspec-file-nul'],{input:list})
   await git(['commit','-m',String(message),'--only','--pathspec-from-file=-','--pathspec-file-nul'],{input:list})
   return (await git(['log','-1','--format=%h'])).trim()
  },
  async push(){
   const branch=(await git(['branch','--show-current'])).trim();if(!branch)throw Error('There is no branch to push')
   const up=await git(['rev-parse','--abbrev-ref','@{u}']).then(()=>true,()=>false)
   await git(up?['push']:['push','-u','origin',branch])
  },
  pull:()=>git(['pull','--ff-only']).then(()=>{}),
  async branches(){const out=await git(['branch','--sort=-committerdate','--format=%(refname:short)']);return out.split('\n').filter(b=>b&&!b.startsWith('('))},
  async branch(name,make){if(/^-|^$/.test(name))throw Error('That is no name for a branch');await git(make?['switch','-c',String(name)]:['switch',String(name)])}
 }
 async function discard(files,trash){
  const old=[]
  for(const f of files){
   const full=inside(f.path)
   if(await git(['cat-file','-e',`HEAD:./${f.path}`]).then(()=>true,()=>false))old.push(f.path)
   else{await git(['rm','--cached','-q','--ignore-unmatch','--',f.path]);if(fs.existsSync(full))await trash(full)}
  }
  if(old.length)await git(['restore','--source=HEAD','--staged','--worktree','--pathspec-from-file=-','--pathspec-file-nul'],{input:old.join('\0')})
 }
 // Agents change files all the time, so the window hears about it at most a few times a second.
 let watcher,timer;const touched=new Set()
 try{
  watcher=fs.watch(root,{recursive:true},(_,name)=>{
   const file=String(name??'').replaceAll('\\','/')
   if(/(^|\/)node_modules\//.test(file)||/(^|\/)\.git\//.test(file)&&!/\.git\/(HEAD|index|refs\/.*[^k])$/.test(file)||/\.lock$/.test(file))return
   touched.add(file)
   timer??=setTimeout(()=>{timer=null;known=null;const names=[...touched];touched.clear();tell('files',names.length>300?['']:names)},250)
  });watcher.on('error',()=>{})
 }catch{}
 return {calls,inside,discard,close(){clearTimeout(timer);watcher?.close()}}
}
