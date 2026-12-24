import assert from 'node:assert/strict'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {EventEmitter} from 'node:events'
import {COLORS,SETTINGS,changed,get,set,useSettings} from '../src/settings.js'
import {change,settingChoices,settingClick,settingKey,settingsView} from '../src/settings-view.js'
import {THEMES,chatRows,color,paint,size,tint} from '../src/render.js'
import {limitText,planWarning,speedRows} from '../src/usage-view.js'
import {events,logRows,record} from '../src/log.js'
import {count} from '../src/stats.js'
import {startUI} from '../src/ui.js'
const config={};useSettings(config)
const text=rows=>rows.map(r=>r.map(([t])=>t).join(''))
// /set finds a setting by its key or its name, and says what is allowed.
assert.equal(change('speedTeam 500').text,'Team speed limit is now 500/s')
assert.equal(change('graphs start with 10 min').key,'graphRange')
assert.equal(change('claude colour red').key,'claudeColor');assert.equal(get('claudeColor'),'red')
assert.match(change('theme').text,/Theme is buffet\. It can be buffet, ocean/)
assert.match(change('slots 40').wrong,/from 1 to 16/);assert.match(change('nonsense 4').wrong,/No single setting is called "nonsense 4"/)
assert.equal(change('speedTeam reset').text,'Team speed limit is now no limit')
// Suggestions: settings first, then values. A typed number is never swapped for a longer one.
assert.equal(settingChoices('').length,SETTINGS.length)
assert.deepEqual(settingChoices('theme ').map(c=>c.name),['buffet','ocean','forest','mono','contrast','reset'].map(v=>`/set theme ${v}`))
assert.deepEqual(settingChoices('theme o').map(c=>c.name),['/set theme ocean'])
assert.deepEqual(settingChoices('speedTeam 5').map(c=>[c.name,c.run]),[['/set speedTeam 5',true]])
assert.match(settingChoices('speedT')[0].desc,/Team speed limit: no limit/)
// The list fits any size, and the chosen setting is always in view.
for(let w=1;w<180;w+=7)for(const h of [1,3,6,9,14,40])for(const s of SETTINGS){
 const v=settingsView({key:s.key,see:true},w,h)
 assert.equal(v.rows.length,h,`${w}x${h}`)
 for(const row of text(v.rows))assert.ok(size(row)<=w,`${w}x${h}: ${row}`)
 assert.ok(v.hits.some(x=>x.key===s.key),`${s.key} at ${w}x${h}`)
}
set('slots','6')
const shown=text(settingsView({key:'slots',see:true},56,13).rows)
assert.ok(shown.some(r=>/^● Tasks at once +< +6 >$/.test(r)));assert.ok(shown.includes('How many board tasks run at the same time'));assert.ok(shown.includes('1 to 16. Usually 4'))
// Keys: up, down, left, right, Enter and r.
let saves=0;const view={key:'slots'}, save=()=>saves++
assert.equal(settingKey(view,'\x1b[C',save),true);assert.equal(get('slots'),7)
assert.equal(settingKey(view,'\r',save),'/set slots ')
settingKey(view,'\x1b[B',save);assert.equal(view.key,'subs');settingKey(view,'\x1b[A',save)
assert.equal(settingKey(view,'r',save),true);assert.equal(changed('slots'),false);assert.equal(saves,2)
// A message such as "run it" is not a reset.
set('slots','9');settingKey(view,'r',save);assert.equal(settingKey(view,'u',save),'ru');assert.equal(get('slots'),9)
assert.equal(settingKey(view,'x',save),undefined)
settingClick(view,{key:'pool',by:1},save);assert.equal(get('pool'),true);assert.equal(view.key,'pool')
// Every theme and agent colour is readable on its own background.
const levels=[0,95,135,175,215,255], rgb=n=>n<16?null:n>231?Array(3).fill(8+(n-232)*10):[Math.floor((n-16)/36),Math.floor((n-16)/6)%6,(n-16)%6].map(k=>levels[k])
const light=n=>rgb(n).map(v=>v/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,k)=>sum+v*[.2126,.7152,.0722][k],0)
const ratio=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)}, part=(s,k)=>Number(new RegExp(`${k};5;(\\d+)`).exec(s)[1])
for(const theme of Object.keys(THEMES)){
 set('theme',theme);paint()
 const back=part(color.base,48)
 for(const key of ['base','dim','bright','brand','good','warn','bad','code'])assert.ok(ratio(part(color[key],38),back)>=(theme==='contrast'?7:4.5),`${key} in ${theme}`)
 for(const key of ['into','out','other'])assert.ok(ratio(part(color[key],38),back)>=3,`${key} in ${theme}`)
 for(const key of ['bright','warn'])for(const on of ['strip','pick'])assert.ok(ratio(part(color[key],38),part(color[on],48))>=4.5,`${key} on ${on} in ${theme}`)
 assert.ok(ratio(part(color.button,38),part(color.button,48))>=4.5)
 for(const n of Object.values(COLORS))assert.ok(ratio(n,back)>=4.5,`${n} in ${theme}`)
}
set('theme','mono');paint();assert.equal(tint({provider:'claude'}),tint({provider:'openai'}))
// Lines that are remembered between drawings follow a new theme too.
const coded=()=>chatRows(['see `x`'],20,'')[0].at(-1)[1], plain=coded();assert.notEqual(plain,(set('theme','ocean'),paint(),coded()));assert.equal(coded(),color.code)
set('theme','buffet');set('claudeColor','pink');paint();assert.equal(tint({provider:'claude'}),`38;5;${COLORS.pink}`)
// A plan warns once, and again only after it was above the mark.
const low=new Set();set('warnAt','10')
assert.deepEqual([12,9,8,11,7].map(left=>!!planWarning(low,'claude',left)),[false,true,false,false,true])
set('warnAt','off');assert.equal(planWarning(low,'claude',1),undefined)
// Speeds and limits.
assert.equal(limitText('out'),'');set('speedTeam','2');set('speedAgent','30')
assert.equal(limitText('out'),'Limit: team 2/s, each agent 30/s');assert.equal(limitText('in'),'')
set('speedCounts','both');assert.match(limitText('in'),/in and out together/);set('speedCounts','out')
count('B1',{in:60000,out:600},Date.now()-20000)
const agents=new Map([['B1',{id:'B1',provider:'claude',syncing:'waiting 9s, team over 2 tokens a second',lines:[]}],['A1',{id:'A1',provider:'openai',lines:[]}]])
const now=text(speedRows(agents,90)).join('\n')
assert.match(now,/Team +in 1k\/s out 10\/s/);assert.match(now,/B1 +in 1k\/s out 10\/s +waiting \d+s, team over 2 tokens a second/);assert.doesNotMatch(now,/A1/)
for(let w=0;w<100;w++)for(const row of text(speedRows(agents,w)))assert.ok(size(row)<=w)
// A shorter log takes effect at once.
for(let k=0;k<150;k++)record('B1','info',`line ${k}`)
set('logLines','100');assert.equal(logRows(agents,80).length,100);record('B1','info','last');assert.equal(events.length,100)

// The real screen: button, keys, clicks, and typing.
const screen=(w,h)=>{
 const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), grid=[], sent=[], app={config,forecast:{},board:{tasks:[]},engine:{lanes:()=>1},changed(){app.saved=(app.saved??0)+1}}
 const panels=new Map([...agents,['Queue',{id:'Queue',lines:[],status:'',app}]])
 const write=s=>{let x=0,y=0;for(const m of s.matchAll(/\x1b\[(\d+);(\d+)H|\x1b\[[0-9;?]*[A-Za-z]|([^\x1b])/gu)){if(m[1]){y=+m[1]-1;x=+m[2]-1;grid[y]??=[]}else if(m[3])grid[y][x++]=m[3]}}
 const stop=startUI({config:{},home:mkdtempSync(path.join(tmpdir(),'buffet-set-')),panels,submit:c=>{sent.push(c)}},{stdin:input,stdout:{columns:w,rows:h,write}})
 const lines=()=>grid.map(r=>r.join('')), feed=s=>input.emit('data',s)
 const click=(t,end)=>{const y=lines().findIndex(l=>l.includes(t));assert.ok(y>=0,`${t} is on screen`);const x=end?lines()[y].lastIndexOf(end)+1:lines()[y].indexOf(t)+2;feed(`\x1b[<0;${x};${y+1}M\x1b[<0;${x};${y+1}m`)}
 return {lines,feed,click,sent,stop,app,panels}
}
for(const [w,h] of [[60,20],[80,24],[120,30],[170,46]]){
 for(const k of ['slots','speedTeam','pool'])set(k,'reset')
 const s=screen(w,h)
 // While agents work the top bar shows the speed, and every button is there or under More.
 assert.match(s.lines()[0],/in 1k\/s out 10\/s/)
 for(const l of s.lines())assert.ok(size(l)<=w)
 if(!/ Settings /.test(s.lines()[0]))s.click('More ▾')
 s.click('Settings')
 assert.ok(s.lines().some(l=>/Speed and usage/.test(l)),`${w}x${h}`)
 s.feed('\x1b[C');assert.equal(get('speedTeam'),10);assert.equal(s.app.saved,1)
 s.click('When too fast','>');assert.equal(get('speedAction'),'stop');s.click('When too fast','<');assert.equal(get('speedAction'),'wait')
 s.feed('\r');assert.match(s.lines().at(-1),/❯ \/set speedAction/);s.feed('\x15')
 // Typing works, and arrows do not change settings then.
 s.feed('hi there');s.feed('\x1b[C');assert.equal(get('speedAction'),'wait');s.feed('\r');assert.deepEqual(s.sent.splice(0),['hi there'])
 const top=()=>s.lines().findIndex(l=>/Speed and usage/.test(l)), wheel='\x1b[<65;20;8M'
 for(let k=0;k<30;k++)s.feed(wheel)
 assert.equal(top(),-1);assert.ok(s.lines().some(l=>/Warn when a plan is below/.test(l)),`the end shows at ${w}x${h}`)
 s.feed('\x1b[5~'.repeat(8));assert.ok(top()>0)
 s.feed('/settings\r');assert.equal(top(),-1)
 s.feed('/set speedTeam 70\r');assert.deepEqual(s.sent.splice(0),['/set speedTeam 70'])
 set('showSpeed','off');s.feed('x\x15');assert.doesNotMatch(s.lines()[0],/out 10\/s/);set('showSpeed','on')
 s.stop()
}
// In a small Live panel that is not in use, arrows keep moving panels.
const s=screen(170,46);s.panels.get('Queue').tab='Settings';s.feed('x\x15')
const was=JSON.stringify(config);s.feed('\x1b[C');assert.equal(JSON.stringify(config),was);s.stop()
