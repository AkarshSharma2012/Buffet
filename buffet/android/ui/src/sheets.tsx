// Everything that slides up from the bottom: details, choices and small forms.
import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react'
import {AnimatePresence, motion} from 'motion/react'
import {AtSign, ChevronLeft, CircleAlert, FolderOpen, GitMerge, Layers, ListPlus, MessagesSquare, Minus, Plus, Swords, Terminal, UserPlus} from 'lucide-react'
import {BottomSheet} from '@/components/motion/bottom-sheet'
import {HoldActionButton} from '@/components/motion/hold-action-button'
import {Switch} from '@/components/motion/switch'
import {Act, Big, EASE, Face, Field, Group, Grow, Mark, Row, Segments, cap, doing, nice, orb} from './parts'
import {Prose} from './prose'
import {about as status} from './tasks'
import {buzz, call, change, deeper, offer, openChat, poll, run, s, say, set, shallower, sheet, show, shut, stop, toast, useApp, write, type Any} from './store'

const icon = (Icon: Any) => <Icon className="size-[22px] shrink-0" strokeWidth={1.75} />
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

/* An agent */
function Agent({id}: Any) {
 const {base, views} = useApp('base', 'views'), a = base?.agents.find((x: Any) => x.id === id), i = views.Map?.agents.find((x: Any) => x.id === id) ?? {}
 // Closing it closes this too.
 useEffect(() => {if (base && !a) shut()}, [!a])
 if (!a) return null
 const pick = (title: string, word: string, now: string, more?: Any) => () => deeper({kind: 'pick', title, cmd: `/${word} ${id} `, now, agent: id, ...more}), waiting = /to bring over$/.test(i.text ?? '')
 return <>
  <div className="flex items-center gap-3.5 px-1 pb-5"><Face a={a} busy={a.busy} state={doing(i.text).orb} size={52} /><div className="min-w-0"><h2 className="truncate text-[20px] leading-6 font-semibold tracking-tight">{[id, a.job].filter(Boolean).join(' ')}</h2>
   <p className="truncate pt-0.5 text-[14.5px] text-muted-foreground">{a.plan}{a.quota == null ? '' : `, ${a.quota}% left`}</p></div></div>
  <Group>
   <Row title="Model" side={a.model} go onClick={pick('Model', 'model', a.model, {search: true})} />
   <Row title="Effort" side={nice(a.effort)} go onClick={pick('Effort', 'effort', a.effort)} />
   {a.provider === 'openai' && <Row title="Speed" side={cap(i.speed || 'standard')} go onClick={pick('Speed', 'speed', i.speed || 'standard')} />}
   {!a.chief && <Row title="Job" side={a.job || 'None'} go onClick={() => deeper({kind: 'say', cmd: `/job ${id} `, title: 'Job', label: 'What it does', text: a.job, button: 'Save', line: true, empty: true})} />}
   {i.folder && !a.chief && <Row title="Works in" side={i.folder === 'own' ? 'Its own copy' : 'Main folder'} go onClick={pick('Works in', 'folder', i.folder)} />}
  </Group>
  <Group>
   {a.busy && <Act title="Stop" run={() => stop(id)} />}
   {waiting && <Act title="Bring its work over" sub={cap(i.text)} run={() => run(`/bring ${id}`)} />}
   <Act title="New conversation" sure="Start over with an empty chat?" run={async () => {if (await run('/new', id)) shut()}} />
   <Row title="Older conversations" go onClick={() => deeper({kind: 'pick', title: 'Older conversations', cmd: '/resume ', agent: id, none: 'There are none yet'})} />
   {!a.chief && !a.parent && <Row title="Add a sub agent" go onClick={() => deeper({kind: 'pick', title: 'Model', cmd: '/add ', end: ` ${id}`, search: true, then: 'agent'})} />}
  </Group>
  {!a.chief && <Group>
   <Act title="Close" sure={a.busy ? `Stop and close ${id}?` : `Close ${id}?`} run={async () => {if (await run(`/close ${id} now`)) {set({pages: []}); shut()}}} />
   {a.parent && <Act title="Remove for good" sure={waiting ? 'Remove it with the work that was not brought over?' : `Remove ${id} for good?`} run={async () => {if (await run(`/remove ${id}${waiting ? ' now' : ''}`)) set({pages: []})}} />}
  </Group>}</>
}

/* A list to choose from: the same choices as Buffet's own prompt line */
function Choose({cmd, end = '', now = '', agent, search, none, then}: Any) {
 const {offline} = useApp('offline'), [list, setList] = useState<Any[] | null>(null), [find, setFind] = useState(''), [wait, setWait] = useState(''), last = useRef(0)
 useEffect(() => {const mine = ++last.current; offer(cmd + find, agent).then(l => {if (mine === last.current && l) setList(l)})}, [cmd, find, agent, offline])
 const choose = async (c: Any) => {
  setWait(c.name)
  const r = await say(c.name + end, agent)
  setWait('')
  toast(r.hint, !r.ok)
  const added = r.ok && then === 'agent' && /^Added (\S+)/.exec(r.hint)?.[1]
  if (added) sheet({kind: 'agent', id: added}); else if (r.ok) shallower()
 }
 return <>
  {search && <Field value={find} onChange={setFind} label="Search" placeholder="Search" className="mb-4" />}
  {!list ? <div className="grid h-40 place-items-center">{orb('searching', 32)}</div> : !list.length ? <p className="px-4 py-8 text-center text-[15px] text-muted-foreground">{none ?? 'Nothing found'}</p>
   : <Group>{list.map(c => {
    // An older conversation is known by how it began, not by its name.
    const name = c.name.slice(cmd.length), what = c.desc.replace(/^Add on /, '').replace(/, in use$/, ''), [when, began] = cmd === '/resume ' ? what.split(/ {2,}/) : []
    return <Row key={c.name} title={began ?? (name === 'all' ? 'All of them' : nice(name))} sub={began ? when : what} lines checked={!wait && (/, in use$/.test(c.desc) || (!!now && name.toLowerCase() === now.toLowerCase()))} side={wait === c.name ? orb('working') : null} disabled={!!wait} onClick={() => choose(c)} />})}</Group>}</>
}

/* Starting something */
function New({chat}: Any) {
 const {base} = useApp('base'), ask = (title: string, cmd: string, label: string, button: string) => () => deeper({kind: 'say', title, cmd, label, button, agent: chat})
 return <>
  <Group>
   <Row icon={icon(ListPlus)} title="New task" onClick={() => {set({form: {who: chat && chat !== 'Chief' && chat !== 'Chat' ? chat : ''}}); deeper({kind: 'task+'})}} />
   <Row icon={icon(UserPlus)} title="New agent" onClick={() => deeper({kind: 'pick', title: 'Model', cmd: '/add ', search: true, then: 'agent'})} />
   {!chat && <Row icon={icon(FolderOpen)} title="Reopen an agent" onClick={() => deeper({kind: 'pick', title: 'Reopen', cmd: '/open ', none: 'No agent is closed'})} />}
  </Group>
  <Group>
   <Row icon={icon(AtSign)} title="Message everyone" onClick={ask('Message everyone', '/all ', 'Goes to every orchestrator', 'Send')} />
   <Row icon={icon(MessagesSquare)} title="Discuss as a team" onClick={ask('Discuss as a team', '/discuss ', 'What should they talk about?', 'Start')} />
   <Row icon={icon(GitMerge)} title="Ask several models" onClick={ask('Ask several models', '/merge ', 'They answer, and the best parts are combined', 'Ask')} />
   <Row icon={icon(Swords)} title="Race two models" onClick={ask('Race two models', '/race ', 'Both build it, and the better one is kept', 'Start')} />
   {base?.agents.length > 0 && <Row icon={icon(Terminal)} title="All commands" onClick={() => {const id = chat && chat !== 'Chat' ? chat : base.agents[0].id; if (chat !== id) openChat(id); shut(); write(id, '/')}} />}
  </Group></>
}
// One field and one button. What is typed goes behind a command.
function Say({cmd, label, button, text = '', line, empty, agent}: Any) {
 const [value, setValue] = useState(text), [wait, setWait] = useState(false)
 return <form className="grid gap-3" onSubmit={async e => {
  e.preventDefault(); setWait(true)
  // These read one line only.
  const ok = await run((cmd + (line || /^\/(build|post)/.test(cmd) ? plain(value) : value.trim())).trim(), agent === 'Chat' ? undefined : agent)
  setWait(false)
  if (!ok) return
  if (cmd === '/discuss ' && s.base?.room !== undefined) openChat('Chat'); else if (/^\/(merge|race) /.test(cmd)) openChat('Chief'); else if (cmd.startsWith('/job')) shallower(); else shut()
 }}>
  <Field area={!line} value={value} onChange={setValue} label={label} placeholder={label} autoFocus autoCapitalize={line ? 'none' : undefined} />
  <Big type="submit" disabled={wait || (!empty && !value.trim())}>{wait ? orb('working') : button}</Big></form>
}
// The form lives in the store, because choosing an agent for it is a sheet of its own.
const fill = (more: Any) => set({form: {...s.form, ...more}})
function ForWhom() {
 const {base, form} = useApp('base', 'form'), pick = (who: string) => {fill({who}); shallower()}
 return <Group><Row title="Whoever is free" checked={!form.who} onClick={() => pick('')} />{base?.agents.filter((a: Any) => !a.chief).map((a: Any) => <Row key={a.id} title={a.id} sub={[a.job, a.model].filter(Boolean).join(', ')} checked={form.who === a.id} onClick={() => pick(a.id)} />)}</Group>
}
function NewTask() {
 const {form: {text = '', who = '', first = false, split = 'one'}} = useApp('form'), [wait, setWait] = useState(false)
 return <form className="grid gap-3" onSubmit={async e => {
  e.preventDefault(); setWait(true)
  const ok = await run(split === 'many' ? `/swarm ${text.trim()}` : ['/task', first && 'p1', who && `@${who}`, text.trim()].filter(Boolean).join(' '))
  setWait(false); if (ok) shut()
 }}>
  <Field area value={text} onChange={(text: string) => fill({text})} label="What needs doing?" placeholder="What needs doing?" autoFocus />
  <Segments label="How" options={[{id: 'one', name: 'One task'}, {id: 'many', name: 'Split it up'}]} value={split} onChange={(split: string) => fill({split})} />
  {split === 'one' ? <Group className="mt-0!"><Row title="Who" side={who || 'Whoever is free'} go onClick={() => deeper({kind: 'whom'})} /><Row title="Do it first"><Switch checked={first} ariaLabel="Do it first" onCheckedChange={(first: boolean) => fill({first})} /></Row></Group>
   : <p className="px-1 text-[14px] leading-5 text-muted-foreground">The Chief splits the goal, and extra agents work on the parts at the same time.</p>}
  <Big type="submit" disabled={wait || !text.trim()}>{wait ? orb('working') : split === 'one' ? 'Add task' : 'Start'}</Big></form>
}

/* A task */
// Long texts start short, so what can be done stays in reach.
function More({children}: {children: ReactNode}) {
 const inner = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false), [long, setLong] = useState(false)
 useLayoutEffect(() => setLong(inner.current.offsetHeight > 250), [children])
 return <div className="relative mb-3 overflow-hidden rounded-2xl bg-card" style={long && !open ? {maxHeight: 216} : undefined}><div ref={inner}>{children}</div>
  {long && !open && <button type="button" onClick={() => setOpen(true)} className="absolute inset-x-0 bottom-0 flex h-20 items-end justify-center bg-linear-to-t from-card from-45% to-transparent pb-2.5 text-[14.5px] font-semibold">Show all</button>}</div>
}
function Task({id}: Any) {
 const {base, views} = useApp('base', 'views'), t = base?.tasks.find((x: Any) => x.id === id), more = views.Tasks?.task?.id === id ? views.Tasks.task : null
 useEffect(() => {if (base && !t) shut()}, [!t])
 if (!t) return null
 const is = (...list: string[]) => list.includes(t.status), text = more?.text && plain(more.text) !== plain(t.title) ? more.text : ''
 return <>
  <div className="flex gap-3 px-1 pb-4"><span className="pt-0.5"><Mark t={t} /></span><div className="min-w-0"><h2 className="text-[18px] leading-6 font-semibold break-words">{t.title}</h2><p className="pt-1 text-[14.5px] text-muted-foreground">{[id, is('failed') ? t.agent : status(t, views.Tasks?.waits), more?.took && `took ${more.took}`].filter(Boolean).join(', ')}</p></div></div>
  {is('failed') && t.note && <p className="mb-3 flex gap-2.5 rounded-2xl bg-card px-4 py-3 text-[14.5px] leading-5 break-words"><CircleAlert className="mt-px size-[18px] shrink-0" /><span className="min-w-0">{cap(t.note)}</span></p>}
  {(text || more?.result) && <More><div className="grid gap-4 px-4 py-3.5">{text && <Prose text={text} />}{more.result && <div>{text && <p className="pb-1.5 text-[13px] text-faint">Result</p>}<Prose text={more.result} /></div>}</div></More>}
  {more?.why && <p className="-mt-1 px-1 pb-5 text-[13px] leading-[18px] text-faint">{cap(more.why)}</p>}
  <Group>
   {is('paused') && <Act title="Continue" run={() => run(`/go ${id}`)} />}
   {is('failed', 'done') && <Act title="Run again" run={() => run(`/retry ${id}`)} />}
   {is('waiting', 'paused') && t.priority !== 1 && <Act title="Do it first" run={() => run(`/priority ${id} 1`)} />}
   {!is('done') && <Row title="Give it to" side={t.agent} go onClick={() => deeper({kind: 'pick', title: 'Give it to', cmd: `/move ${id} `, now: t.agent})} />}
   {is('running', 'waiting') && <Act title="Hold" run={() => run(`/pause ${id}`)} />}
   {base.agents.some((a: Any) => a.id === t.agent) && <Row title={`Open ${t.agent}`} go onClick={() => openChat(t.agent)} />}
   {!is('running') && <Act title="Drop" sure={`Take ${id} off the board?`} run={() => run(`/drop ${id}`)} />}
  </Group></>
}

/* Usage */
const Chart = ({charts, now}: Any) => <Group>{charts.map((c: string) => <Row key={c} title={c} checked={c === now} onClick={() => {set({chart: c}); shut()}} />)}</Group>
function Who() {
 const {base, only} = useApp('base', 'only'), go = (id: string) => {set({only: id}); shut(); poll()}
 return <Group><Row title="Everyone" checked={!only} onClick={() => go('')} />{base.agents.map((a: Any) => <Row key={a.id} title={a.id} sub={a.job} checked={only === a.id} onClick={() => go(a.id)} />)}</Group>
}
const Limit = ({id, now}: Any) => <>
 <p className="px-1 pb-4 text-[15px] leading-[21px] text-muted-foreground">The most tokens {id} may use in a day.</p>
 <Group>{['100k', '200k', '500k', '1m', '5m'].map(n => <Row key={n} title={n.replace('k', ',000').replace('m', ',000,000')} checked={now?.toLowerCase() === n} onClick={async () => {if (await run(`/limit ${id} ${n}`)) shut()}} />)}<Row title="No limit" checked={!now} onClick={async () => {if (await run(`/limit ${id} off`)) shut()}} /></Group></>

/* Settings */
function Setting({id}: Any) {
 const {views} = useApp('views'), o = views.Settings?.settings.find((x: Any) => x.key === id), [wait, setWait] = useState(false)
 if (!o) return null
 const send = async (value: Any) => {setWait(true); await change(o.key, value); setWait(false)}
 const Step = ({by, label, children}: Any) => <button type="button" aria-label={label} disabled={wait} onClick={() => send({by})} className="grid size-14 place-items-center rounded-full bg-card transition-transform active:scale-90">{children}</button>
 return <>
  {o.desc && <p className="px-1 pb-5 text-[15px] leading-[21px] text-muted-foreground">{o.desc}</p>}
  {o.type === 'choice' ? <Group>{o.options.map((c: string) => <Row key={c} title={nice(c)} checked={o.value === c} onClick={async () => {await send({value: c}); shut()}} />)}</Group>
   : <div className="flex items-center justify-between gap-3 px-2 pb-3"><Step by={-1} label="Less"><Minus className="size-6" /></Step><b aria-live="polite" className="truncate text-[28px] font-semibold tracking-tight tabular-nums">{nice(o.value)}</b><Step by={1} label="More"><Plus className="size-6" /></Step></div>}
  {o.changed && <Group className="mt-4"><Act title="Back to normal" run={() => send({value: 'reset'})} /></Group>}</>
}
const unpair = async (name: string) => {const r = await call('forget'); shut(); show(r); if (r.told === false) toast(`On the computer, remove ${name || 'this phone'} too: /phone remove ${name || 'NAME'}`, true)}
function Computer() {
 const {about} = useApp('about'), [address, setAddress] = useState(about.address)
 return <>
  <form className="grid gap-3" onSubmit={async e => {e.preventDefault(); const r = await call('address', {address: address.trim()}); shut(); buzz('good'); show(r); toast('Saved')}}>
   <label className="grid gap-2 text-[13.5px] text-muted-foreground"><span className="px-1">Address on your network</span><Field value={address} onChange={setAddress} label="Address" inputMode="decimal" /></label>
   {address.trim() !== about.address && <Big type="submit" disabled={!address.trim()}>Save</Big>}</form>
  <HoldActionButton id="forget" type="horizontal" holdDuration={1100} holdingLabel="Keep holding" completeLabel="Unpaired" className="mt-6 h-12 w-full rounded-[14px] border-0 bg-card" fillClassName="bg-white" labelClassName="text-[16px] font-semibold text-white mix-blend-difference" onHoldComplete={() => unpair(about.name)}>Hold to unpair</HoldActionButton></>
}
const Removed = () => {const {about} = useApp('about'); return <>
 <p className="px-1 pb-5 text-[15px] leading-[21px] text-muted-foreground">{about.computer || 'Your computer'} no longer lets this phone in. Pair it again to go on.</p>
 <Big onClick={() => unpair(about.name)}>Pair again</Big></>}

const KINDS: Record<string, {title: (x: Any) => string, Body: (x: Any) => ReactNode}> = {
 agent: {title: () => '', Body: Agent}, pick: {title: x => x.title, Body: Choose}, new: {title: () => 'New', Body: New}, say: {title: x => x.title, Body: Say}, 'task+': {title: () => 'New task', Body: NewTask}, whom: {title: () => 'Who', Body: ForWhom}, task: {title: () => '', Body: Task},
 chart: {title: () => 'Graph', Body: Chart}, who: {title: () => 'Whose', Body: Who}, limit: {title: x => `Limit for ${x.id}`, Body: Limit}, setting: {title: () => '', Body: Setting}, computer: {title: () => 'Computer', Body: Computer}, removed: {title: () => 'Not paired any more', Body: Removed}
}
export function Sheets() {
 const {sheets, views} = useApp('sheets', 'views'), kept = useRef<Any>(null), before = useRef(0), deep = sheets.length
 // It keeps showing what it had while it slides away.
 if (deep) kept.current = {x: sheets.at(-1), deep, more: deep >= before.current}
 before.current = deep
 const {x, more, deep: level} = kept.current ?? {}, kind = x && KINDS[x.kind], title = !x ? '' : x.kind === 'setting' ? views.Settings?.settings.find((o: Any) => o.key === x.id)?.name : kind.title(x)
 return <BottomSheet open={!!deep} onOpenChange={o => {if (!o) shut()}} snapPoints={['auto']} label={title || x?.id || 'Details'}
  header={(title || level > 1) && <div className="relative flex h-11 items-center justify-center px-12"><h2 className="truncate text-[17px] font-semibold">{title}</h2>{level > 1 && <button type="button" aria-label="Back" onPointerDown={e => e.stopPropagation()} onClick={shallower} className="absolute left-0 grid size-11 place-items-center transition-transform active:scale-90"><ChevronLeft className="size-6" /></button>}</div>}>
  {kind && <Grow><AnimatePresence mode="popLayout" initial={false}><motion.div key={`${level}${x.kind}${x.id ?? x.cmd ?? ''}`} initial={{opacity: 0, x: more ? 32 : -32}} animate={{opacity: 1, x: 0}} exit={{opacity: 0}} transition={{duration: .26, ease: EASE}} className="w-full"><kind.Body {...x} /></motion.div></AnimatePresence></Grow>}
 </BottomSheet>
}
