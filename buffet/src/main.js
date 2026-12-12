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
const say=message=>{queue.lines.push(message);queue.status=message}
const HELP='Type a goal to plan, build, review and merge it. /repo OWNER/NAME sets the repo. Also: /stop /resume /undo N /post GOAL /claim N /key /share /save NAME /layout NAME /quit'
if(!config.repo)say('First run: set a disposable test repo with /repo OWNER/NAME')
else say(`Ready on ${config.repo}. Type a goal, or /help`)
function submit(line){
  if(line==='/help')return say(HELP)
  const repo=/^\/repo ([\w-]+\/[\w.-]+)$/.exec(line)
  if(repo){
    if(active)return say('Wait for the current goal to finish, or /stop first')
    config.repo=repo[1]
    const saved={...config};delete saved.share
    fs.writeFileSync(file,JSON.stringify(saved,null,2),{mode:0o600})
    return say(`Repo set to ${config.repo}. Type a goal to start`)
  }
  if(line==='/stop'){if(active){active.abort();say('Stopping...')}else say('Nothing is running');return}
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
  if(line==='/key')return say('Public claim key: '+localKey(home).publicKey)
  const resume=line==='/resume'
  const post=/^\/post (.+)$/.exec(line), remote=/^\/claim (\d{1,9})$/.exec(line)
  if(active)return say('Busy with the current goal. Use /stop to cancel it')
  if(!resume&&!revert&&!post&&!remote&&line.startsWith('/'))return say(`Unknown command ${line.split(' ')[0]}. Try /help`)
  if(!config.repo)return say('Set a repo first: /repo OWNER/NAME')
  if(resume&&!queue.reviews?.size)return say('No reviews to resume in this session')
  active=new AbortController()
  say(post?'Planning and posting tasks...':remote?`Claiming #${remote[1]}...`:resume?'Resuming reviews...':revert?`Reverting #${revert[1]}...`:`Planning: ${line}`)
  const launch=resume?resumeReviews:post?postGoal:remote?claimRemote:dispatch
  const work=revert?undo(home,config.repo,revert[1],active.signal):launch({finish:ctx=>drain(ctx,home),config,panels,home,goal:post?post[1]:line,n:remote&&Number(remote[1]),signal:active.signal})
  work
    .then(()=>say('Done. Type another goal'))
    .catch(error=>{
      active.abort()
      const reason=error?.name==='AbortError'?'stopped':String(error?.message||'error').split('\n')[0].replace(/[^\w .:#/-]/g,'').slice(0,80)
      say(`Stopped: ${reason}. Check jcode login, gh auth, budget and repo`)
    })
    .finally(()=>active=null)
}
import {refresh} from './usage.js'
if(process.stdin.isTTY && process.stdout.isTTY){
 const poll=()=>refresh(config.accounts.map(a=>panels.get(a.id))).catch(()=>{})
 startUI({config,home,panels,submit})
 poll()
 setInterval(poll,60000).unref()
}
else console.log('BUFFET |',...panels.keys())
