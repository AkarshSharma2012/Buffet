// Real terminals inside the window. Claude Code and Codex run in one like in any other terminal.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import pty from 'node-pty'
const win=process.platform==='win32'
const find=name=>(process.env.PATH??process.env.Path??'').split(path.delimiter).filter(Boolean).some(dir=>(win?['.exe','.cmd','.ps1']:['']).some(ext=>{try{return fs.statSync(path.join(dir,name+ext)).isFile()}catch{return false}}))
const KNOWN=[['claude','Claude Code'],['codex','Codex'],['gemini','Gemini'],['jcode','jcode']]
let found
export const tools=()=>found??=KNOWN.filter(([id])=>find(id)).map(([id,name])=>({id,name}))
const shellOf=()=>win?find('pwsh')?'pwsh.exe':'powershell.exe':process.env.SHELL||'/bin/bash'
export function newTerminals(tell){
 const all=new Map();let count=0
 return {
  open(tool,cols,rows,cwd){
   const run=KNOWN.find(([id])=>id===tool)?.[0], shell=shellOf(), args=win?['-NoLogo',...run?['-NoExit','-Command',run]:[]]:run?['-ic',`${run}; exec ${shell} -i`]:['-i']
   const id=++count, p=pty.spawn(shell,args,{name:'xterm-256color',cols:cols||80,rows:rows||24,cwd:cwd??os.homedir(),env:{...process.env,TERM_PROGRAM:'Buffet'}})
   all.set(id,p)
   p.onData(data=>tell('terminal',{id,data}));p.onExit(()=>{if(all.delete(id))tell('terminal',{id,over:true})})
   return id
  },
  write:(id,data)=>{all.get(id)?.write(String(data))},
  size:(id,cols,rows)=>{if(cols>1&&rows>0)try{all.get(id)?.resize(Math.floor(cols),Math.floor(rows))}catch{}},
  close(id){const p=all.get(id);all.delete(id);try{p?.kill()}catch{}},
  end(){for(const id of [...all.keys()])this.close(id)}
 }
}
