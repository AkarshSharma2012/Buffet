import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {startUI} from './ui.js'

const home = path.join(os.homedir(), '.buffet')
fs.mkdirSync(home,{recursive:true,mode:0o700})
const file = path.join(home,'config.json')
if (!fs.existsSync(file)) fs.writeFileSync(file,JSON.stringify({
  repo:'', accounts:[{id:'A1',provider:'openai',account:'default',total:30},
    {id:'B1',provider:'claude',account:'default',total:30}],
  budget:20, maxOpen:5, limit:3, reviewers:2, requireCI:true
},null,2),{mode:0o600,flag:'wx'})
const config = JSON.parse(fs.readFileSync(file,'utf8'))
const panels = new Map(config.accounts.map(a=>[a.id,{...a,left:a.total,lines:['Ready']}]))
const queue = {lines:['0 waiting',file]}
panels.set('Queue',queue)
import {dispatch} from './dispatch.js'
import {drain} from './queue.js'
let active
function submit(line){
  if(line==='/stop')return active?.abort()
  if(active||line.startsWith('/')||!config.repo)return queue.lines.push('Busy or missing config: '+file)
  active=new AbortController()
  dispatch({finish:ctx=>drain(ctx,home),config,panels,goal:line,signal:active.signal})
    .then(()=>queue.lines.push('Batch complete'))
    .catch(()=>{active.abort();queue.lines.push('Stopped. Check provider, budget and GitHub.')})
    .finally(()=>active=null)
}
if(process.stdin.isTTY && process.stdout.isTTY) startUI({config,home,panels,submit})
else console.log('BUFFET |',...panels.keys())
