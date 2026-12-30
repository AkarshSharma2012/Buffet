// Reads and writes config.json, which the user may edit by hand and several Buffet windows share.
import fs from 'node:fs'
import path from 'node:path'
const first=()=>({repo:'',accounts:[{id:'A1',provider:'openai',account:'default',total:30},{id:'B1',provider:'claude',account:'default',total:30}],
 budget:20,maxOpen:5,limit:3,reviewers:2,requireCI:true})
const parse=text=>{const c=JSON.parse(text.replace(/^\ufeff/,''));if(!c||typeof c!=='object'||Array.isArray(c))throw Error('not settings');return c}
// Always gives settings Buffet can start with. A file that makes no sense is kept under another name, and `trouble` says so.
export function loadConfig(file){
 if(!fs.existsSync(file))fs.writeFileSync(file,JSON.stringify(first(),null,2),{mode:0o600,flag:'wx'})
 const text=fs.readFileSync(file,'utf8')
 let config, trouble
 try{config=parse(text)}catch{
  const kept=`config.broken-${Date.now()}.json`
  fs.renameSync(file,path.join(path.dirname(file),kept))
  config={};trouble=`config.json could not be read. It is kept as ${kept}, and Buffet started with normal settings`
 }
 for(const [k,v] of Object.entries(first()))config[k]??=v
 if(typeof config.repo!=='string')config.repo=''
 for(const k of ['settings','limits'])if(config[k]!=null&&(typeof config[k]!=='object'||Array.isArray(config[k])))delete config[k]
 config.accounts=Array.isArray(config.accounts)?config.accounts.filter(a=>typeof a?.id==='string'&&typeof a.provider==='string'):[]
 if(!config.accounts.length)config.accounts=first().accounts
 return {config,trouble}
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
// Another window may have saved too, so only what changed in this one goes over what is in the file.
// ponytail: lists such as the sub agents go over as a whole, so the window that changes them last wins.
export function merge(disk,was,mine,deep=['settings','limits']){
 const out={...disk}
 for(const k of new Set([...Object.keys(was),...Object.keys(mine)])){
  if(same(was[k],mine[k]))continue
  if(k==='today')out[k]=addUp(disk[k]??{},was[k]??{},mine[k]??{})
  else if(deep.includes(k))out[k]=merge(disk[k]??{},was[k]??{},mine[k]??{},[])
  else if(k in mine)out[k]=mine[k];else delete out[k]
 }
 return out
}
// What each agent used today, by this window and the others together. A day that is still to come was written while the clock was wrong.
function addUp(disk,was,mine){
 const out={...disk}, today=new Date().toLocaleDateString('sv')
 for(const id of Object.keys(was))if(!(id in mine))delete out[id]
 for(const [id,now] of Object.entries(mine)){
  const there=disk[id], before=was[id]?.day===now.day?was[id]:{}
  out[id]=there?.day>now.day&&there.day<=today?there:there?.day!==now.day?now:Object.fromEntries(Object.entries(now).map(([k,n])=>[k,typeof n==='number'?n+(there[k]??0)-(before[k]??0):n]))
 }
 return out
}
// `was` is what this window saved or loaded last. Throws when the file is held by another program.
export function saveMerged(file,was,mine){
 let disk
 try{disk=parse(fs.readFileSync(file,'utf8'))}catch(error){if(error.code&&error.code!=='ENOENT')throw error}
 // Write beside it first, so a crash halfway cannot damage the file.
 fs.writeFileSync(file+'.new',JSON.stringify(disk?merge(disk,was,mine):mine,null,2),{mode:0o600})
 fs.renameSync(file+'.new',file)
}
