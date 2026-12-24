import assert from 'node:assert/strict'
import {SETTINGS,changed,findSetting,get,resetSettings,set,show,step,useSettings} from '../src/settings.js'
const config={slots:6,settings:{rounds:'many',subs:99,theme:'pink',chiefAuto:2}};useSettings(config)
// Values that cannot be right fall back to the default, and old root values still count.
assert.deepEqual([get('slots'),get('rounds'),get('subs'),get('theme'),get('chiefAuto')],[6,10,8,'buffet',2])
assert.equal(new Set(SETTINGS.map(s=>s.key)).size,SETTINGS.length)
for(const s of SETTINGS){assert.equal(set(s.key,'reset'),undefined,s.key);assert.equal(get(s.key),s.def);assert.equal(changed(s.key),false);assert.ok(set(s.key,'rubbish!'),s.key);assert.equal(get(s.key),s.def);step(s.key,1);step(s.key,-1);assert.equal(get(s.key),s.off&&!s.def&&s.max>=1e5?s.step:s.def,s.key);set(s.key,'reset')}
for(const [key,text,want] of [['speedTeam','1.5k',1500],['speedTeam','off',0],['speedAgent','80/s',80],['lowPlan','20%',20],['graphRange','10min','10 min'],['pool','on',true],['teamDaily','500,000',5e5],['teamDaily','1,500,000',15e5],['teamDaily','1,5m',15e5],['redraw','120 ms',120],['redraw','300ms',300],['usageEvery','2 min',120],['teamDaily','2m',2e6]]){assert.equal(set(key,text),undefined);assert.equal(get(key),want)}
assert.match(set('slots','0'),/from 1 to 16/);assert.match(set('slots','99'),/from 1 to 16/);assert.match(set('size','huge'),/small, medium, large/);assert.match(set('speedTeam','-5'),/or off/)
assert.deepEqual([show('speedTeam'),show('teamDaily'),show('pool')],['no limit','2,000,000','on'])
assert.deepEqual([findSetting('team speed')?.key,findSetting('SPEEDTEAM')?.key,findSetting('graph'),findSetting('')],['speedTeam','speedTeam',undefined,undefined])
// What Buffet shows can be typed back in, a wrong unit is refused, and next to nothing is not "no limit".
for(const s of SETTINGS.filter(s=>s.type==='number'))for(const v of [s.min,s.max,s.def])if(v){assert.equal(set(s.key,show(s.key,v)),undefined,`${s.key} ${show(s.key,v)}`);assert.equal(get(s.key),v,s.key)}
for(const [key,text] of [['speedTeam','0.4'],['usageEvery','100 ms'],['speedTeam','5 min'],['subs','4%']])assert.ok(set(key,text),`${key} ${text}`)
// Holding the arrow to spend less ends at the smallest limit, never at none.
for(const key of ['keyDaily','speedTeam']){set(key,key==='keyDaily'?'300000':'1000');let before=get(key);for(let k=0;k<40;k++){step(key,-1);assert.ok(get(key)>0&&get(key)<=before,key);before=get(key)}}
set('teamDaily','1m');step('teamDaily',-1);assert.equal(get('teamDaily'),9e5)
resetSettings();assert.deepEqual(config,{});assert.equal(get('slots'),4)
