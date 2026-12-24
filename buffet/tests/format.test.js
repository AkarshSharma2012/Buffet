import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import path from 'node:path'
import {EventEmitter} from 'node:events'
import {autoTree,tiles} from '../src/layout.js'
import {panelItems,sorted} from '../src/format.js'
import {startUI} from '../src/ui.js'
const agent=(id,provider,parent)=>[id,{id,provider,parent,lines:[]}]
const panels=new Map([agent('A1','openai'),agent('B1','claude'),['Queue',{id:'Queue',lines:[]}],['Chat',{id:'Chat',room:true,lines:[],posts:[]}],agent('B1.1','claude','B1'),agent('B1.2','openai','B1')])
const ids=[...panels.keys()]
const boxes=opts=>Object.fromEntries(tiles(ids,160,40,{ratio:.5,focus:'A1',tree:autoTree(panels,ids,160,opts)}).map(b=>[b.id,b]))
// Every arrangement shows each panel once and fills the screen exactly.
for(const mode of [undefined,'grid','rows','main'])for(const side of [undefined,'right','bottom']){
 const all=Object.values(boxes({mode,side}))
 assert.equal(all.length,ids.length)
 assert.equal(all.reduce((n,b)=>n+b.w*b.h,0),160*40,`${mode} ${side}`)
}
assert.equal(boxes({mode:'grid'}).A1.h,boxes({mode:'grid'})['B1.2'].h)
assert.equal(boxes({mode:'rows'}).A1.w,boxes({mode:'rows'})['B1.1'].w)
assert.ok(boxes({mode:'main',main:'B1.1'})['B1.1'].w>60)
assert.equal(boxes({side:'bottom'}).Queue.x,0)
// Auto sort: a team with a working sub agent leads, then the latest used.
assert.deepEqual(sorted(panels),['A1','B1','B1.1','B1.2'])
panels.get('A1').started=50;panels.get('B1.2').proc={};panels.get('B1.2').started=10
assert.deepEqual(sorted(panels),['B1','B1.2','A1','B1.1'])
assert.ok(boxes({order:sorted(panels)}).B1.x<boxes({order:sorted(panels)}).A1.x)
assert.ok(boxes({order:sorted(panels)})['B1.2'].y<boxes({order:sorted(panels)})['B1.1'].y)

const home=mkdtempSync(path.join(tmpdir(),'buffet-format-'));writeFileSync(path.join(home,'layout-work.json'),'{"ratio":0.5}')
const input=Object.assign(new EventEmitter(),{setRawMode(){},setEncoding(){}}), sent=[], grid=[]
const write=s=>{let x=0,y=0;for(const m of s.matchAll(/\x1b\[(\d+);(\d+)H|\x1b\[[0-9;?]*[A-Za-z]|([^\x1b])/gu)){if(m[1]){y=+m[1]-1;x=+m[2]-1;grid[y]??=[]}else if(m[3])grid[y][x++]=m[3]}}
const close=startUI({config:{},home,panels,submit:c=>{sent.push(c)}},{stdin:input,stdout:{columns:160,rows:40,write}})
const lines=()=>grid.map(r=>r.join('')), text=()=>lines().join('\n')
const click=t=>{const y=lines().findIndex(l=>l.includes(t));assert.ok(y>=0,`${t} is on screen`);const x=lines()[y].indexOf(t)+2;input.emit('data',`\x1b[<0;${x};${y+1}M\x1b[<0;${x};${y+1}m`)}
const at=t=>lines().find(l=>l.includes(t)).indexOf(t)
const before=text()
click('Format ▾')
for(const t of ['Reset to default','Auto sort','Even grid','One big','Along the bottom','Load work'])assert.match(text(),new RegExp(t))
click('Format ▾');assert.equal(text(),before,'a second click closes it')
click('Format ▾');click('Auto sort')
assert.ok(at('B1 Claude')<at('A1 OpenAI'));assert.doesNotMatch(text(),/Even grid/)
click('Format ▾');click('Along the bottom');assert.equal(at('─ Live')<5,true)
input.emit('data','/format\r');assert.match(text(),/Even grid/)
input.emit('data','\r')
assert.match(text(),/Layout reset to default/)
assert.equal(lines().slice(0,-2).join('\n'),before.split('\n').slice(0,-2).join('\n'),'reset puts everything back')
input.emit('data','/format\r\x1b[B\x1b[B\x1b[B\r')
assert.match(text(),/Arranged in a grid/)
click('Format ▾');click('Save this layout');assert.match(lines().at(-1),/❯ \/save/)
click('Format ▾');click('Show team chat');assert.deepEqual(sent.splice(0),['/close Chat'])
// One agent's settings are all in its menu, and a click is enough to change each of them.
const pages=page=>panelItems({layout:{},panels,home,send:c=>sent.push(c),fill:t=>()=>sent.push(t),float(){},limit:()=>'300,000'},'A1',page), pick=(page,name)=>{pages(page).find(i=>i.name===name).run();return sent.splice(0)}
sent.length=0
for(const name of ['Model','Effort','Speed','Job label','Folder','Tokens a day'])assert.ok(pages().some(i=>i.name===name&&(i.run||i.page)),name)
assert.deepEqual([pick('limit','1M'),pick('limit','No limit'),pick('job','Tester'),pick('job','No job'),pick('effort','high'),pick('speed','fast'),pick('folder','shared')].flat(),['/limit A1 1M','/limit A1 off','/job A1 Tester','/job A1','/effort A1 high','/speed A1 fast','/folder A1 shared'])
assert.ok(pages('limit').find(i=>i.name==='300k').on)
for(const p of panels.values())p.closed=p.id
input.emit('data','/format\r\x1b')
await new Promise(r=>setTimeout(r,700))
assert.match(text(),/Every panel is closed/)
click('Open everything');assert.deepEqual(sent,['/open all'])
close()
// The panel menu changes the priority of what that agent works on.
{
 const {panelItems}=await import('../src/format.js'), sent=[], task={id:'E1',agent:'B1',status:'running',priority:3}
 const panels=new Map([['B1',{id:'B1',provider:'claude',lines:[]}],['Queue',{id:'Queue',app:{board:{tasks:[task]}}}]]), ui={layout:{},panels,send:t=>sent.push(t),fill:()=>()=>{},float(){}}
 assert.equal(panelItems(ui,'B1','').find(i=>i.name==='Priority').desc,'E1 is P3 ›')
 panelItems(ui,'B1','priority').find(i=>i.name==='P1').run();assert.deepEqual(sent,['/priority E1 1'])
 task.status='done';assert.ok(panelItems(ui,'B1','priority').some(i=>i.name.includes('no task yet')))
}
