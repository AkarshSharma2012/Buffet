import assert from 'node:assert/strict'
import {pausedFor,speed,tooFast} from '../src/pace.js'
import {DAY,count,rows,STEP} from '../src/stats.js'
import {useSettings} from '../src/settings.js'
const T=Math.ceil(Date.now()/STEP)*STEP, S=1000, near=(a,b,why)=>assert.ok(Math.abs(a-b)<1e-6,`${why??''} ${a} is not ${b}`)
const limit=settings=>useSettings({settings})
limit({})
assert.deepEqual(speed('B1',T),{in:0,out:0});assert.equal(tooFast('B1',T),null)
count('B1',{in:6000,cached:5000,out:600},T);count('claude',{fails:1},T);count('A1',{in:600,out:1200},T+STEP)
// Averaged over 60 seconds, for one agent and for everyone. Old rows fade out over their own 10 seconds.
const at=T+30*S
assert.deepEqual([speed('B1',at),speed('A1',at),speed(undefined,at),speed('A2',at)],[{in:100,out:10},{in:10,out:20},{in:110,out:30},{in:0,out:0}])
near(speed('B1',T+65*S).out,5);assert.equal(speed('B1',T+70*S).out,0)
assert.equal(tooFast('B1',at),null,'no limit, no wait')
// Which tokens count, and whose limit it is.
limit({speedAgent:9})
assert.deepEqual(tooFast('B1',at),{who:'agent',speed:10,limit:9,ms:T+61*S-at});assert.equal(tooFast(undefined,at),null)
limit({speedAgent:10});assert.equal(tooFast('B1',at),null,'exactly at the limit is fine')
limit({speedAgent:50,speedCounts:'in'});assert.equal(tooFast('B1',at).speed,100);assert.equal(tooFast('A1',at),null)
limit({speedAgent:105,speedCounts:'both'});assert.equal(tooFast('B1',at).speed,110)
// The longer wait wins, and an agent that did nothing still waits for the team.
limit({speedAgent:5,speedTeam:28});assert.equal(tooFast('B1',at).who,'agent');assert.equal(tooFast('A2',at).who,'team')
limit({speedAgent:9,speedTeam:15});assert.equal(tooFast('B1',at).who,'team')
assert.equal(pausedFor({id:'A2'},at),'waiting 43s, team over 15 tokens a second')
limit({speedAgent:9});assert.equal(pausedFor({id:'B1'},at),'waiting 31s, over 9 tokens a second');assert.equal(pausedFor({id:'A2'},at),null)
// `ms` is right: just before it is still too fast, and then it is not.
for(const s of [{speedTeam:1},{speedTeam:12},{speedTeam:29},{speedTeam:3,speedWindow:15},{speedTeam:2,speedWindow:600},{speedTeam:50,speedCounts:'both'}]){
 limit(s)
 const from=T+12*S, {ms,speed:now,limit:most}=tooFast('B1',from)
 assert.ok(now>most&&ms>0);assert.ok(tooFast('B1',from+ms-5),JSON.stringify(s));assert.equal(tooFast('B1',from+ms),null,JSON.stringify(s))
}
limit({speedTeam:1,speedWindow:600});assert.match(pausedFor({id:'B1'},at),/^waiting 1\dm, /)
// A clock that was set back must not hold agents for hours.
limit({speedTeam:1});assert.equal(tooFast('B1',T-3600*S),null)
assert.equal(rows.length,3)
// A turn far over the limit is paid for in full, so the average stays what the user set, also with a short window.
for(const speedWindow of [10,60,600]){
 rows.length=0;limit({speedAgent:1000,speedCounts:'in',speedWindow})
 let now=T+DAY, used=0;const from=now
 while(now<from+6*3600*S){const fast=tooFast('C1',now);if(fast){now+=fast.ms;continue}for(let k=0;k<5;k++){count('C1',{in:100000},now);used+=100000;now+=3*S}}
 const real=used/((now-from)/S);assert.ok(real>850&&real<1100,`${real} a second with a window of ${speedWindow}s`)
}
// Raising the limit frees an agent sooner. A new lower one does not count what was used before it.
rows.length=0;limit({speedAgent:10});count('D1',{out:36000},T+2*DAY);assert.ok(tooFast('D1',T+2*DAY).ms>3500*S)
limit({speedAgent:1000});assert.equal(tooFast('D1',T+2*DAY+70*S),null)
limit({});count('D2',{out:900000},T+2*DAY);limit({speedAgent:1});assert.equal(tooFast('D2',T+2*DAY+80*S),null)
