import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {sign,verify,createPublicKey,createPrivateKey,generateKeyPairSync} from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
const exec=promisify(execFile)
const TTL=3600000
const FILE=/^(?:[\w-]+\/)*[\w-]+\.(js|json|md)$/
function payload(repo,issue,file,exp){
 return Buffer.from(JSON.stringify(['buffet-issue-v1',repo.toLowerCase(),issue.id,issue.number,issue.user?.id,issue.title,file,exp]))
}
// Signs only the creator-controlled marker. Callers must still verify author permissions on GitHub.
export function signIssue(repo,issue,file,privateKey,now=Date.now()){
 if(!FILE.test(file)||!trusted(issue,issue))throw Error('invalid issue')
 const exp=now+TTL
 const signature=sign(null,payload(repo,issue,file,exp),privateKey).toString('base64url')
 return `Managed by Buffet\nFile: ${file}\n<!-- buffet:v1:${exp}:${signature} -->`
}
export function readIssue(repo,issue,publicKey,now=Date.now()){
 try{
 const match=/^Managed by Buffet\nFile: ([^\n]+)\n<!-- buffet:v1:(\d{1,16}):([A-Za-z0-9_-]{86}) -->$/.exec(issue?.body)
 if(!match||!trusted(issue,issue))return null
 const [,file,expText,signature]=match, exp=Number(expText)
 if(!FILE.test(file)||!Number.isSafeInteger(exp)||now>=exp||exp-now>TTL)return null
 if(!verify(null,payload(repo,issue,file,exp),publicKey,Buffer.from(signature,'base64url')))return null
 return {title:issue.title,file}
 }catch{return null}
}
export function trusted(record,i){
 if(!record||!i||record.pull_request||i.pull_request||i.state!=='open')return false
 if(![record.id,record.number,record.user?.id].every(n=>Number.isSafeInteger(n)&&n>0))return false
 if(typeof record.title!=='string'||!record.title.trim()||typeof record.body!=='string')return false
 return record.id===i.id&&record.number===i.number&&record.user.id===i.user?.id&&
  record.title===i.title&&record.body===i.body&&Array.isArray(i.labels)&&i.labels.some(l=>l?.name==='buffet')
}
// Trusted peers come only from local config, never from GitHub content.
export function peerKeys(config){
 const peers=config.peers??{}
 if(!peers||typeof peers!=='object'||Array.isArray(peers))throw Error('invalid peers')
 const keys={}
 for(const [id,value] of Object.entries(peers)){
 if(!/^[A-QS-Z]\d+$/.test(id)||typeof value!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw Error('invalid peers')
 let key
 try{key=createPublicKey({key:Buffer.from(value,'base64'),format:'der',type:'spki'})}catch{throw Error('invalid peers')}
 if(key.asymmetricKeyType!=='ed25519')throw Error('invalid peers')
 keys[id]=key
 }
 return keys
}
export function localKey(home){
 const file=path.join(home,'claim-key.pem')
 try{
 const {privateKey}=generateKeyPairSync('ed25519')
 fs.writeFileSync(file,privateKey.export({type:'pkcs8',format:'pem'}),{mode:0o600,flag:'wx'})
 }catch(error){if(error.code!=='EEXIST')throw error}
 const privateKey=createPrivateKey(fs.readFileSync(file))
 if(privateKey.asymmetricKeyType!=='ed25519')throw Error('invalid claim key')
 const publicKey=createPublicKey(privateKey).export({type:'spki',format:'der'}).toString('base64')
 return {privateKey,publicKey}
}
export function acceptRemote(repo,issue,peers,permission,now=Date.now()){
 if(!['admin','maintain','write'].includes(permission))return null
 for(const [peer,key] of Object.entries(peers)){
 const task=readIssue(repo,issue,key,now)
 if(task)return {...task,peer}
 }
 return null
}
function validateCI(required){
 if(!Array.isArray(required)||required.some(name=>typeof name!=='string'||!/^(check|status):\S[^\r\n]*$/.test(name)))throw Error('invalid requiredCI')
}
export function ciState({check_runs:r,total_count},s,required=[]){
 validateCI(required)
 // GitHub lets a skipped or neutral check pass. It proves nothing either, so it never counts as a success here.
 const real=r.filter(c=>!['skipped','neutral'].includes(c.conclusion))
 if(real.some(c=>c.conclusion&&c.conclusion!=='success')||['failure','error'].includes(s.state))return 'failed'
 if(total_count!==r.length||real.some(c=>c.status!=='completed'||c.conclusion!=='success')||s.total_count!==s.statuses.length||s.total_count&&s.state!=='success')return 'pending'
 const passed=new Set([...real.map(c=>`check:${c.name}`),...s.statuses.filter(c=>c.state==='success').map(c=>`status:${c.context}`)])
 if(required.some(name=>!passed.has(name)))return 'pending'
 return real.length||s.total_count?'passed':'absent'
}
export function github(repo,signal,required=[]){
 validateCI(required)
 if(!/^[\w-]+\/[\w.-]+$/.test(repo)||repo.endsWith('/..'))throw Error('repo')
 async function api(path,body,method=body?'POST':'GET'){
 signal.throwIfAborted()
 const args=['api',`repos/${repo}/${path}`,'-X',method]
 if(body)args.push('--input','-')
 const job=exec('gh',args,{signal,timeout:45000,maxBuffer:4000000})
 job.child.stdin.on('error',()=>{}).end(body?JSON.stringify(body):'')
 const {stdout}=await job
 return stdout?JSON.parse(stdout):null
 }
 const records=new Map()
 async function branch(n,id){
 const sha=(await api('git/ref/heads/main')).object.sha
 const name=`buffet/${n}`
 // Ref creation fails if it exists, so only one machine can win a claim.
 await api('git/refs',{ref:`refs/heads/${name}`,sha})
 await api(`issues/${n}/comments`,{body:`Claimed by ${id}`})
 return {n,branch:name,sha,base:sha}
 }
 return {api,
 async init(){
 const labels=await api('labels?per_page=100')
 if(!labels.some(l=>l.name==='buffet'))await api('labels',{name:'buffet',color:'216869'})
 },
 async create(title){
 const issue=await api('issues',{title,body:'Managed by Buffet',labels:['buffet']})
 if(!trusted(issue,issue)||issue.title!==title||issue.body!=='Managed by Buffet')throw Error('invalid issue receipt')
 records.set(issue.number,issue)
 return issue.number
 },
 async claim(n,id){
 if(!records.has(n))throw Error('untrusted')
 const issue=await api(`issues/${n}`)
 if(!trusted(records.get(n),issue))throw Error('untrusted')
 records.delete(n)
 return branch(n,id)
 },
 async post(title,file,privateKey){
 const created=await api('issues',{title,body:'Managed by Buffet',labels:['buffet']})
 if(!trusted(created,created)||created.title!==title)throw Error('invalid issue receipt')
 const body=signIssue(repo,created,file,privateKey)
 const issue=await api(`issues/${created.number}`,{body},'PATCH')
 if(issue.body!==body||!trusted(created,{...issue,body:created.body}))throw Error('invalid issue receipt')
 return issue.number
 },
 async claimSigned(n,id,peers){
 if(!Number.isSafeInteger(n)||n<1)throw Error('untrusted')
 const issue=await api(`issues/${n}`)
 const login=issue?.user?.login
 if(typeof login!=='string'||!/^[A-Za-z0-9-]{1,39}$/.test(login))throw Error('untrusted')
 const {permission}=await api(`collaborators/${login}/permission`)
 const task=acceptRemote(repo,issue,peers,permission)
 if(!task)throw Error('untrusted')
 return {...task,...await branch(n,id)}
 },
 async publish(job,file,text,previous){
 const result=await api(`contents/${file}`,{message:`Implement #${job.n}`,branch:job.branch,sha:previous,content:Buffer.from(text).toString('base64')},'PUT')
 job.sha=result.commit.sha
 if(!job.pr)job.pr=(await api('pulls',{title:`Buffet #${job.n}`,head:job.branch,base:'main',body:`Closes #${job.n}`})).number
 },
 async ci(sha){
 const [checks,statuses]=await Promise.all([api(`commits/${sha}/check-runs?per_page=100`),api(`commits/${sha}/status?per_page=100`)])
 return ciState(checks,statuses,required)
 }}
}
