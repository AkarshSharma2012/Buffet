import {trusted,github,ciState} from '../src/github.js'
import assert from 'node:assert/strict'
const checks={total_count:1,check_runs:[{name:'lint',status:'completed',conclusion:'success'}]}
const statuses={total_count:1,state:'success',statuses:[{context:'tests',state:'success'}]}
assert.equal(ciState(checks,statuses,['check:lint','status:tests']),'passed')
assert.equal(ciState(checks,statuses,['check:tests']),'pending')
assert.equal(ciState(checks,statuses,['status:build']),'pending')
assert.equal(ciState(checks,{...statuses,state:'failure'},['status:tests']),'failed')
assert.equal(ciState({total_count:0,check_runs:[]},{total_count:0,statuses:[]},['check:tests']),'pending')
assert.throws(()=>ciState(checks,statuses,['lint']),/requiredCI/)
const i={number:1,id:1,user:{id:2},state:'open',labels:[{name:'buffet'}],title:'test',body:'test'}
assert.ok(trusted(i,i))
assert.ok(!trusted(null,i))
for(const changes of [{id:undefined},{number:0},{user:{}},{labels:null},{pull_request:{}},{title:null}]){
 const bad={...i,...changes}
 assert.equal(trusted(bad,bad),false)
}
assert.equal(trusted(i,null),false)
for(const change of [{id:2},{user:{id:3}},{body:'edited'},{labels:[]},{state:'closed'}])assert.ok(!trusted(i,{...i,...change}))
if(process.env.BUFFET_SMOKE==='yes'){
 const g=github('AkarshSharma2012/buffet-sandbox-20261211-2235',new AbortController().signal)
 await g.init()
 const outside=await g.api('issues',{title:'Unregistered',labels:['buffet']})
 await assert.rejects(g.claim(outside.number,'X'),/untrusted/)
 const j=await g.claim(await g.create('Smoke test'),'A1')
 await g.publish(j,`probe${j.n}.md`,'Probe')
 console.log('PR',j.pr,await g.ci(j.sha))
}
