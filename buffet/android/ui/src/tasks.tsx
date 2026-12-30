// The board: what is being done, what needs you and what comes next.
import {useState} from 'react'
import {AnimatePresence, motion} from 'motion/react'
import {ChevronDown, Pause, Play, Plus} from 'lucide-react'
import {cn} from '@/lib/utils'
import {Bar, EASE, Empty, Group, Mark, Round, Row, Screen, Wait, cap, plural} from './parts'
import {run, sheet, useApp, type Any} from './store'

const GROUPS = [['failed', 'Needs you'], ['running', 'Working'], ['waiting', 'Up next'], ['paused', 'On hold']]
const number = (t: Any) => Number(t.id.slice(1))
export const and = (list: string[]) => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`
export function about(t: Any, waits: Any) {
 if (t.status === 'running') return `${t.agent}, ${t.pct || 0}%`
 if (t.status === 'failed') return (t.note || '').replace(/^bash /, '').replace(/( failed): [^]*$/, '$1') || (t.agent ? `Failed on ${t.agent}` : 'Failed')
 if (t.status === 'waiting') return waits?.[t.id] ? `After ${and(waits[t.id])}` : cap([t.agent && `For ${t.agent}`, t.priority === 1 && 'first'].filter(Boolean).join(', ')) || t.note
 return t.agent
}
const One = ({t, waits, sub = about(t, waits)}: Any) => <motion.div layout="position" transition={{duration: .3, ease: EASE}} style={{'--inset': '50px'} as Any}>
 <Row lines onClick={() => sheet({kind: 'task', id: t.id})} icon={<span className={cn(sub && 'self-start')}><Mark t={t} /></span>} title={<span className={cn(t.status === 'done' && 'text-muted-foreground')}>{t.title}</span>} sub={sub} side={<span className="font-mono text-[12.5px] text-faint">{t.id}</span>} /></motion.div>
export function Tasks() {
 const {base, views} = useApp('base', 'views'), [open, setOpen] = useState(false), tasks: Any[] = base?.tasks ?? [], p = base?.progress, waits = views.Tasks?.waits, done = tasks.filter(t => t.status === 'done').sort((a, b) => number(b) - number(a)), rest = tasks.some(t => t.status !== 'done')
 return <Screen title="Tasks" sub={!base ? '' : !tasks.length ? '' : [`${p?.done ?? done.length} of ${p?.total ?? tasks.length} done`, base.paused ? 'on hold' : p?.left && `about ${p.left} left`].filter(Boolean).join(', ')}
  actions={<>{rest && <Round label={base.paused ? 'Continue all' : 'Hold all'} solid={base.paused} onClick={() => run(base.paused ? '/go' : '/pause')}>{base.paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" strokeWidth={0} />}</Round>}<Round label="New task" onClick={() => sheet({kind: 'task+'})}><Plus /></Round></>}>
  {!base ? <Wait /> : !tasks.length ? <Empty title="Nothing to do"><button type="button" className="min-h-11 text-foreground underline underline-offset-4" onClick={() => sheet({kind: 'task+'})}>Add a task</button></Empty> : <>
   {rest && p && <Bar pct={p.pct} label="All tasks" className="mb-6" />}
   {GROUPS.map(([status, name]) => {const list = tasks.filter(t => t.status === status).sort((a, b) => a.priority - b.priority || number(a) - number(b)); return !!list.length && <Group key={status} title={name}>{list.map(t => <One key={t.id} t={t} waits={waits} />)}</Group>})}
   {!!done.length && <Group>
    <Row title={plural(done.length, 'finished task')} onClick={() => setOpen(!open)} aria-expanded={open}><ChevronDown className={cn('size-5 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} /></Row>
    <AnimatePresence initial={false}>{open && <motion.div initial={{height: 0}} animate={{height: 'auto'}} exit={{height: 0}} transition={{duration: .32, ease: EASE}} className="overflow-hidden"><div className="rows">{done.map(t => <One key={t.id} t={t} />)}<Row title="Clear finished tasks" onClick={() => run('/clean')} /></div></motion.div>}</AnimatePresence></Group>}
  </>}
 </Screen>
}
