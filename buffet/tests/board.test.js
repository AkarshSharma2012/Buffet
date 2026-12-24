import assert from 'node:assert/strict'
import {addPlan,addTask,blockedBy,boardRows,clearDone,editTask,findTask,moveTask,newBoard,parsePlan,pauseTask,readSteps,ready,removeTask,resumeTask,retry,setPriority,swap} from '../src/board.js'
import {size} from '../src/render.js'
import {useSettings} from '../src/settings.js'
const ids=list=>list.map(t=>t.id)
const make=(...tasks)=>{const board=newBoard();tasks.forEach((t,k)=>addTask(board,typeof t==='string'?{title:t}:t,1000+k));return board}
const text=row=>row.map(p=>p[0]).join('')

// Adding: defaults, clamping, and plain refusals.
let b=newBoard()
assert.deepEqual(b,{tasks:[],next:1,paused:false})
assert.deepEqual(addTask(b,{title:'  Fix\n the\tlogin  ',text:' do it\nwell\0 ',priority:'2',size:'LARGE',kind:'code',agent:'b1.1',swarm:'S1'},5),
 {id:'E1',title:'Fix the login',text:'do it\nwell',priority:2,size:'large',kind:'code',after:[],status:'waiting',agent:'B1.1',pinned:true,swarm:'S1',added:5,tries:0})
assert.deepEqual(addTask(b,{text:'only text',priority:NaN,size:'huge',kind:7},6),
 {id:'E2',title:'only text',text:'only text',priority:3,size:'medium',kind:'other',after:[],status:'waiting',added:6,tries:0})
assert.deepEqual([99,-4,Infinity,null,'',true,'x',2.4].map(priority=>addTask(b,{title:'t',priority}).priority),[5,1,5,3,3,3,3,2])
assert.deepEqual(addTask(b,{title:'t',after:['e1','1','E2']}).after,['E1','E2'])
assert.equal([...addTask(b,{title:'😀'.repeat(5000)}).title].length,120)
const before=b.tasks.length, next=b.next
assert.throws(()=>addTask(b,{title:' \n ',text:''}),/Say what the task is/)
assert.throws(()=>addTask(b),/Say what the task is/)
assert.throws(()=>addTask(b,{title:'t',text:'x'.repeat(20001)}),/too long/)
assert.throws(()=>addTask(b,{title:'t',after:['E99']}),/no task E99/)
assert.throws(()=>addTask(b,{title:'t',agent:'whoever'}),/no agent called whoever/)
assert.deepEqual([b.tasks.length,b.next],[before,next],'a refused task leaves nothing behind')
b=newBoard();for(let n=0;n<200;n++)addTask(b,{title:'t'})
assert.throws(()=>addTask(b,{title:'t'}),/full at 200/)
b.tasks[0].status='done'
assert.equal(addTask(b,{title:'t'}).id,'E201')

// Finding.
b=make('one','two','three')
for(const q of ['e3','E3',' 3 ',3,'E03'])assert.equal(findTask(b,q)?.id,'E3')
for(const q of ['E9','','x3',null,undefined,-3,3.5,'E3 E1','__proto__'])assert.equal(findTask(b,q),undefined)

// Moving, priority and swapping.
Object.assign(findTask(b,1),{agent:'A1',why:'free'})
assert.equal(moveTask(b,'e1','b1.2').agent,'B1.2')
assert.equal(findTask(b,1).pinned,true)
assert.equal(findTask(b,1).why,undefined)
assert.ok(!('agent' in moveTask(b,'E1',null))&&!('pinned' in findTask(b,1)))
assert.throws(()=>moveTask(b,'E1','not an agent'),/no agent/)
assert.throws(()=>moveTask(b,'E8','A1'),/no task E8/)
assert.equal(setPriority(b,1,'1').priority,1)
for(const bad of [0,6,2.5,NaN,'high',null])assert.throws(()=>setPriority(b,1,bad),/from 1/)
moveTask(b,1,'A1')
swap(b,'e1','e2')
assert.deepEqual(b.tasks.slice(0,2).map(t=>[t.agent,t.pinned,t.priority]),[[undefined,undefined,3],['A1',true,1]])
assert.ok(!('agent' in b.tasks[0]))
assert.throws(()=>swap(b,1,1),/different/)
b.tasks[1].status='running'
assert.throws(()=>swap(b,1,2),/E2 is running/)
assert.equal(b.tasks[0].priority,3,'nothing half swapped')
for(const act of [()=>moveTask(b,2,'A1'),()=>removeTask(b,2),()=>pauseTask(b,2),()=>retry(b,2),()=>editTask(b,2,{text:'new'})])assert.throws(act,/E2 is running/)
b.tasks[1].status='done'
assert.throws(()=>swap(b,1,2),/already done/)
assert.throws(()=>moveTask(b,2,'A1'),/already done/)

// Editing is all or nothing, and cannot make a loop.
b=make('one',{title:'two',after:[1]},{title:'three',after:[2]})
assert.deepEqual(editTask(b,1,{title:'uno',size:'small',kind:'Test'}),{...b.tasks[0],title:'uno',size:'small',kind:'test',text:'one'})
assert.throws(()=>editTask(b,1,{after:['E3']}),/E3 already waits for E1/)
assert.throws(()=>editTask(b,1,{after:[1]}),/cannot wait for itself/)
assert.throws(()=>editTask(b,1,{title:'x',size:'big'}),/small, medium or large/)
assert.throws(()=>editTask(b,1,{kind:'magic'}),/Kind is one of/)
assert.throws(()=>editTask(b,1,{title:' '}),/title/)
assert.throws(()=>editTask(b,1,{text:' '}),/empty/)
assert.throws(()=>editTask(b,1,{text:'x'.repeat(20001)}),/too long/)
assert.equal(b.tasks[0].title,'uno')
assert.deepEqual(editTask(b,3,{after:null}).after,[])

// Removing and clearing let go of the tasks that waited.
b=make('one',{title:'two',after:[1]},{title:'three',after:[1,2]})
removeTask(b,'e1')
assert.deepEqual(b.tasks.map(t=>t.after),[[],['E2']])
findTask(b,2).status='done'
assert.equal(clearDone(b),1)
assert.equal(clearDone(b),0)
assert.deepEqual(b.tasks.map(t=>[t.id,t.after]),[['E3',[]]])
assert.equal(addTask(b,{title:'n'}).id,'E4','ids are not used twice')

// Retry, pause, resume.
let t=findTask(b,3)
assert.throws(()=>retry(b,3),/has not run/)
Object.assign(t,{status:'failed',agent:'A1',why:'free',started:1,ended:2,steps:{done:1,total:2},best:80,note:'broke',result:'r',tries:1})
assert.throws(()=>pauseTask(b,3),/already failed/)
retry(b,3)
assert.deepEqual(t,{id:'E3',title:'three',text:'three',priority:3,size:'medium',kind:'other',after:[],status:'waiting',added:1002,tries:1})
assert.throws(()=>resumeTask(b,3),/not paused/)
pauseTask(b,3);pauseTask(b,3)
assert.equal(t.status,'paused')
assert.deepEqual(ids(ready(b)),['E4'])
assert.equal(resumeTask(b,3).status,'waiting')
Object.assign(moveTask(b,3,'B1'),{status:'failed'})
assert.equal(retry(b,3).agent,'B1','a chosen agent stays chosen')

// Order: priority, then how much work it frees up, then age.
b=make('old','small key','big key',{title:'c',after:[2]},{title:'d',after:[3]},{title:'e',after:[5]},{title:'urgent',priority:1})
assert.deepEqual(ids(ready(b)),['E7','E3','E2','E1'])
findTask(b,3).status='failed'
assert.deepEqual(blockedBy(b,findTask(b,5)),['E3'])
assert.deepEqual(blockedBy(b,findTask(b,6)),['E5'])
assert.deepEqual(ids(ready(b)),['E7','E2','E1'],'a failed task still holds the ones after it')
findTask(b,3).status='done'
assert.deepEqual(ids(ready(b)),['E7','E2','E5','E1'])
assert.deepEqual(blockedBy(b,findTask(b,5)),[])
assert.deepEqual(ready(newBoard()),[])

// Restoring from a file anyone could have edited.
for(const bad of [null,undefined,3,'x',[],{tasks:'x'},{tasks:{}},{tasks:[null,1,'x',{},{id:'E1'}],next:'9',paused:'yes'}])assert.deepEqual(newBoard(bad),{tasks:[],next:1,paused:false})
b=newBoard({next:2,paused:true,tasks:[
 {id:'E1',title:'a',status:'done',started:1,ended:5,steps:{done:9,total:3},guess:{ms:1,low:NaN,high:2},result:'ok',agent:'A1',evil:1},
 {id:'E1',title:'twin',status:'waiting'},
 {id:'E2',title:'b',status:'running',agent:'A1',why:'w',started:5,steps:{done:1,total:2},best:50,after:['E1','E9','E2','E3'],priority:77,size:'x',kind:'x',added:'x',tries:-1},
 {id:'E3',title:'c',status:'waiting',after:['E2'],agent:'B1',pinned:true,added:7,guess:{ms:3,low:1,high:9}},
 {id:'E07',title:'d',status:'waiting'},{id:'E8',title:'e',status:'odd'},{id:'E9',title:'f',status:'waiting',text:'x'.repeat(20001)},{id:'__proto__',title:'g',status:'waiting'}]},42)
const base={size:'medium',kind:'other',priority:3,tries:0}
assert.deepEqual(b,{next:4,paused:true,tasks:[
 {...base,id:'E1',title:'a',text:'a',after:[],status:'done',agent:'A1',added:42,started:1,ended:5,steps:{done:3,total:3},result:'ok'},
 {...base,id:'E2',title:'b',text:'b',after:['E1','E3'],status:'waiting',added:42,priority:5},
 {...base,id:'E3',title:'c',text:'c',after:[],status:'waiting',agent:'B1',pinned:true,added:7,guess:{ms:3,low:1,high:9}}]},'the loop between E2 and E3 is cut once')
assert.deepEqual(ids(ready(b)),['E3'])
const full=make('a',{title:'b',after:[1],agent:'A1',swarm:'S1',priority:1})
assert.deepEqual(newBoard(JSON.parse(JSON.stringify(full))),full,'a saved board comes back the same')
assert.equal(newBoard({next:Number.MAX_SAFE_INTEGER,tasks:[]}).next,1)

// Plans in a reply.
const plan=json=>'Here is the plan.\n```tasks\n'+json+'\n```\nShall I start?'
let p=parsePlan(plan(JSON.stringify([{ref:'a',title:'One',task:'do\n```js\nx\n```\nthen'},{title:'Two',task:'go',size:'small',priority:1,after:'a',agent:'B1'}],null,1)))
assert.deepEqual(p,{items:[{ref:'a',title:'One',task:'do\n```js\nx\n```\nthen'},{title:'Two',task:'go',size:'small',priority:1,agent:'B1',after:['a']}],errors:[],rest:'Here is the plan.\n\nShall I start?'})
assert.equal(parsePlan('```tasks\r\n[{"task":"a"}]```\r\nand\r\n```tasks\r\n{"task":"b"}\r\n```').items.length,2)
assert.deepEqual(parsePlan('No plan\n```js\nx\n```'),{items:[],errors:[],rest:'No plan\n```js\nx\n```'})
for(const none of ['',null,undefined])assert.deepEqual(parsePlan(none),{items:[],errors:[],rest:''})
assert.match(parsePlan(plan('nope')).errors[0],/not valid JSON/)
assert.match(parsePlan('x\n```tasks\n[{"task":').errors[0],/no end/)
assert.deepEqual(parsePlan(plan('null')).items,[])
p=parsePlan(plan('[null,1,{"title":"T"},{"task":" "},{"task":5},{"task":"fine","ref":1,"after":[2,null,{}]}]'))
assert.equal(p.errors.length,5)
assert.match(p.errors[2],/"T" was empty/)
assert.deepEqual(p.items,[{ref:'1',title:'fine',task:'fine',after:['2']}])

// Names in a block resolve whatever order they come in. What cannot be placed is reported, and the rest still goes in.
b=make('there')
let r=addPlan(b,[{ref:'b',title:'B',task:'b',after:['a','E1']},{ref:'a',title:'A',task:'a'},{ref:'E1',title:'C',task:'c'},{title:'D',task:'d',after:['e1','b'],priority:1}],{swarm:'S2',priority:4},9)
assert.deepEqual(r.errors,[])
const byTitle=Object.fromEntries(r.tasks.map(x=>[x.title,x]))
assert.deepEqual(byTitle.B.after,[byTitle.A.id,byTitle.C.id],'a name in the block wins over a task id')
assert.deepEqual(byTitle.D.after,[byTitle.C.id,byTitle.B.id])
assert.deepEqual([byTitle.A.swarm,byTitle.A.priority,byTitle.D.priority,byTitle.A.added],['S2',4,1,9])
b=make('there')
r=addPlan(b,[{ref:'x',title:'X',task:'x',after:['y']},{ref:'y',title:'Y',task:'y',after:['x']},{ref:'s',title:'Self',task:'s',after:['s']},{title:'Lost',task:'l',after:['E77']},{title:'Bare',task:'n',after:[1]},{title:'Next',task:'n',after:['E3']},{title:'Who',task:'w',agent:'bob'},{ref:'q',title:'Q',task:'q',after:['E1']},{ref:'Q',title:'Dup',task:'q'},null,{title:'Empty'}])
assert.deepEqual(r.tasks.map(x=>[x.id,x.title,x.after]),[['E2','Q',['E1']]])
assert.equal(r.errors.length,10)
for(const [name,why] of [['X','wait for each other'],['Y','wait for each other'],['Self','wait for each other'],['Lost','E77'],['Bare','waits for 1'],['Next','E3'],['Who','no agent called bob'],['Dup','two tasks have the ref'],['Empty','empty']])assert.ok(r.errors.some(e=>e.includes(`"${name}"`)&&e.includes(why)),name)
assert.deepEqual(addPlan(b,'nonsense',null),{tasks:[],errors:[]})
r=addPlan(newBoard(),Array.from({length:300},(_,k)=>({title:'t',task:'t',ref:`r${k}`})))
assert.equal(r.tasks.length,200)
assert.deepEqual(r.errors,['The board is full at 200 open tasks, so 100 were not added.'])

// The agent's own to-do list, in every form jcode takes. First the whole list as phases and lanes.
const item=(name,status)=>({name,status,priority:'high',confidence:'plausible'})
const steps=(tracker,input,tool='todo')=>readSteps(tracker,tool,typeof input==='string'?input:JSON.stringify(input))
const phases=[{phase:1,lanes:[{lane:'a',items:[item('one','completed'),item('two','in_progress')]},{lane:'b',items:[item('three','pending')]}]},{phase:2,lanes:[{lane:'a',dependencies:['one'],items:[item('four','pending')]}]}]
let k={}
assert.deepEqual(steps(k,{intent:'plan',phases,plan:{},goals:[]}),{done:1,total:4,current:'two'})
assert.deepEqual(steps(k,{}),{done:1,total:4,current:'two'},'reading the list changes nothing')
assert.deepEqual(steps(k,{goals:[{delivery_state:'delivered'}],update:null,add:''}),{done:1,total:4,current:'two'})
assert.deepEqual(steps(k,{update:[{name:'two',status:'completed'},{name:'three',status:'In Progress',rename_to:'drei'}]}),{done:2,total:4,current:'drei'})
assert.deepEqual(steps(k,{update:[{name:'four',priority:'low',status:null},{name:'nobody',status:'completed'}]}),{done:2,total:4,current:'drei'})
assert.deepEqual(steps(k,{update:{name:'drei',rename_to:'four'},add:[{...item('five','pending'),after:'four'},item('one','pending')],cancel:[{name:'four',reason:'no need'}]}),{done:2,total:4,current:'four'},'names are looked up before any change')
assert.deepEqual(steps(k,{remove:['one']}),{done:1,total:3,current:'four'})
assert.deepEqual(steps(k,{phases,update:[{name:'five',status:'completed'}]}),{done:1,total:3,current:'four'},'jcode refuses a list and changes together')
assert.deepEqual(steps(k,{phases:JSON.stringify(phases)}),{done:1,total:4,current:'two'})
assert.deepEqual(steps(k,{phases:[]}),null)
assert.deepEqual(steps(k,{add:[item('new','done')]}),{done:1,total:1,current:null})
// The older form: a flat list with ids.
k={}
const old=[{id:'t1',content:'same words',status:'finished'},JSON.stringify({id:'t2',content:'same words',status:'in-progress'}),{id:'t3',content:'gone',status:'cancelled'},{id:'t1',content:'twice',status:'done'},{status:'done'},null,7]
assert.deepEqual(steps(k,{todos:old},'TodoWrite'),{done:1,total:2,current:'same words'})
assert.deepEqual(steps(k,{update:'[{"id":"t2","status":"complete","content":"b"}]',add:{id:'t4',content:'c',status:'whatever'},remove:'["t3"]'}),{done:2,total:3,current:null})
assert.deepEqual(steps(k,{remove:['t2',5,null,'zz']}),{done:1,total:2,current:null})
assert.equal(steps(k,{todos:[item('__proto__','done')]}).done,1)
// Nothing to go on.
for(const raw of ['','{"todos":[{"na','null','[]','3','"x"',undefined])assert.equal(readSteps({},'todo',raw),null)
assert.equal(steps({},{update:[{name:'from an earlier task',status:'completed'}]}),null)
assert.equal(steps({},{todos:old},'bash'),null)
assert.equal(readSteps({},undefined,'{}'),null)
assert.deepEqual(steps({list:'bad'},{todos:[item('a','done')]}),{done:1,total:1,current:null})
assert.equal([...steps({},{todos:[item('x'.repeat(15000),'in_progress')]}).current].length,200)

// Rows.
const panels=new Map([['A1',{id:'A1',provider:'openai'}],['B1.1',{id:'B1.1',provider:'claude'}]])
b=make({title:'run it',agent:'B1.1',priority:1},'ready one',{title:'held back',after:[2]},'on hold','broken',{title:'held by a failure',after:[5]})
const NOW=5_000_000
Object.assign(findTask(b,1),{status:'running',started:NOW-100_000})
pauseTask(b,4);findTask(b,5).status='failed'
for(let n=0;n<7;n++)Object.assign(addTask(b,{title:`done ${n}`},NOW),{status:'done',started:1000,ended:191_000+n})
const looks=[()=>({pct:45.6,ms:240_000}),()=>null,undefined,()=>({pct:100,ms:0}),()=>({pct:NaN}),()=>({pct:-5,ms:NaN}),()=>({pct:5,ms:9e7})]
let rows=boardRows(b,panels,80,NOW,looks[0]).map(text)
assert.match(rows[0],/^█+░+ +7 of 13 done$/)
assert.deepEqual(rows.slice(1).map(l=>/E\d+/.exec(l)[0]),['E1','E2','E3','E6','E4','E5','E13','E12','E11','E10','E9'])
assert.match(rows[1],/^● E1  P1 run it +B1\.1 +████░░░░ 45% ~4m left$/)
assert.match(rows[2],/^○ E2  P3 ready one .*next$/)
assert.match(rows[3],/after E2$/)
assert.match(rows[5],/^─ .*paused$/)
assert.match(rows[6],/^× .*failed$/)
assert.match(rows[7],/^√ E13 P3 done 6 .*done in 3m 10s$/)
assert.match(text(boardRows(b,panels,80,NOW,looks[1])[1]),/1m 40s$/)
assert.match(text(boardRows(b,panels,80,NOW-1e6)[1]),/0s$/,'a clock that went back')
assert.match(text(boardRows(b,panels,80,NOW,looks[3])[1]),/ 99% ~1s left$/,'100% means done')
assert.match(text(boardRows(b,panels,80,NOW,looks[5])[1]),/░{8} +0%$/)
assert.match(text(boardRows(b,panels,80,NOW,looks[6])[1]),/~1d 1h left$/)
b.paused=true
assert.match(text(boardRows(b,panels,80,NOW)[0]),/7 of 13 done, paused$/)
Object.assign(findTask(b,2),{title:'修正😀'.repeat(20)});findTask(b,13).started=9e9;delete findTask(b,12).ended
findTask(b,3).after=['E1','E2','E4','E5','E6']
rows=boardRows(b,panels,80,NOW).map(text)
assert.ok(rows.some(l=>/E3 .*after E1 \+4$/.test(l)))
assert.ok(rows.some(l=>/E13 .* done$/.test(l)))
// Never wider than the panel, whatever the width.
for(const board of [b,newBoard()])for(const look of looks)for(const width of [...Array(130).keys(),NaN,-3,20.5])
 for(const row of boardRows(board,panels,width,NOW,look))assert.ok(size(text(row))<=(width>0?width:0),`${width}: ${text(row)}`)
rows=boardRows(newBoard(),panels,80).map(text)
assert.equal(rows.length,2)
assert.match(rows[0],/\/task/)
assert.match(rows[1],/\/chief/)
if(process.env.SHOW)for(const w of [90,60,40])console.log(boardRows(b,panels,w,NOW,looks[0]).map(text).join('\n')+'\n')

// What a new task gets when nobody says so. What is said wins, and saved tasks keep theirs.
useSettings({settings:{priority:1,size:'large'}});b=make('a',{title:'b',priority:4,size:'small'})
assert.deepEqual(b.tasks.map(t=>[t.priority,t.size]),[[1,'large'],[4,'small']]);assert.equal(newBoard(JSON.parse(JSON.stringify(b))).tasks[1].priority,4)
