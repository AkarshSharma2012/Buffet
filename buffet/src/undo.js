import fs from 'node:fs'
import path from 'node:path'
import {digest} from './relay.js'
import {github} from './github.js'
export function receipt(home,repo,pr){
 return path.join(home,`merged-${digest(repo)}-${Number(pr)}.txt`)
}
export async function undo(home,repo,pr,signal,g=github(repo,signal)){
 const sha=fs.readFileSync(receipt(home,repo,pr),'utf8')
 if(!/^[a-f0-9]{40}$/.test(sha))throw Error()
 const pull=await g.api(`pulls/${pr}`)
 if(!pull.merged||pull.merge_commit_sha!==sha)throw Error()
 const commit=await g.api(`commits/${sha}`)
 if(commit.parents.length!==1||commit.files.length!==1)throw Error()
 const file=commit.files[0]
 if(!/^(?:[\w-]+\/)*[\w-]+\.(js|md|json)$/.test(file.filename))throw Error()
 const endpoint=`contents/${file.filename}`
 const current=await g.api(`${endpoint}?ref=main`)
 if(current.sha!==file.sha)throw Error('subsequent changes')
 const body={message:`Revert Buffet #${pr}`,branch:'main',sha:file.sha}
 if(file.status==='added')return g.api(endpoint,body,'DELETE')
 if(file.status!=='modified')throw Error()
 const old=await g.api(`${endpoint}?ref=${commit.parents[0].sha}`)
 return g.api(endpoint,{...body,content:old.content},'PUT')
}
