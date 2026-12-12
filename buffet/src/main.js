#!/usr/bin/env node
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
const queue = restoreQueue(home,config.repo)
queue.lines.push(file)
panels.set('Queue',queue)
import {dispatch,resumeReviews,postGoal,claimRemote} from './dispatch.js'
import {drain,restoreQueue} from './queue.js'
import {sharing} from './share.js'
import {localKey} from './github.js'
config.share=sharing(home,config)
import {undo} from './undo.js'
let active
function submit(line){
  if(line==='/stop')return active?.abort()
  if(line.startsWith('/share ')){
    queue.lines.push('Team grants only. Never share subscription logins.')
    return config.share.command(line).then(value=>{
      if(line.startsWith('/share give ')){
        queue.invite=value
        setTimeout(()=>delete queue.invite,30000).unref()
      }else queue.lines.push(value)
    }).catch(()=>queue.lines.push('Sharing failed'))
  }
  const revert=/^\/undo (\d+)$/.exec(line)
  if(line==='/key')return queue.lines.push('Public claim key: '+localKey(home).publicKey)
  const resume=line==='/resume'
  const post=/^\/post (.+)$/.exec(line), remote=/^\/claim (\d{1,9})$/.exec(line)
  if(active||(!resume&&!revert&&!post&&!remote&&line.startsWith('/'))||!config.repo)return queue.lines.push('Busy or missing config: '+file)
  if(resume&&!queue.reviews?.size)return queue.lines.push('No reviews to resume in this session.')
  active=new AbortController()
  const launch=resume?resumeReviews:post?postGoal:remote?claimRemote:dispatch
  const work=revert?undo(home,config.repo,revert[1],active.signal):launch({finish:ctx=>drain(ctx,home),config,panels,home,goal:post?post[1]:line,n:remote&&Number(remote[1]),signal:active.signal})
  work
    .then(()=>queue.lines.push('Batch complete'))
    .catch(()=>{active.abort();queue.lines.push('Stopped. Check provider, budget and GitHub.')})
    .finally(()=>active=null)
}
import {refresh} from './usage.js'
if(process.stdin.isTTY && process.stdout.isTTY){
 const poll=()=>refresh(config.accounts.map(a=>panels.get(a.id)))
 await poll()
 setInterval(poll,60000).unref()
 startUI({config,home,panels,submit})
}
else console.log('BUFFET |',...panels.keys())
