import assert from 'node:assert/strict'
import {KEY_PROVIDERS,findKeyProvider,keyModels,keyRows,keyStatus,limitHit,limitOf,loginCommand,overLimit,parseTokens,readAuth} from '../src/keys.js'
import {size} from '../src/render.js'
import {count} from '../src/stats.js'
import {set,useSettings} from '../src/settings.js'
assert.deepEqual(Object.keys(KEY_PROVIDERS),['anthropic-api','openai-api','openrouter','gemini-api','groq','mistral','deepseek','xai','togetherai','fireworks','cerebras','perplexity','kimi','zai','nvidia-nim','huggingface','ollama','lmstudio'])
assert.deepEqual(['Claude API','OPENAI_API','grok','Together AI','together-ai','hf','LM Studio',' groq ','gemini'].map(findKeyProvider),['anthropic-api','openai-api','xai','togetherai','togetherai','huggingface','lmstudio','groq','gemini-api'])
// The plan logins are not key providers.
for(const word of ['claude','codex','openai','','constructor','__proto__',null,undefined,{}])assert.equal(findKeyProvider(word),undefined)
const words=Object.values(KEY_PROVIDERS).flatMap(p=>p.aliases)
assert.equal(new Set(words).size,words.length)

const out='claude\tavailable\tOAuth\tOAuth (me@example.com)\tok\tnot validated\r\nopenrouter\tavailable\tAPI key\tsecret-ish\tok\tx\r\ntogetherai\tnot_configured\tAPI key\t\t\t\r\nhuggingface\tavailable\tAPI key\nxai\texpired\tme@example.com\ngroq\nrubbish line\n\n'
const auth=readAuth(out)
assert.deepEqual(auth,{openrouter:{ready:true,how:'API key'},togetherai:{ready:false,how:'API key'},huggingface:{ready:true,how:'API key'},xai:{ready:false,how:'other'}})
assert.ok(!JSON.stringify(auth).includes('@'))
assert.deepEqual([readAuth(''),readAuth(undefined),readAuth('constructor\tavailable\tOAuth')],[{},{},{}])
const calls=[], run=(stdout,stderr='')=>async(...args)=>{calls.push(args);return {stdout,stderr}}, broken=async()=>{throw Error('no jcode')}
assert.deepEqual(await keyStatus(run(out)),auth)
assert.deepEqual(calls[0].slice(0,2),['jcode',['auth','status']])
assert.ok(calls[0][2].timeout>0)
assert.deepEqual(await keyStatus(broken),{})

// jcode refuses "togetherai" and "huggingface" here, although its status list uses those names.
assert.deepEqual(loginCommand('togetherai'),{bin:'jcode',args:['login','--provider','together-ai']})
assert.deepEqual(loginCommand('hf').args.at(-1),'hugging-face')
assert.throws(()=>loginCommand('claude; rm'),/no API key provider/)

calls.length=0
assert.deepEqual(await keyModels('openrouter',run('meta-llama/llama-4:free\r\nmeta-llama/llama-4:free\nWarning: two words\n--flag\n\ngpt-6-pro[web]\n'+'x'.repeat(200)+'\n$(evil)\n')),['meta-llama/llama-4:free','gpt-6-pro[web]'])
assert.deepEqual(calls[0].slice(0,2),['jcode',['--provider','openrouter','model','list']])
assert.ok(calls[0][2].timeout>0)
await keyModels('togetherai',run(''))
assert.equal(calls[1][1][1],'together-ai')
assert.deepEqual(await keyModels('groq',broken),[])
assert.deepEqual(await keyModels('groq',async()=>({})),[])
assert.deepEqual(await keyModels('nobody',broken),[])
// With Ollama closed, jcode still exits well and lists a stand-in model.
assert.deepEqual(await keyModels('ollama',run('anthropic/claude-opus-5.5\n','Warning: failed to refresh dynamic model list: x')),[])
assert.deepEqual(await keyModels('ollama',run('llama4:8b\n')),['llama4:8b'])

assert.deepEqual(['200k','1.5m','50,000','300000',' 2 M ','OFF'].map(parseTokens),[200000,1500000,50000,300000,2000000,null])
for(const bad of ['','0','-5','abc','1.5.2k','1,5','NaN','Infinity','9'.repeat(40),'0.0001',null,undefined,'2kk'])assert.equal(parseTokens(bad),undefined,String(bad))

const key={id:'B1.1',provider:'groq'}, plan={id:'B1',provider:'claude'}
assert.deepEqual([limitOf(key,{}),limitOf(plan,{}),limitOf({id:'x',provider:'ollama'},{}),limitOf({id:'x',provider:'brand-new'},undefined),limitOf({lines:[]},{}),limitOf(undefined,{})],[300000,null,null,300000,null,null])
const limits=value=>({limits:{'B1.1':value,B1:value}})
assert.deepEqual([limitOf(key,limits(5000)),limitOf(plan,limits(5000))],[5000,5000])
// "off" is Infinity, and still off after it is saved and read again.
for(const off of [limits(Infinity),limits(null),JSON.parse(JSON.stringify(limits(Infinity)))])assert.equal(limitOf(key,off),null)
// A damaged setting must not lift the limit on a paid key.
for(const bad of [-1,0,NaN,'lots',{},undefined])assert.equal(limitOf(key,limits(bad)),300000)
assert.equal(limitOf({id:'constructor',provider:'claude'},limits(1)),null)
assert.equal(limitOf(key,{limits:'x'}),300000)

const now=new Date(2026,11,23,23,59).getTime(), used=(tokensIn,tokensOut,day='2026-12-23')=>({...key,today:{day,tokensIn,tokensOut}})
assert.equal(overLimit(used(200000,99999),{},now),false)
assert.equal(overLimit(used(200000,100000),{},now),true)
assert.equal(overLimit(used(9e9,0),{},now+120000),false,'a new day starts at zero')
assert.equal(overLimit(used(9e9,0,'2026-12-22'),{},now),false)
assert.equal(overLimit(used(9e9,0),limits(null),now),false)
assert.equal(overLimit(used(NaN,-5),{},now),false)
assert.equal(overLimit(used(undefined,400000),{},now),true)
assert.equal(overLimit(key,{},now),false)
assert.equal(overLimit({...plan,today:{day:'2026-12-23',tokensIn:9e9}},{},now),false)

const text=rows=>rows.map(r=>r.map(p=>p[0]).join(''))
const rows=text(keyRows({...auth,ollama:{ready:true,how:'local endpoint'}},70))
assert.equal(rows.length,18)
assert.match(rows[0],/^● OpenRouter +openrouter +ready$/)
assert.match(rows[2],/^● Ollama +ollama +ready, runs on this computer$/)
assert.match(rows[3],/^○ Claude API +anthropic-api +not set up$/)
assert.match(rows.at(-1),/needs no key/)
for(const width of [0,1,5,20,33,80])assert.ok(text(keyRows(auth,width)).every(l=>size(l)<=width),`fits ${width}`)
for(const nothing of [{},null,undefined,'x'])assert.match(text(keyRows(nothing,60)).join(),/has not said/)

// The settings give everyone a limit for the day, and /limit for one agent wins.
useSettings({});set('agentDaily','1000');set('keyDaily','off')
assert.deepEqual([limitOf(plan,{}),limitOf(key,{}),limitOf({id:'x',provider:'ollama'},{}),limitOf(plan,limits(5000)),limitOf(plan,limits(null))],[1000,null,null,5000,null])
assert.match(limitHit({...plan,today:{day:'2026-12-23',tokensIn:1000}},{},now),/^B1 reached its limit of 1,000 tokens for today\. \/limit B1/)
// The team's limit counts every agent since midnight, also ones that are gone.
set('teamDaily','2000');const day=new Date(2026,11,23).getTime()
count('B1',{in:5000},day-1);count('gone',{in:900,out:100},day);count('B1',{in:999},now)
assert.equal(limitHit({...plan},{},now),null);count('B1',{out:1},now)
assert.match(limitHit({...key},limits(null),now),/^The team reached its limit of 2,000 tokens/);assert.equal(limitHit({...plan},{},now+120000),null)
