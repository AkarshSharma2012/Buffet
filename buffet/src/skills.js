// Skills the user installed for jcode or Claude, so /autopilot and the like work in Buffet too.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
let known
export function skills(roots=[process.cwd(),os.homedir()]){
 if(known&&!arguments.length)return known
 const found=new Map()
 for(const root of roots)for(const kind of ['.jcode','.agents','.claude']){
  let names=[]
  try{names=fs.readdirSync(path.join(root,kind,'skills'))}catch{}
  for(const name of names){
   if(!/^[\w-]+$/.test(name)||found.has(name.toLowerCase()))continue
   const file=path.join(root,kind,'skills',name,'SKILL.md')
   let text
   try{text=fs.readFileSync(file,'utf8').slice(0,4000)}catch{continue}
   const desc=/^description:[ \t]*(?:[>|][+-]?[ \t]*\r?\n[ \t]+)?["']?(.+)/m.exec(text)?.[1]??''
   found.set(name.toLowerCase(),{name:name.toLowerCase(),file,desc:desc.replace(/["']?\s*$/,'').split(/(?<=\.) /)[0].slice(0,70)})
  }
 }
 return arguments.length?found:known=found
}
export function skillPrompt(skill,request,chief){
 return `Use the skill "${skill.name}". Read ${skill.file} first and follow it.${chief?' Where it would start agents or edit files, use your task board and Buffet agents instead, and give them the path of the skill if they need it.':''}\n${request?`The request: ${request}`:'There is no request with it, so ask what it should do if that is not clear.'}`
}
