import {applyUsage,refresh} from '../src/usage.js'
import {rank} from '../src/dispatch.js'
import assert from 'node:assert/strict'
const a={provider:'openai',left:1},b={provider:'claude',left:10},agents=[a,b]
applyUsage(agents,[{provider_name:'OpenAI',limits:[{usage_percent:10},{usage_percent:35}]},{provider_name:'Anthropic',limits:[{usage_percent:100}]}])
assert.equal(a.quota,65)
assert.deepEqual(rank(agents),[a])
applyUsage(agents,[])
assert.equal(rank(agents)[0],b)
if(process.env.BUFFET_USAGE==='yes'){
 await refresh(agents)
 assert.ok(agents.every(agent=>Number.isFinite(agent.quota)))
}
