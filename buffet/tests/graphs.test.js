import assert from 'node:assert/strict'
import {graphRows,sparkRows,RANGES} from '../src/graphs.js'
import {count,mark} from '../src/stats.js'
import {size} from '../src/render.js'
const now=Date.now(), panels=new Map([['B1',{id:'B1',provider:'claude'}]]), text=rows=>rows.map(r=>r.map(([t])=>t).join(''))
assert.deepEqual(sparkRows(80,now),[])
assert.match(text(graphRows(panels,{},80,40,now)).join('\n'),/Tokens in per minute +nothing yet/)
count('Slow',{msgs:9,out:9000},now-3*3600000)
for(let k=0;k<30;k++){count('B1',{in:4000,cached:3000,out:50,timed:50,ms:1000,wait:2500,waits:1,msgs:1,tools:2},now-k*60000);mark('B1','busy',1,now-k*60000)}
count('B1.1',{in:1000,out:10,fails:1},now);mark('B1.1','busy',1,now);mark('claude','left',64,now)
const seen=text(graphRows(panels,{},120,60,now)).join('\n')
for(const want of [/121k, 74% from cache/,/1510 in all|2k in all/,/30 in all/,/60 in all/,/50 tokens a second|51 tokens a second|50\.\d tokens a second/,/2\.5s on average/,/up to 2 at once/,/Errors +1 in all/,/Claude plan left +64%/,/B1 .*120k in, 2k out/,/B1\.1 .*1k in, 10 out/])assert.match(seen,want)
// The scale says what it is, and tokens without a measured time do not count as speed.
assert.match(text(graphRows(panels,{range:'1 day',agent:'Slow'},36,60,now)).join('\n'),/ 0\.15┤/)
assert.match(text(graphRows(panels,{range:'1 day'},120,60,now)).join('\n'),/50 tokens a second/)
// One agent's view leaves the others and the plans out.
const only=text(graphRows(panels,{agent:'B1.1'},120,60,now)).join('\n')
assert.match(only,/1k, 0% from cache/);assert.doesNotMatch(only,/plan left|120k/)
// Nothing may be wider than the panel, at any size.
for(const range of Object.keys(RANGES))for(let w=12;w<230;w+=7)for(const h of [8,24,60])
 for(const row of [...text(graphRows(panels,{range},w,h,now)),...text(sparkRows(w,now))])assert.ok(size(row)<=w,`${range} ${w}x${h}: ${row}`)
