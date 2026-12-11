import {broker,sharing} from '../src/share.js'
import {relay,serve,secret,digest,seal,open} from '../src/relay.js'
import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
let now=0
const send=relay(()=>now),code=secret(),id=digest(code),data=seal(code,{ok:true})
assert.throws(()=>open(secret(),data))
assert.throws(()=>open(code,data.slice(0,-4)))
send({op:'put',id,data});now=600000
assert.throws(()=>send({op:'take',id}))
const owner=secret(), servers=[]
async function host(handler){
 const s=serve(handler);servers.push(s)
 await new Promise(r=>s.listen(0,'127.0.0.1',r))
 return `http://127.0.0.1:${s.address().port}`
}
try{
 const config={accounts:[{id:'A1',provider:'openai'}],broker:await host(broker(owner,()=>({stdout:'ok'}))),relay:await host(relay())}
 const giver=()=>sharing(mkdtempSync(tmpdir()+'/give-'),config,{BUFFET_ADMIN:owner})
 const receiver=sharing(mkdtempSync(tmpdir()+'/add-'),config,{BUFFET_VAULT:secret()})
 const add='/share add '+await giver().command('/share give A1')
 await receiver.command(add)
 await assert.rejects(receiver.command(add))
 assert.equal((await receiver.run('openai','test')).stdout,'ok')
 await giver().command('/share revoke')
 await assert.rejects(receiver.run('openai','test'))
}finally{servers.forEach(s=>s.close())}
