import assert from 'node:assert/strict'
import {SETTINGS,changed,findSetting,get,resetSettings,set,show,step,useSettings} from '../src/settings.js'
const config={slots:6,settings:{rounds:'many',subs:99,theme:'pink',chiefAuto:2}};useSettings(config)
// Values that cannot be right fall back to the default, and old root values still count.
assert.deepEqual([get('slots'),get('rounds'),get('subs'),get('theme'),get('chiefAuto')],[6,10,8,'buffet',2])
assert.equal(new Set(SETTINGS.map(s=>s.key)).size,SETTINGS.length)
for(const s of SETTINGS){assert.equal(set(s.key,'reset'),undefined,s.key);assert.equal(get(s.key),s.def);assert.equal(changed(s.key),false);assert.ok(set(s.key,'rubbish!'),s.key);assert.equal(get(s.key),s.def);step(s.key,1);step(s.key,-1);assert.equal(get(s.key),s.def,s.key)}
for(const [key,text,want] of [['speedTeam','1.5k',1500],['speedTeam','off',0],['teamDaily','2m',2e6],['speedAgent','80/s',80],['lowPlan','20%',20],['graphRange','10min','10 min'],['pool','on',true]]){assert.equal(set(key,text),undefined);assert.equal(get(key),want)}
assert.match(set('slots','0'),/from 1 to 16/);assert.match(set('slots','99'),/from 1 to 16/);assert.match(set('size','huge'),/small, medium, large/);assert.match(set('speedTeam','-5'),/or off/)
assert.deepEqual([show('speedTeam'),show('teamDaily'),show('pool')],['no limit','2,000,000','on'])
assert.deepEqual([findSetting('team speed')?.key,findSetting('SPEEDTEAM')?.key,findSetting('graph'),findSetting('')],['speedTeam','speedTeam',undefined,undefined])
resetSettings();assert.deepEqual(config,{});assert.equal(get('slots'),4)
