import assert from 'node:assert/strict'
import {choose,poolMove,score,strength,twin} from '../src/router.js'
import {useSettings} from '../src/settings.js'
const names=ids=>ids.map(id=>strength(id).tier)
assert.deepEqual(names(['claude-haiku-5-5','gpt-6-luna']),[1,1])
assert.deepEqual(names(['claude-sonnet-5-6','gpt-6.1-terra']),[2,2])
assert.deepEqual(names(['claude-opus-5-6','claude-fable-5-2','gpt-6.2-sol','gpt-6.3-astra','anthropic/claude-opus-5.6:free']),[3,3,3,3,3])
assert.deepEqual(names(['gpt-6-mini','gemini-3-flash','llama-3.1-8b-instant','x/nano-9b','mistral-small','gemini-3-pro-lite']),[1,1,1,1,1,1])
assert.deepEqual(names(['gpt-5.6-pro[web]','qwen3-max','mistral-large-2411','llama-3.3-70b-versatile','mixtral-8x22b']),[3,3,3,3,3])
// "gemini" and "minimax" contain "mini", "solar" contains "sol": whole words only.
assert.deepEqual(names(['gemini-3','minimax-m2','upstage/solar','grok-4','qwen-32b','mixtral-8x7b','constructor','']),[2,2,2,2,2,2,2,2])
assert.equal(strength(undefined,'claude').name,'big')
assert.equal(strength(undefined,'openai').tier,3)
assert.equal(strength(undefined,'groq').name,'medium')
assert.equal(strength(undefined,'constructor').tier,2)
strength('claude-opus-5-6').good.push('x')
assert.ok(!strength('claude-opus-5-6').good.includes('x'),'callers get their own list')

const P=(id,model,more={})=>({id,provider:/gpt/.test(model)?'openai':'claude',model,parent:'B1',quota:70,...more})
const haiku=P('B1.1','claude-haiku-5-5'), sonnet=P('B1.2','claude-sonnet-5-6'), opus=P('B1.3','claude-opus-5-6')
const all=[haiku,sonnet,opus], ctx={forecast:{claude:{left:70,emptyAt:null,resetsAt:9e12},openai:null},record:{},busy:p=>!!p.busy,limited:p=>!!p.over}
const T=(size,more={})=>({id:'E1',title:'Do it',text:'',size,kind:'other',...more}), who=(t,list=all,c=ctx)=>choose(t,list,c)?.agent.id
assert.deepEqual(['small','medium','large',undefined].map(s=>who(T(s))),['B1.1','B1.2','B1.3','B1.2'])
assert.equal(choose(T('large'),all,ctx).why,'big model for a large task, 70% of Claude left')
assert.equal(choose(T('large'),[haiku],ctx).why,'small model for a large task, nothing bigger is free, 70% of Claude left')
// Works with the panels Map, skips panels that are not agents, and never crashes on an empty team or a bare context.
assert.equal(who(T('small'),new Map([['Queue',{lines:[]}],['x',haiku]])),'B1.1')
assert.equal(choose(T('small'),[],ctx),null)
assert.equal(choose({},all).agent.id,'B1.2')
// Busy, limited, closed, used up and chief agents get nothing.
for(const more of [{busy:1},{over:1},{closed:'B1'},{quota:0},{chief:true},{provider:undefined}])assert.equal(choose(T('small'),[{...haiku,...more}],ctx),null)
assert.equal(who(T('small'),[{...haiku,quota:NaN}]),'B1.1')
// The chosen agent wins even when it fits badly, and nobody else takes over while it is busy.
assert.equal(who(T('large',{agent:'b1.1',pinned:true})),'B1.1')
assert.match(choose(T('large',{agent:'B1.1',pinned:true}),all,ctx).why,/^picked for this task, 70%/)
for(const more of [{busy:1},{over:1},{closed:'B1'},{quota:0}])assert.equal(choose(T('large',{agent:'B1.1',pinned:true}),[{...haiku,...more},opus],ctx),null)
assert.equal(choose(T('large',{agent:'Z9',pinned:true}),all,ctx),null)
assert.equal(who(T('large',{agent:'B1.1'})),'B1.3','an old assignment is not a choice')
// Job labels, in any form of the word.
const a=P('B1.4','claude-sonnet-5-6',{job:'Tests'}), b=P('B1.5','claude-sonnet-5-6',{job:'UI design'})
assert.equal(who(T('medium',{title:'Testing the parser'}),[b,a]),'B1.4')
assert.equal(who(T('medium',{text:'Fix the UI'}),[a,b]),'B1.5')
assert.match(choose(T('medium',{kind:'test'}),[a,b],ctx).why,/its job is Tests/)
assert.equal(score(T('medium',{title:'the'}),{...a,job:'the and of'},ctx),score(T('medium'),{...a,job:undefined},ctx))
// Past results by agent, then by model.
const twoA=P('B1.6','claude-sonnet-5-6'), twoB=P('B1.7','claude-sonnet-5-5')
assert.equal(who(T('medium'),[twoA,twoB],{...ctx,record:{'B1.6':{ok:0,failed:4}}}),'B1.7')
assert.equal(who(T('medium'),[twoA,twoB],{...ctx,record:{'claude-sonnet-5-5':{ok:9,failed:0}}}),'B1.7')
assert.ok(Number.isFinite(score(T('medium'),twoA,{record:{'B1.6':{ok:NaN,failed:-1}}})))
// The plan with more left is preferred, and one that is nearly used up only when nobody else is free.
const terra=P('B1.8','gpt-6.1-terra',{quota:20})
assert.equal(who(T('medium'),[terra,sonnet]),'B1.2')
const low={...opus,quota:4}
assert.equal(who(T('large'),[low,{...sonnet,provider:'openai',quota:50}]),'B1.2')
assert.equal(who(T('large'),[low]),'B1.3')
assert.equal(who(T('medium'),[sonnet,{...terra,quota:undefined}],{...ctx,forecast:{claude:{left:3}}}),'B1.8')
// Orchestrators stay free when a sub agent is as good, but still help when they fit clearly better.
const boss={...sonnet,id:'B1',parent:undefined,quota:80}
assert.equal(who(T('medium'),[boss,sonnet]),'B1.2')
assert.equal(who(T('large'),[{...opus,id:'B1',parent:undefined},haiku]),'B1')
// More effort helps a smaller model with a large task. A paid key comes after a plan.
assert.ok(score(T('large'),{...sonnet,effort:'max'},ctx)>score(T('large'),{...sonnet,effort:'low'},ctx))
assert.equal(who(T('medium'),[{...sonnet,id:'K',provider:'groq',quota:undefined},{...sonnet,quota:undefined}],{}),'B1.2')
assert.equal(choose(T('medium'),[{...sonnet,provider:'groq',quota:undefined}],ctx).why,'medium model for a medium task')
const began=Date.now()
who(T('medium',{text:'word '.repeat(400000),title:null,kind:7}),[a,b])
assert.ok(Date.now()-began<1000,'huge text stays quick')

assert.deepEqual(['claude-opus-5-6','gpt-6.3-astra','sonnet','gpt-6-luna'].map(twin),[{provider:'openai',family:'sol'},{provider:'claude',family:'fable'},{provider:'openai',family:'terra'},{provider:'claude',family:'haiku'}])
assert.equal(twin('grok-4'),null)
assert.equal(twin(undefined),null)

const now=1e12, H=3600000, pool=(claude,openai)=>({forecast:{claude,openai}})
const full={left:60,emptyAt:null,resetsAt:now+5*H}
assert.deepEqual(poolMove({...opus,quota:2},pool(full,full)),{provider:'openai',family:'sol',why:'Claude has 2% left, Codex has 60%'})
assert.deepEqual(poolMove({...sonnet,quota:30},pool({left:30,emptyAt:now+H,resetsAt:now+3*H},full)),{provider:'openai',family:'terra',why:'Claude would run out before it resets, Codex has 60%'})
assert.equal(poolMove({...sonnet,quota:30},pool({left:30,emptyAt:now+2.5*H,resetsAt:now+3*H},full)),null,'half an hour early is close enough')
assert.equal(poolMove({...sonnet,quota:30},pool({left:30,emptyAt:now,resetsAt:undefined},full)),null)
assert.equal(poolMove({...opus,quota:50},pool(full,full)),null)
assert.equal(poolMove({...opus,quota:2},pool(full,{left:11})),null,'the other plan needs 10 points more')
assert.equal(poolMove({...opus,quota:2},pool(full,{left:12})).family,'sol')
assert.equal(poolMove({...opus,quota:2},pool(full,null)),null)
assert.equal(poolMove({...opus,quota:undefined},pool(null,full)),null)
assert.equal(poolMove({...opus,quota:0,provider:'groq'},pool(full,full)),null)
assert.equal(poolMove({...opus,quota:0,shared:true},pool(full,full)),null)
assert.equal(poolMove({lines:[]},pool(full,full)),null)
assert.equal(poolMove(undefined,{}),null)
// Without a pick it is the default model, and an unknown one moves to its size.
assert.equal(poolMove({provider:'openai',quota:1},pool(full,full)).family,'opus')
assert.equal(poolMove({provider:'openai',model:'gpt-7-mini',quota:1},pool(full,full)).family,'haiku')
assert.equal(poolMove({provider:'claude',model:'claude-next',quota:1},pool(full,full)).family,'terra')
// A key costs money, so free usage goes first however well the key's model fits. Picking it by name still works.
const key={...opus,id:'K',parent:'B1',provider:'groq',model:'llama-4-70b',quota:undefined}
assert.equal(who(T('large'),[{...haiku,quota:20},key],ctx),haiku.id)
assert.equal(choose(T('large'),[{...haiku,quota:20},key],{...ctx,busy:p=>p.id===haiku.id}),null,'waits for the plan instead')
assert.equal(who(T('large'),[{...haiku,quota:2},key],ctx),'K')
assert.equal(who(T('large',{pinned:true,agent:'K'}),[{...haiku,quota:20},key],ctx),'K')

// How much of a plan is kept back, and when pooling moves, are settings.
const nearly=[{...haiku,quota:12},{...sonnet,quota:70}], pooled=left=>({forecast:{claude:{left:2},openai:{left}}})
assert.equal(who(T('small'),nearly,{}),'B1.1');assert.equal(poolMove({...haiku,quota:2},pooled(14))?.provider,'openai')
useSettings({settings:{lowPlan:20,poolGap:30}})
assert.equal(who(T('small'),nearly,{}),'B1.2');assert.equal(poolMove({...haiku,quota:2},pooled(14)),null)
