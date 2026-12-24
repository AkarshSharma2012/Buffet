import assert from 'node:assert/strict'
import {accuracy,guess,learn,newForecast,overall,progress,readWindows,runway,sample,span,usageRows} from '../src/forecast.js'
import {size} from '../src/render.js'
import {useSettings} from '../src/settings.js'
const MIN=60000, HOUR=60*MIN, T=1_800_000_000_000
const near=(a,b,slack,why)=>assert.ok(Math.abs(a-b)<=slack,`${why??''} got ${a}, wanted ${b}`)

// span
for(const [ms,text] of [[0,'0s'],[-5,'0s'],[1,'1s'],[45000,'45s'],[59600,'1m'],[3*MIN,'3m'],[59.6*MIN,'1h'],[80*MIN,'1h 20m'],[2*HOUR,'2h'],[24*HOUR-1,'1d'],[52*HOUR,'2d 4h'],[NaN,'unknown'],[Infinity,'unknown']])assert.equal(span(ms),text)

// Saved data is not trusted.
for(const bad of [undefined,null,5,'x',[],{history:{},samples:[]},{history:[null,1,{},{size:'constructor',ms:5,at:1},{size:'small',ms:'5',at:1},{size:'small',ms:-1,at:1},{size:'small',ms:1e300,at:1},{size:'small',ms:5}],samples:{claude:[null,{at:'x'},{at:1,windows:[{name:'a',used:NaN}]}],openai:3}}])
 assert.deepEqual(newForecast(bad),{history:[],samples:{claude:[],openai:[]}})
let s=newForecast()
for(let n=0;n<450;n++)learn(s,{size:'small',ms:MIN,ok:true},T+n)
assert.equal(s.history.length,400)
assert.equal(s.history.at(-1).at,T+449)
assert.equal(learn(s,null,T),null)
assert.equal(learn(s,{size:'huge',ms:MIN},T),null)
assert.equal(learn(s,{size:'small',ms:NaN},T),null)
assert.equal(s.history.length,400)
s=newForecast()
learn(s,{size:'small',kind:'code',model:'m'.repeat(9999),provider:'claude',ms:MIN,tokensIn:-4,tokensOut:NaN,guess:{ms:2*MIN,low:1,high:9}},T)
assert.equal(s.history[0].model.length,80)
assert.deepEqual([s.history[0].tokensIn,s.history[0].tokensOut,s.history[0].guess],[0,0,2*MIN])
assert.deepEqual(newForecast(JSON.parse(JSON.stringify(s))),s)

// guess: starting values, then a blend, then only what was measured.
s=newForecast()
assert.deepEqual([guess(s,{size:'small'}).ms,guess(s,{size:'medium'}).ms,guess(s,{size:'large'}).ms],[3*MIN,8*MIN,20*MIN])
assert.ok(guess(s,{size:'small',effort:'low'}).ms<3*MIN&&guess(s,{size:'small',effort:'max'}).ms>guess(s,{size:'small',effort:'high'}).ms)
assert.equal(guess(s,{size:'constructor',effort:'toString'}).ms,8*MIN)
assert.equal(guess(s).samples,0)
assert.match(guess(s,{size:'small'}).basis,/starting guess/)
learn(s,{size:'small',ms:24*MIN,ok:true},T)
near(guess(s,{size:'small'}).ms,3*MIN*8**(1/3),1,'one task moves a third of the way (in ratio)')
assert.match(guess(s,{size:'small'}).basis,/^1 finished task like this and/)
learn(s,{size:'small',ms:24*MIN,ok:true},T);learn(s,{size:'small',ms:24*MIN,ok:true},T)
let g=guess(s,{size:'small'})
near(g.ms,24*MIN,1);assert.equal(g.samples,3)
assert.ok(g.low<24*MIN&&g.high>24*MIN,'three equal tasks do not make a certain guess')
assert.equal(guess(s,{size:'large'}).samples,0,'small tasks say nothing about large ones')
for(let n=0;n<9;n++)learn(s,{size:'large',ms:5000,ok:false},T)
assert.equal(guess(s,{size:'large'}).samples,0,'failed tasks do not count')
s=newForecast()
for(let n=0;n<8;n++){learn(s,{size:'medium',ms:4*MIN,model:'fast',ok:true},T);learn(s,{size:'medium',ms:30*MIN,model:'slow',ok:true},T)}
near(guess(s,{size:'medium',model:'fast'}).ms,4*MIN,MIN,'the same model counts more')
near(guess(s,{size:'medium',model:'slow'}).ms,30*MIN,MIN)
s=newForecast()
for(let n=0;n<40;n++)learn(s,{size:'medium',ms:4*MIN,ok:true},T)
for(let n=0;n<25;n++)learn(s,{size:'medium',ms:12*MIN,ok:true},T)
near(guess(s,{size:'medium'}).ms,12*MIN,1,'recent tasks count more')

// 60 noisy tasks learned one at a time: the guesses must beat the starting values.
function random(seed){return ()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const middle=list=>{const l=[...list].sort((a,b)=>a-b);return (l[l.length-1>>1]+l[l.length>>1])/2}
function simulate(seed,truth){
 const next=random(seed), one=list=>list[Math.floor(next()*list.length)], state=newForecast(), learned=[], priors=[]
 let inside=0
 for(let n=0;n<60;n++){
  const task={size:one(['small','medium','large']),kind:one(['code','test','research']),model:one(['big','little'])}
  const noise=Math.exp(.4*Math.sqrt(-2*Math.log(1-next()))*Math.cos(2*Math.PI*next()))
  const ms=truth[task.size]*MIN*(task.model==='big'?1.25:.8)*noise, g=guess(state,task)
  if(n>=30){learned.push(Math.abs(g.ms-ms)/ms);priors.push(Math.abs(guess(null,task).ms-ms)/ms);inside+=ms>=g.low&&ms<=g.high}
  learn(state,{...task,ms,ok:true,guess:g},T+n*MIN)
 }
 near(accuracy(state).typicalError,middle(learned),1e-9)
 return {learned:middle(learned),priors:middle(priors),inside:inside/30}
}
const away=Array.from({length:20},(_,k)=>simulate(k+1,{small:6,medium:17,large:50}))
for(const r of away)assert.ok(r.learned<r.priors*.8,`learned ${r.learned}, starting values ${r.priors}`)
assert.ok(middle(away.map(r=>r.learned))<.4)
near(away.reduce((n,r)=>n+r.inside,0)/20,.6,.15,'the range should hold about 60% of tasks:')
// When the starting values happen to be right, learning must not spoil them.
const right=Array.from({length:20},(_,k)=>simulate(k+1,{small:3,medium:8,large:20}))
assert.ok(middle(right.map(r=>r.learned))<middle(right.map(r=>r.priors))*1.25)
if(process.env.SHOW)console.log({away:middle(away.map(r=>r.learned)),priors:middle(away.map(r=>r.priors)),inside:away.reduce((n,r)=>n+r.inside,0)/20,right:middle(right.map(r=>r.learned)),rightPriors:middle(right.map(r=>r.priors))})

// accuracy
s=newForecast()
assert.equal(accuracy(s),null)
for(const [ms,was] of [[10,5],[10,9],[10,20]]){assert.equal(accuracy(s),null);learn(s,{size:'small',ms:ms*MIN,guess:was*MIN,ok:true},T)}
near(accuracy(s).typicalError,.5,1e-9);assert.equal(accuracy(s).samples,3)
learn(s,{size:'small',ms:1000,guess:20*MIN,ok:false},T);learn(s,{size:'small',ms:MIN,ok:true},T)
assert.equal(accuracy(s).samples,3)
for(let n=0;n<40;n++)learn(s,{size:'small',ms:10*MIN,guess:9*MIN,ok:true},T)
assert.equal(accuracy(s).samples,30)
near(accuracy(s).typicalError,.1,1e-9)

// progress without steps: rises, stays under 95, always has time left.
const G={ms:10*MIN,low:5*MIN,high:20*MIN}
let task={id:'E1',size:'medium',status:'running',started:T,guess:G}
let p=progress(task,T)
assert.equal(p.pct,0);near(p.ms,G.ms,1);near(p.low,G.low,1);near(p.high,G.high,1)
let was=0
for(const m of [1,3,5,8,10,15,20,40,100,1000,1e6]){
 p=progress(task,T+m*MIN)
 assert.ok(p.pct>=was&&p.pct<95,`${m} min: ${p.pct}%`)
 assert.ok(p.ms>0&&p.low>0&&p.low<=p.ms&&p.ms<=p.high,`${m} min: ${JSON.stringify(p)}`)
 was=p.pct
}
assert.equal(was,94)
assert.match(p.basis,/longer than expected/)
near(progress({...task,best:0},T+5*MIN).pct,47,3,'half the expected time')
// A clock set back holds the percentage.
p=progress(task,T-HOUR)
assert.equal(p.pct,94);near(p.ms,G.ms,1)
// Steps: the pace takes over as more of them are ticked.
task={id:'E2',size:'medium',status:'running',started:T,guess:G,steps:{done:9,total:10}}
p=progress(task,T+27*MIN)
near(p.ms,3*MIN,1.2*MIN,'9 of 10 steps in 27 min leaves about 3 min:')
assert.ok(p.pct>=85&&p.pct<100);assert.match(p.basis,/9 of 10 steps in 27m/)
const high=p.pct
task.steps={done:9,total:30}
assert.equal(progress(task,T+28*MIN).pct,high,'more steps do not move it back')
task.steps={done:50,total:10}
p=progress(task,T+30*MIN)
assert.equal(p.pct,99);assert.ok(p.ms>0&&p.low>0)
for(const steps of [{done:NaN,total:3},{done:1,total:0},{done:-1,total:2},{},null,{done:'1',total:'2'}])
 assert.equal(progress({...task,best:undefined,steps},T+5*MIN).pct,progress({...task,best:undefined,steps:undefined},T+5*MIN).pct)
assert.ok(progress({...task,best:undefined,steps:{done:1,total:4}},T-HOUR).ms>MIN,'a clock set back does not make steps look instant')
// A second try starts over.
task.started=T+HOUR;task.steps=undefined
assert.equal(progress(task,T+HOUR).pct,0)
assert.deepEqual(progress({...task,status:'done'},T),{pct:100,ms:0,low:0,high:0,basis:'done'})
assert.equal(progress({status:'waiting',size:'small'},T).pct,0)
for(const odd of [{guess:{ms:NaN}},{guess:{ms:5,low:99,high:1}},{guess:{ms:MIN,low:MIN,high:MIN}},{started:'x'},{started:0},{best:NaN},{best:'9'}]){
 p=progress({status:'running',size:'small',started:T,...odd},T+MIN)
 assert.ok([p.pct,p.ms,p.low,p.high].every(Number.isFinite)&&p.low<=p.ms&&p.ms<=p.high&&p.ms>0,JSON.stringify([odd,p]))
}
p=progress({status:'running',size:'small',started:T,best:100},T)
assert.equal(p.pct,99,'100 is only for done tasks')

// overall: schedules worked out by hand. Small 3 min, medium 8 min, large 20 min.
const none=newForecast(), job=(id,size,more)=>({id,size,status:'waiting',priority:3,added:+id.slice(1),after:[],...more})
const time=(tasks,slots,now=T)=>overall({tasks},none,slots,now).ms/MIN
const three=[job('E1','small'),job('E2','medium'),job('E3','large')]
near(time(three,1),31,1e-6)
near(time(three,2),23,1e-6,'E1 3, E2 8, E3 starts at 3 and ends at 23:')
near(time(three,3),20,1e-6)
// E1 (8) then E2 and E3 (3 each) then E4 (20).
const diamond=[job('E1','medium'),job('E2','small',{after:['E1']}),job('E3','small',{after:['E1']}),job('E4','large',{after:['E2','E3']})]
near(time(diamond,1),34,1e-6);near(time(diamond,2),31,1e-6);near(time(diamond,3),31,1e-6)
// Priority: the urgent large one goes first, so the two small ones share the other slot.
near(time([job('E1','small'),job('E2','small'),job('E3','large',{priority:1})],2),20,1e-6)
near(time([job('E1','small'),job('E2','small'),job('E3','large',{priority:5})],2),23,1e-6)
// With equal priority the task that others wait for goes first: E3 0-8, then E4 (20) from 8 beside E1 and E2.
near(time([job('E1','small'),job('E2','small'),job('E3','medium'),job('E4','large',{after:['E3']})],2),28,1e-6)
// A pinned agent does one task at a time, whatever the number of slots.
const pin={agent:'B1.1',pinned:true}
near(time([job('E1','medium',pin),job('E2','medium',pin),job('E3','small')],3),16,1e-6)
near(time([job('E1','medium',pin),job('E2','medium',pin),job('E3','small')],1),19,1e-6)
near(time([job('E1','medium',{agent:'B1.1'}),job('E2','medium',{agent:'B1.1'})],2),8,1e-6,'not pinned, so another agent can take it:')
// A running task holds its slot and its agent.
const live=()=>job('E1','medium',{status:'running',agent:'B1.1',started:T,guess:{ms:8*MIN,low:4*MIN,high:16*MIN}})
near(time([live(),job('E2','small',pin)],2),11,1e-6);near(time([live(),job('E2','small')],2),8,1e-6)
near(time([live(),job('E2','small',{after:['E1']})],2),11,1e-6);near(time([live(),{...live(),id:'E2',agent:'A1'},job('E3','small')],1),11,1e-6,'more running than slots:')
let o=overall({tasks:three},none,2,T)
near(o.low,11.5*MIN,1);near(o.high,46*MIN,1)
// Percent is weighted by expected time: 8 of 31 minutes are done.
o=overall({tasks:[job('E1','small'),job('E2','medium',{status:'done'}),job('E3','large')]},none,1,T)
assert.deepEqual([o.pct,o.done,o.total,o.running,o.stuck],[25,1,3,0,0])
// Failed and paused tasks, and everything behind them, count as work that is not done but not as time left.
o=overall({tasks:[job('E1','small',{status:'failed'}),job('E2','small',{after:['E1']}),job('E3','small',{after:['E2']}),job('E4','small',{status:'paused'}),job('E5','medium'),job('E6','small',{after:['gone']})]},none,1,T)
near(o.ms,11*MIN,1);assert.deepEqual([o.total,o.stuck],[6,4])
o=overall({tasks:[job('E1','small',{status:'done'}),job('E2','small',{status:'failed'}),job('E3','small',{after:['E2']})]},none,1,T)
assert.deepEqual([o.pct,o.ms,o.stuck],[33,0,2],'a failed task keeps it below 100%')
// A job that was over before this one started does not count.
o=overall({since:T,tasks:[job('E1','large',{status:'done',ended:T-1}),job('E2','small',{status:'failed',ended:T-1}),job('E3','small')]},none,1,T)
assert.deepEqual([o.pct,o.total,o.stuck],[0,1,0])
// A circle in damaged data is stuck, not an endless loop.
o=overall({tasks:[job('E1','small',{after:['E2']}),job('E2','small',{after:['E1']}),job('E3','small',{after:['E3']})]},none,1,T)
assert.deepEqual([o.ms,o.pct,o.total,o.stuck],[0,0,3,3])
for(const empty of [undefined,null,{},{tasks:[]},{tasks:'x'}])assert.deepEqual(overall(empty,none,2,T),{pct:0,ms:0,low:0,high:0,done:0,total:0,running:0,stuck:0})
assert.deepEqual([overall({tasks:[job('E1','small',{status:'done'})]},none,2,T).pct,overall({tasks:[job('E1','large',{status:'done'}),job('E2','small')]},none,2,T).pct],[100,86])
for(const slots of [0,-2,NaN,undefined])near(time(three,slots),31,1e-6)
// A full board is quick enough to draw every second.
s=newForecast();for(let n=0;n<400;n++)learn(s,{size:['small','medium','large'][n%3],ms:MIN*(n%9+1),ok:true},T)
const full=Array.from({length:200},(_,k)=>job(`E${k+1}`,['small','medium','large'][k%3],{after:k>9?[`E${k-7}`,`E${k-3}`]:[],kind:['code','test'][k%2]}))
const from=performance.now();o=overall({tasks:full},s,3,T)
const took=performance.now()-from;if(process.env.SHOW)console.log({took})
assert.ok(took<250&&o.total===200&&o.ms>0,`${took} ms`)

// Usage readings
const five=(used,resetsAt=T+5*HOUR)=>[{name:'5-hour window',used,resetsAt}]
const pace=(list,every=5*MIN)=>{const state=newForecast();list.forEach((w,k)=>sample(state,'claude',Array.isArray(w)?w:five(w),T+k*every));return state}
s=newForecast()
assert.equal(sample(s,'claude',five(10),T),true)
assert.equal(sample(s,'claude',five(11),T+19000),false)
assert.equal(sample(s,'claude',five(11),T+20000),true)
assert.equal(sample(s,'constructor',five(1),T),false);assert.equal(sample(s,'groq',five(1),T),false)
for(const bad of [null,[],[{name:'',used:1}],[{name:'a',used:'5'}],[null]])assert.equal(sample(s,'openai',bad,T),false)
assert.equal(sample(s,'claude',five(5),T-HOUR),true,'a clock set back does not block new readings')
assert.equal(s.samples.claude.length,1)
for(let n=0;n<700;n++)sample(s,'openai',five(1),T+n*20000)
assert.equal(s.samples.openai.length,600)

// runway
assert.equal(runway(newForecast(),'claude',T),null);assert.equal(runway(newForecast(),'nope',T),null);assert.equal(runway(undefined,'claude',T),null)
let r=runway(pace([10]),'claude',T)
assert.deepEqual([r.left,r.lasts,r.perHour,r.emptyAt],[90,'learning',null,null])
assert.equal(runway(pace([10,20]),'claude',T+5*MIN).lasts,'learning','two readings are not a pace')
assert.equal(runway(pace([10,11,12],MIN),'claude',T+2*MIN).lasts,'learning','two minutes are not a pace')
r=runway(pace([10,10,10]),'claude',T+10*MIN)
assert.deepEqual([r.lasts,r.perHour,r.emptyAt],['steady',0,null])
assert.equal(runway(pace([10.000002,10,10.000001]),'claude',T+10*MIN).lasts,'steady','rounding noise is not use')
// 10 points in 10 minutes is 60 an hour, so the 60 left last an hour.
r=runway(pace([30,35,40]),'claude',T+10*MIN)
near(r.perHour,60,1e-6);near(r.emptyAt,T+70*MIN,1);assert.deepEqual([r.left,r.lasts,r.window],[60,'runs out','5-hour window'])
r=runway(pace([10,10.1,10.2]),'claude',T+10*MIN)
assert.deepEqual([r.lasts,r.emptyAt],['resets first',null]);assert.ok(r.perHour>0)
// A reset starts over.
assert.equal(runway(pace([80,85,90,1,2]),'claude',T+20*MIN).lasts,'learning')
near(runway(pace([80,85,90,1,2,3]),'claude',T+25*MIN).perHour,12,1e-6)
// Also when the new period has already used more than the old one had.
assert.equal(runway(pace([five(1,T+7*MIN),five(1,T+7*MIN),five(30),five(31)]),'claude',T+15*MIN).lasts,'learning')
// The window that ends first counts, not the fullest one.
const two=(a,b)=>[...five(a),{name:'7-day window',used:b,resetsAt:T+100*HOUR}]
r=runway(pace([two(30,92),two(35,92),two(40,92)]),'claude',T+10*MIN)
assert.equal(r.window,'5-hour window')
r=runway(pace([two(10,91),two(10.1,91.5),two(10.2,92)]),'claude',T+10*MIN)
assert.deepEqual([r.window,r.lasts],['7-day window','runs out'])
assert.equal(runway(pace([two(30,92)]),'claude',T).window,'7-day window')
r=runway(pace([100]),'claude',T+MIN)
assert.deepEqual([r.left,r.lasts,r.emptyAt],[0,'runs out',T])
// Old readings and windows that have reset since are not passed off as current.
assert.equal(runway(pace([10]),'claude',T+2*HOUR),null)
assert.equal(runway(pace([five(90,T+MIN)]),'claude',T+2*MIN),null)
assert.equal(runway(pace([[{name:'x',used:50}]]),'claude',T).resetsAt,null)
// Only the last 90 minutes set the pace.
near(runway(pace([0,40,40,40.5,41],45*MIN),'claude',T+180*MIN).perHour,1/1.5,1e-6)

// jcode usage --json
const limit=(name,usage_percent,resets_at)=>({name,usage_percent,resets_at})
const usage={providers:[{provider_name:'Anthropic (Claude) (someone@example.com)',limits:[limit('5-hour window',30.000002,'2026-12-24T03:10:00+00:00'),limit('7-day window',101,null)],error:null},
 {provider_name:'OpenAI (ChatGPT) (someone@example.com)',limits:[limit('5-hour window',2,'soon')],error:null},{provider_name:'OpenAI-compatible (API key)',limits:[],error:null},{provider_name:'Google Gemini',limits:[]}]}
const windows=readWindows(usage)
assert.deepEqual(windows,{claude:[{name:'5-hour window',used:30.000002,resetsAt:Date.parse('2026-12-24T03:10:00Z')},{name:'7-day window',used:100,resetsAt:null}],openai:[{name:'5-hour window',used:2,resetsAt:null}]})
assert.ok(!JSON.stringify(windows).includes('someone'))
for(const bad of [null,undefined,'x',{},{providers:{}},{providers:[null,{},{provider_name:5}]}])assert.deepEqual(readWindows(bad),{claude:[],openai:[]})
assert.deepEqual(readWindows({providers:[usage.providers[0],{...usage.providers[0]}]}).claude,[],'two accounts cannot be told apart')
assert.equal(readWindows({providers:[{...usage.providers[0],error:'x'},usage.providers[0]]}).claude.length,2)
assert.deepEqual(readWindows({providers:[{provider_name:'Claude',limits:[limit('a',5),limit('b',null)]}]}).claude,[])

// The Usage tab
const text=rows=>rows.map(row=>row.map(part=>part[0]).join('')).join('\n')
const check=(ctx,now)=>{for(let w=0;w<=130;w++)for(const row of usageRows(ctx,w,now))assert.ok(row.every(part=>part.length===2&&typeof part[0]==='string')&&row.reduce((n,[t])=>n+size(t),0)<=w,`width ${w}: ${text([row])}`)}
const day=t=>{const d=new Date(t);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
let ctx={state:newForecast(),panels:new Map(),board:{tasks:[]},slots:2,pool:false,limits:{}}
check(ctx,T)
let shown=text(usageRows(ctx,80,T))
for(const part of [/No tasks yet/,/Time left is a rough guess until 3 tasks have finished/,/Claude +no usage reported/,/Codex +no usage reported/,/Off\. Each agent/,/No work yet today/])assert.match(shown,part)
assert.ok(!/NaN|undefined|0s left/.test(shown))
const now=T+10*MIN, state=pace([30,35,40])
for(let k=0;k<3;k++)sample(state,'openai',[{name:'7-day window \x1b[31m宽宽宽',used:10,resetsAt:T+50*HOUR}],T+k*5*MIN)
for(let k=0;k<3;k++)learn(state,{size:'small',ms:4*MIN,guess:3*MIN,provider:'claude',ok:true},T)
ctx={state,slots:2,pool:true,limits:{'B1':1e6,A1:100000,constructor:1},board:{tasks:[...diamond,job('E9','small',{status:'failed'}),job('E10','small',{status:'done'})]},
 panels:new Map([['A1',{id:'A1',provider:'openai',today:{day:day(now),tasks:1,tokensIn:90000,tokensOut:20000,ms:5*MIN}}],['B1',{id:'B1',provider:'claude',today:{day:'2001-01-01',tasks:9,tokensIn:5,tokensOut:5,ms:5}}],
  ['B1.1',{id:'B1.1',provider:'claude',today:{day:day(now),tasks:2,tokensIn:1250000,tokensOut:NaN,ms:80*MIN}}],['B1.2',{id:'B1.2',provider:'claude'}],['Queue',{lines:[]}]])}
check(ctx,now)
shown=text(usageRows(ctx,100,now))
if(process.env.SHOW)console.log(shown)
for(const part of [/1 of 6 tasks/,/~\d+m left  between \d+m and /,/! 1 task failed/,/usually 25% off, from the last 3 tasks/,/Claude .* 60% left/,/lasts ~1h at this pace/,/5-hour window, resets in 4h 50m/,/Codex .* 90% left/,/not going down right now/,/Codex 90% left, Claude 60% left/,/Codex has more left/,/A1 +1 task +90k in, 20k out +5m +110% of 100k limit/,/B1 +0 tasks .* 0% of 1M limit/,/B1\.1 +2 tasks +1\.3M in, 0 out +1h 20m/])assert.match(shown,part)
assert.ok(!/B1\.2|Queue|\x1b|NaN/.test(shown))
assert.match(text(usageRows({...ctx,board:{...ctx.board,paused:true}},100,now)),/left once resumed/)
assert.match(text(usageRows({...ctx,board:{tasks:[job('E1','small',{status:'failed'})]}},100,now)),/0% done  0 of 1 task/)

// The first guesses are settings.
useSettings({settings:{minSmall:1,minMedium:2,minLarge:50}})
assert.deepEqual(['small','medium','large',undefined].map(size=>guess(null,{size}).ms/MIN),[1,2,50,2])
// While tasks take longer than guessed, the percent of the whole job never goes back.
{
 const {newForecast,learn,overall}=await import('../src/forecast.js'), M=60000, state=newForecast()
 const board={since:0,tasks:[1,2,3,4].map(n=>({id:`E${n}`,size:'small',kind:'code',status:'waiting',after:[],added:n,priority:3}))}
 let last=0
 for(let now=M,k=0;k<4;k++){
  const t=board.tasks[k];Object.assign(t,{status:'running',started:now,agent:'B1',guess:{ms:3*M}})
  for(const end=now+9*M;now<end;now+=20000){const {pct}=overall(board,state,1,now);if(pct<last)throw Error(`${last} went back to ${pct}`);last=pct}
  Object.assign(t,{status:'done',ended:now});learn(state,{size:'small',kind:'code',ms:9*M,ok:true,guess:3*M})
  const {pct}=overall(board,state,1,now);if(pct<last)throw Error(`${last} went back to ${pct} at the end of a task`);last=pct
  if(Math.abs(pct-25*(k+1))>12)throw Error(`${pct}% after ${k+1} of 4 equal tasks`)
 }
}
