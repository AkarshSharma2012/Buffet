// Everything that slides up from the bottom: details, choices and small forms.
import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react'
import {AnimatePresence, motion} from 'motion/react'
import {AtSign, ChevronLeft, FolderOpen, GitMerge, Layers, ListPlus, MessagesSquare, Minus, Plus, Swords, Terminal, UserPlus} from 'lucide-react'
import {BottomSheet} from '@/components/motion/bottom-sheet'
import {Switch} from '@/components/motion/switch'
import {cn} from '@/lib/utils'
import {Act, Big, EASE, Face, Field, Group, Grow, Mark, Row, Segments, cap, doing, nice, orb} from './parts'
import {Prose} from './prose'
import {BLOCKED} from './settings'
import {about as status} from './tasks'
import {alerts, allow, asked, buzz, call, change, deeper, offer, openChat, poll, run, s, say, set, shallower, sheet, show, shut, stop, toast, useApp, write, type Any} from './store'

const icon = (Icon: Any) => <Icon className="size-[22px] shrink-0" strokeWidth={1.75} />
const plain = (text: string) => text.replace(/\s+/g, ' ').trim()

/* An agent */
function Agent({id, fresh}: Any) {
 const {base, views} = useApp('base', 'views'), a = base?.agents.find((x: Any) => x.id === id), i = views.Map?.agents.find((x: Any) => x.id === id) ?? {}, seen = useRef(false)
 // Closing it closes this too. One that was just added comes with the next answer.
 useEffect(() => {if (a) {seen.current = true; const x = s.sheets.find(x => x.kind === 'agent' && x.id === id); if (x) x.fresh = false} else if ((seen.current || !fresh) && s.sheets.at(-1)?.id === id) shut()}, [!a])
 if (!a) return <div className="grid h-60 place-items-center">{orb('connecting', 32)}</div>
 const pick = (title: string, word: string, now: string, more?: Any) => () => deeper({kind: 'pick', title, cmd: `/${word} ${id} `, now, agent: id, ...more}), waiting = /to bring over$/.test(i.text ?? '')
 // Its chat goes with it. An older Buffet does not say that it refused, only why.
 const gone = async (command: string) => {const still = asked(), r = await say(command), ok = r.ok && !/ has work that is not |^Could not /.test(r.hint); toast(r.hint, !ok); if (ok && !/^Removing /.test(r.hint)) set({pages: s.pages.at(-1)?.id === id ? [] : s.pages, sheets: still() ? [] : s.sheets})}
 return <>
  <div className="flex items-center gap-3.5 px-1 pb-1"><Face a={a} busy={a.busy} state={doing(i.text).orb} size={52} /><div className="min-w-0"><h2 className="truncate text-[20px] leading-6 font-semibold tracking-tight">{[id, a.job].filter(Boolean).join(' ')}</h2>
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
   <Act title="New conversation" sure="Start with an empty chat?" run={async () => {const still = asked(); if (await run('/new', id) && still()) shut()}} />
   <Row title="Older conversations" go onClick={() => deeper({kind: 'pick', title: 'Older conversations', cmd: '/resume ', agent: id, none: 'There are none yet'})} />
   {!a.chief && !a.parent && <Row title="Add a sub agent" go onClick={() => deeper({kind: 'pick', title: 'Model', cmd: '/add ', end: ` ${id}`, search: true, then: 'agent'})} />}
  </Group>
  {!a.chief && <Group>
   <Act title="Close agent" sure={a.busy ? `Stop and close ${id}?` : `Close ${id}?`} run={() => gone(`/close ${id} now`)} />
   {a.parent && <Act title="Delete agent" sure={waiting ? `Delete ${id} and its work?` : `Delete ${id}?`} run={() => gone(`/remove ${id}${waiting ? ' now' : ''}`)} />}
  </Group>}</>
}

/* A list to choose from: the same choices as Buffet's own prompt line */
function Choose({cmd, end = '', now = '', agent, search, none, then}: Any) {
 const {offline} = useApp('offline'), [list, setList] = useState<Any[] | null>(null), [find, setFind] = useState(''), [wait, setWait] = useState(''), last = useRef(0)
 useEffect(() => {
  const mine = ++last.current; let timer: Any
  const ask = () => {offer(cmd + find, agent).then(l => {if (mine !== last.current) return; if (l) setList(l); else timer = setTimeout(ask, 2000)})}
  ask()
  return () => {last.current++; clearTimeout(timer)}
 }, [cmd, find, agent, offline])
 const choose = async (c: Any) => {
  setWait(c.name)
  const still = asked(), r = await say(c.name + end, agent)
  setWait('')
  toast(r.hint, !r.ok)
  if (!r.ok || !still()) return
  const added = then === 'agent' && /^Added (\S+)/.exec(r.hint)?.[1]
  if (added) sheet({kind: 'agent', id: added, fresh: true}); else if (/^\/(resume|open) $/.test(cmd)) shut(); else shallower()
 }
 return <>
  {search && <Field value={find} onChange={setFind} label="Search" placeholder="Search" />}
  {!list ? <div className="grid h-40 place-items-center">{orb('searching', 32)}</div> : !list.length ? <p className="px-4 py-8 text-center text-[15px] text-muted-foreground">{none ?? 'Nothing found'}</p>
   : <Group>{list.map(c => {
    // An older conversation is known by how it began, not by its name.
    const name = c.name.slice(cmd.length), what = c.desc.replace(/^Add on /, '').replace(/, in use$/, '').replace(/ usage,/, ','), [when, began] = cmd === '/resume ' ? what.split(/ {2,}/) : []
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
  const still = asked()
  // These read one line only.
  const ok = await run((cmd + (line || /^\/(build|post)/.test(cmd) ? plain(value) : value.trim())).trim(), agent === 'Chat' ? undefined : agent)
  setWait(false)
  if (!ok || !still()) return
  if (cmd === '/discuss ' && s.base?.room !== undefined) openChat('Chat'); else if (/^\/(merge|race) /.test(cmd)) openChat('Chief'); else if (cmd.startsWith('/job')) shallower(); else shut()
 }}>
  <Field area={!line} value={value} onChange={(v: string) => {setValue(v); const top = s.sheets.at(-1); if (top?.kind === 'say') top.text = v}} label={label} placeholder={label} autoFocus autoCapitalize={line ? 'none' : undefined} />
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
 return <form className="grid grid-cols-1 gap-3" onSubmit={async e => {
  e.preventDefault(); setWait(true)
  const still = asked(), ok = await run(split === 'many' ? `/swarm ${text.trim()}` : ['/task', first && 'p1', who && `@${who}`, text.trim()].filter(Boolean).join(' '))
  setWait(false); if (ok && still()) shut()
 }}>
  <Field area value={text} onChange={(text: string) => fill({text})} label="What needs doing?" placeholder="What needs doing?" autoFocus={!text} className="[@media(max-height:520px)]:h-[68px]" />
  {/* On the smallest phones the keyboard leaves room for the field and the button only. */}
  <div className="grid grid-cols-1 gap-3 [@media(max-height:400px)]:hidden"><Segments label="How" options={[{id: 'one', name: 'One task'}, {id: 'many', name: 'Split it up'}]} value={split} onChange={(split: string) => fill({split})} />
  {split === 'one' ? <Group className="mt-0!"><Row title="Who" side={who || 'Whoever is free'} disabled={wait} go onClick={() => deeper({kind: 'whom'})} /><Row title="Do it first" toggle><Switch checked={first} ariaLabel="Do it first" onCheckedChange={(first: boolean) => fill({first})} /></Row></Group>
   : <p className="px-1 text-[14px] leading-5 text-muted-foreground">The Chief splits the goal, and extra agents work on the parts at the same time.</p>}</div>
  <Big type="submit" disabled={wait || !text.trim()}>{wait ? orb('working') : split === 'one' ? 'Add task' : 'Start'}</Big></form>
}

/* A task */
// Long texts start short, so what can be done stays in reach.
function More({children}: {children: ReactNode}) {
 const inner = useRef<HTMLDivElement>(null), [open, setOpen] = useState(false), [long, setLong] = useState(false)
 useLayoutEffect(() => setLong(inner.current.offsetHeight > 250), [children])
 return <div className="relative mb-3 overflow-hidden rounded-2xl bg-card" style={long && !open ? {maxHeight: 216} : undefined}><div className={cn(long && !open && '[mask-image:linear-gradient(#000_110px,#0000_172px)]')}><div ref={inner}>{children}</div></div>
  {long && !open && <button type="button" onClick={() => setOpen(true)} className="absolute inset-x-0 bottom-0 flex h-20 items-end justify-center pb-2.5 text-[14.5px] font-semibold">Show all</button>}</div>
}
function Task({id}: Any) {
 const {base, views} = useApp('base', 'views'), t = base?.tasks.find((x: Any) => x.id === id), more = views.Tasks?.task?.id === id ? views.Tasks.task : null
 useEffect(() => {if (base && !t && s.sheets.at(-1)?.id === id) shut()}, [!t])
 // Its rows move when its state changes. The second tap of a quick double one was meant for what stood there before.
 const was = useRef(t?.status), moved = useRef(0)
 useLayoutEffect(() => {if (was.current !== t?.status) {was.current = t?.status; moved.current = performance.now()}})
 if (!t) return null
 const is = (...list: string[]) => list.includes(t.status), full = plain(more?.text ?? ''), short = full.length < 220 && full.startsWith(t.title.replace(/…$/, '')), text = short ? '' : more?.text ?? ''
 return <>
  <div className="flex gap-3 px-1 pb-4"><span className="pt-0.5"><Mark t={t} /></span><div className="min-w-0"><h2 dir="auto" className="text-left text-[18px] leading-6 font-semibold">{short ? full : t.title}</h2><p className="pt-1 text-[14.5px] text-muted-foreground">{[id, is('failed') ? t.agent : status(t, views.Tasks?.waits), more?.took && `took ${more.took}`].filter(Boolean).join(', ')}</p></div></div>
  {is('failed') && t.note && <p className="mb-3 flex gap-2.5 rounded-2xl bg-card px-4 py-3 text-[14.5px] leading-5"><span className="min-w-0">{t.note.replace(/^bash /, '')}</span></p>}
  {(text || more?.result) && <More><div className="grid grid-cols-1 gap-4 px-4 py-3.5">{text && <Prose text={text} />}{more.result && <div>{text && <p className="pb-1.5 text-[13px] text-faint">Result</p>}<Prose text={more.result} /></div>}</div></More>}
  <div onClickCapture={e => {if (performance.now() - moved.current < 500) e.stopPropagation()}}><Group>
   <Act title={is('paused') ? 'Continue' : is('failed', 'done') ? 'Run again' : 'Hold'} run={() => run(`${is('paused') ? '/go' : is('failed', 'done') ? '/retry' : '/pause'} ${id}`)} />
   {is('waiting', 'paused') && t.priority !== 1 && <Act title="Do it first" run={() => run(`/priority ${id} 1`)} />}
   {!is('done') && <Row title="Assigned to" side={t.agent || 'Nobody yet'} go onClick={() => deeper({kind: 'pick', title: 'Assign to', cmd: `/move ${id} `, now: t.agent})} />}
   {base.agents.some((a: Any) => a.id === t.agent) && <Row title={`Open ${t.agent}`} go onClick={() => openChat(t.agent)} />}
   {!is('running') && <Act title="Delete task" sure={`Delete ${id}?`} run={() => run(`/drop ${id}`)} />}
  </Group></div></>
}

/* Usage */
const Chart = ({charts, now}: Any) => <Group>{charts.map((c: string) => <Row key={c} title={c} checked={c === now} onClick={() => {set({chart: c}); shut()}} />)}</Group>
function Who() {
 const {base, only} = useApp('base', 'only'), go = (id: string) => {set({only: id}); shut(); poll()}
 return <Group><Row title="Everyone" checked={!only} onClick={() => go('')} />{base.agents.map((a: Any) => <Row key={a.id} title={a.id} sub={a.job} checked={only === a.id} onClick={() => go(a.id)} />)}</Group>
}
function Limit({id, now, used}: Any) {
 const choose = async (to: string) => {const still = asked(); if (await run(`/limit ${id} ${to}`) && still()) shut()}
 return <><p className="px-1 pb-4 text-[15px] leading-[21px] text-muted-foreground">The most tokens {id} may use in a day. Today it used {used}.</p>
 <Group>{['100k', '200k', '500k', '1m', '5m'].map(n => <Row key={n} title={n.replace('k', ',000').replace('m', ',000,000')} checked={now?.toLowerCase() === n} onClick={() => choose(n)} />)}<Row title="No limit" checked={!now} onClick={() => choose('off')} /></Group></>
}

/* Settings */
function Setting({id}: Any) {
 const {views} = useApp('views'), o = views.Settings?.settings.find((x: Any) => x.key === id), [wait, setWait] = useState(false)
 if (!o) return null
 const send = async (value: Any) => {setWait(true); await change(o.key, value); setWait(false)}
 const normal = <button type="button" disabled={wait} onClick={() => send({value: 'reset'})} className="min-h-11 px-3 text-[14.5px] text-muted-foreground underline underline-offset-4">Back to normal</button>
 const Step = ({by, label, children}: Any) => <button type="button" aria-label={label} disabled={wait} onClick={() => send({by})} className="grid size-14 place-items-center rounded-full bg-card transition-transform active:scale-90">{children}</button>
 return <>
  {o.desc && <p className="px-1 pb-5 text-[15px] leading-[21px] text-muted-foreground">{o.desc}</p>}
  {o.type === 'choice' ? <Group>{o.options.map((c: string) => <Row key={c} title={nice(c)} checked={o.value === c} onClick={async () => {const still = asked(); await send({value: c}); if (still()) shut()}} />)}</Group>
   // Everything keeps its height, so the buttons do not move away while someone taps them.
   : <div className="flex h-20 items-center justify-between gap-3 px-2"><Step by={-1} label="Less"><Minus className="size-6" /></Step>
     <div className="grid min-w-0 justify-items-center"><b aria-live="polite" className="max-w-full truncate text-[28px] leading-9 font-semibold tracking-tight tabular-nums">{nice(o.value)}</b>{o.changed && normal}</div><Step by={1} label="More"><Plus className="size-6" /></Step></div>}
  {o.type === 'choice' && o.changed && <div className="grid pt-2">{normal}</div>}</>
}
const unpair = async (name: string, gone?: boolean) => {const r = await call('forget'); shut(); show(r); if (r.told === false && !gone) toast(`On the computer, remove ${name || 'this phone'} too: /phone remove ${name || 'NAME'}`, true)}
function Computer() {
 const {about} = useApp('about'), [address, setAddress] = useState(about.address)
 return <>
  <form className="grid gap-3" onSubmit={async e => {e.preventDefault(); const r = await call('address', {address: address.trim()}); shut(); buzz('good'); show(r); toast('Saved')}}>
   <div className="grid gap-2 text-[13.5px] text-muted-foreground"><span className="px-1">Address on your network</span><Field value={address} onChange={setAddress} label="Address" inputMode="decimal" /></div>
   {address.trim() !== about.address && <Big type="submit" disabled={!address.trim()}>Save</Big>}</form>
  <Group className="mt-6!"><Act title="Unpair" sure="Unpair this phone?" run={() => unpair(about.name)} /></Group></>
}
const Removed = () => {const {about} = useApp('about'); return <>
 <p className="px-1 pb-5 text-[15px] leading-[21px] text-muted-foreground">This phone was removed on {about.computer || 'your computer'}. Pair it again to continue.</p>
 <Big onClick={() => unpair(about.name, true)}>Pair again</Big></>}

// First whether to ring at all, then each thing Android wants to be asked for. It closes itself when nothing is left.
function Alerts() {
 const {base, about} = useApp('base', 'about'), [wait, setWait] = useState(false), on = base?.alerts?.calls || base?.alerts?.updates, left = BLOCKED[about.blocked], was = useRef(!!on)
 useEffect(() => {if (on && !left && s.sheets.at(-1)?.kind === 'alerts') {shut(); if (!was.current) toast('Buffet can call you now')}}, [on, !left])
 const choose = async (yes: boolean) => {setWait(true); const ok = await alerts(yes, yes); setWait(false); if (ok && !yes) shut()}
 return <><p className="px-1 pb-5 text-[15px] leading-[21px] text-muted-foreground">{on ? left?.[1] : 'It rings when an agent asks you something, fails or is stuck, and sends a notification when work is done. Also while the app is closed. The alerts go through ntfy.sh, encrypted for this phone.'}</p>
  {on ? <Big onClick={allow}>{left?.[0] ?? orb('working')}</Big> : <div className="grid gap-2"><Big disabled={wait} onClick={() => choose(true)}>{wait ? orb('working') : 'Turn on'}</Big><button type="button" disabled={wait} onClick={() => choose(false)} className="min-h-11 text-[15px] text-muted-foreground">Not now</button></div>}</>
}
const KINDS: Record<string, {title: (x: Any) => string, Body: (x: Any) => ReactNode}> = {
 agent: {title: () => '', Body: Agent}, pick: {title: x => x.title, Body: Choose}, new: {title: () => 'New', Body: New}, say: {title: x => x.title, Body: Say}, 'task+': {title: () => 'New task', Body: NewTask}, whom: {title: () => 'Who', Body: ForWhom}, task: {title: () => '', Body: Task},
 chart: {title: () => 'Graph', Body: Chart}, who: {title: () => 'Whose', Body: Who}, limit: {title: x => `Limit for ${x.id}`, Body: Limit}, setting: {title: () => '', Body: Setting}, computer: {title: () => 'Computer', Body: Computer}, removed: {title: () => 'Not paired', Body: Removed}, alerts: {title: () => s.base?.alerts?.calls || s.base?.alerts?.updates ? 'One more thing' : 'Let Buffet call you?', Body: Alerts}
}
// The focus goes along to the next step of a sheet, unless a field in it already took it.
function Inside({more, children, ref}: {more: boolean, children: ReactNode, ref?: Any}) {
 const box = useRef<HTMLDivElement>(null)
 useEffect(() => {if (!box.current.contains(document.activeElement)) box.current.focus({preventScroll: true})}, [])
 return <motion.div ref={e => {box.current = e; if (typeof ref === 'function') ref(e); else if (ref) ref.current = e}} tabIndex={-1} initial={{opacity: 0, x: more ? 32 : -32}} animate={{opacity: 1, x: 0}} exit={{opacity: 0}} transition={{duration: .26, ease: EASE}} className="w-full outline-none">{children}</motion.div>
}
export function Sheets() {
 const {sheets, views} = useApp('sheets', 'views'), kept = useRef<Any>(null), before = useRef(0), from = useRef<HTMLElement>(null), deep = sheets.length
 // What opened the first one gets the focus back in the end, but not a field, which would bring the keyboard.
 if (deep && !before.current) from.current = document.activeElement as HTMLElement
 useEffect(() => {const at = document.activeElement; if (!deep && from.current?.matches('button') && (at === document.body || at.closest('.sheet'))) from.current.focus({preventScroll: true})}, [!deep])
 // It keeps showing what it had while it slides away.
 if (deep) kept.current = {x: sheets.at(-1), deep, more: deep >= before.current}
 before.current = deep
 const {x, more, deep: level} = kept.current ?? {}, kind = x && KINDS[x.kind], title = !x ? '' : x.kind === 'setting' ? views.Settings?.settings.find((o: Any) => o.key === x.id)?.name : kind.title(x)
 return <BottomSheet open={!!deep} onOpenChange={o => {if (!o) shut()}} snapPoints={['auto']} label={title || x?.id || 'Details'}
  header={(title || level > 1) && <div className={cn('relative flex h-11 items-center justify-center', level > 1 && 'px-12')}><h2 className="truncate text-[17px] font-semibold">{title}</h2>{level > 1 && <button type="button" aria-label="Back" onPointerDown={e => e.stopPropagation()} onClick={shallower} className="absolute -left-3 grid size-11 place-items-center transition-transform active:scale-90"><ChevronLeft className="size-6" /></button>}</div>}>
  {kind && <Grow><AnimatePresence mode="popLayout" initial={false}><Inside key={`${level}${x.kind}${x.id ?? x.cmd ?? ''}`} more={more}><kind.Body {...x} /></Inside></AnimatePresence></Grow>}
 </BottomSheet>
}
