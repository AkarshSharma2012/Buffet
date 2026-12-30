import assert from 'node:assert/strict'
import test from 'node:test'
import {newAlerts,question} from '../src/alerts.js'
import {topic} from '../src/away.js'
import {unseal} from '../src/phone.js'
import {answered,message} from '../src/team.js'
const key=Buffer.alloc(32,7).toString('base64')
function setup(alerts={calls:true,updates:true}){
 const s={now:1e12,out:[],timers:[],ok:true,phone:{id:'p1',key,alerts}}
 s.a=newAlerts({phones:()=>[s.phone],now:()=>s.now,every(){},later:(go,ms)=>s.timers.push([ms,go]),
  get:async(url,{body})=>{if(!s.ok)throw Error('offline');assert.equal(url,'https://ntfy.sh/'+topic(key,'alerts'));assert.ok(body.length<4096,'more would become an attachment');s.out.push(unseal(Buffer.from(key,'base64'),'alert|p1',body));return {ok:true}}})
 s.after=ms=>{s.now+=ms;s.a.look()}
 return s
}
test('an alert goes out when Buffet was left alone',()=>{
 const s=setup();s.after(30000)
 s.a.add({title:'E3 failed',text:'**Fix** `login`\nnow',go:'task:E3',urgent:true});s.a.look()
 assert.equal(s.out.length,0,'someone was here half a minute ago')
 s.after(31000)
 assert.equal(s.out.length,1);assert.deepEqual([s.out[0].urgent,s.out[0].title,s.out[0].text,s.out[0].go],[true,'E3 failed','Fix login now','task:E3'])
 s.after(60000);assert.equal(s.out.length,1,'once')
})
test('it goes away when the user was there after it',()=>{
 const s=setup();s.a.add({title:'x',urgent:true});s.now+=10000;s.a.touch();s.after(200000);assert.equal(s.out.length,0)
})
test('several problems at once are one call',()=>{
 const s=setup();s.after(100000);for(const title of ['a','b'])s.a.add({title,urgent:true});s.a.look()
 assert.deepEqual(s.out.map(o=>o.urgent),[true,false]);assert.notEqual(s.out[0].id,s.out[1].id)
 s.after(200000);s.a.add({title:'c',urgent:true});s.a.look();assert.equal(s.out[2].urgent,true)
})
test('a phone only gets what it asked for',()=>{
 for(const [alerts,want] of [[undefined,[]],[{calls:false,updates:false},[]],[{calls:true,updates:false},[true]],[{calls:false,updates:true},[false,false]]]){
  const s=setup(null);s.phone.alerts=alerts;s.after(100000);s.a.add({title:'a',urgent:true});s.a.add({title:'b'});s.a.look()
  assert.deepEqual(s.out.map(o=>o.urgent),want)
 }
})
test('it tries again when the computer is offline, and says the same trouble once',async()=>{
 const s=setup();s.after(100000);s.ok=false;for(let n=0;n<3;n++)s.a.add({title:'a',key:'k'});s.a.look()
 await new Promise(setImmediate);assert.equal(s.timers.length,1);s.ok=true;s.timers[0][1]();assert.equal(s.out.length,1)
})
test('questions',()=>{
 for(const [text,want] of [['Done. Should I delete the old table?','Should I delete the old table?'],['Which one do you want?\n\n- A\n- B','Which one do you want?'],['**Deploy to production now?**','Deploy to production now?'],
  ['All tests pass.',null],['Why did it fail? The port was taken.',null],['Done. Is there anything else I can help with?',null],['Fixed. What would you like to do next?',null],['See `a?b`.',null],['',null]])assert.equal(question(text),want,text)
})
test('how a turn ends decides what the phone hears',async()=>{
 const heard=[], alert=a=>heard.push([a.title,a.text,!!a.urgent]), p={id:'B1'}
 answered(alert,p,0,['⚙ read','All done.']);answered(alert,p,0,['Shall I merge it?']);answered(alert,p,1,['✗ Not logged in']);answered(alert,p,-1,['■ stopped']);answered(alert,p,0,['ok','■ Paused after 10 rounds of sub agent work. Send a message to continue'])
 assert.deepEqual(heard,[['B1 answered','All done.',false],['B1 asks','Shall I merge it?',true],['B1 stopped','Not logged in',true],['B1 needs your go-ahead','Paused after 10 rounds of sub agent work. Send a message to continue',true]])
 const panels=new Map([['A1',{id:'A1',provider:'claude',lines:[]}]]), ends=[]
 const send=async(p,text,{show})=>{p.lines.push(show,'Hi');return 0};send.after=(p,code,lines)=>ends.push([p.id,code,lines])
 await message(panels,panels.get('A1'),'hello',send);assert.deepEqual(ends,[['A1',0,['Hi']]])
})
