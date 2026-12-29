// The connected part of Buffet Remote: Buffet's own tabs, on a phone. Pairing is in ../../assets/app.js.
import {Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {flushSync} from 'react-dom'
import {AnimatePresence, motion, MotionConfig} from 'motion/react'
import {ArrowUp, Check, ChevronDown, Pause, SlidersHorizontal, Square, X} from 'lucide-react'
import {ThinkingOrb} from 'thinking-orbs'
import {BorderBeam} from 'border-beam'
import {Tabs, TabsList, TabsTrigger} from '@/components/motion/tabs'
import {Button} from '@/components/motion/button/base'
import {Switch} from '@/components/motion/switch'
import {AdaptiveStepper, AdaptiveStepperDecrement, AdaptiveStepperIncrement, AdaptiveStepperValue} from '@/components/motion/adaptive-stepper'
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/motion/select'
import {Collapsible, CollapsibleContent, CollapsibleTrigger} from '@/components/motion/collapsible'
import {AnimatedNumber} from '@/components/motion/animated-number'
import {TextShimmer} from '@/components/motion/text-shimmer'
import {BottomSheet} from '@/components/motion/bottom-sheet'
import {HoldActionButton} from '@/components/motion/hold-action-button'
import {CopyButton} from '@/components/motion/copy-button'
import {Toaster, toast as stack} from '@/components/motion/animated-toast-stack'
import {LogRow, useLogMotion} from '@/components/application/agent-log/agent-log'
import {EvilBarChart} from '@/registry/charts/recharts-bar-chart'
import {cn} from '@/lib/utils'
import {sky} from './sky'

type Any = any
const VIEWS = ['Chat', 'Tasks', 'Map', 'Usage', 'Graphs', 'Log', 'PRs', 'Settings']
const LOCAL: Record<string, string> = {'/tasks': 'Tasks', '/map': 'Map', '/usage': 'Usage', '/graphs': 'Graphs', '/log': 'Log', '/prs': 'PRs', '/set': 'Settings', '/settings': 'Settings'}

/* What the app knows, outside React, because the phone's buttons and timers change it too. */
const fresh = () => ({agent: 'Chief', view: 'Chat', range: undefined as string, only: '', seen: null as Any, offline: '', pending: null as Any, text: '', ideas: [] as Any[], sending: false, link: false, about: {} as Any})
let s = fresh(), version = 0, on = false, polling = false, timer: Any, told: Any = null, said: Any = null, asking = 0, bridge: Any
const heard = new Set<() => void>()
const set = (more: Partial<typeof s>) => {Object.assign(s, more); version++; heard.forEach(f => f())}
const useApp = () => {useSyncExternalStore(f => {heard.add(f); return () => heard.delete(f)}, () => version); return s}
const call = (op: string, value?: Any) => bridge.call(op, value), buzz = (kind: string) => bridge.buzz(kind)
const lines = (chat: Any) => chat.lines.filter((l: string) => l.trim())
const busyNow = () => !!s.seen?.agents.find((a: Any) => a.id === s.agent)?.busy

function toast(text: string, bad?: boolean) {
 if (!text) return
 stack.dismiss()
 ;(bad ? stack.error : stack)(text, {classNames: {surface: 'rounded-md border-white bg-white text-black', title: 'text-[12px] text-black [&_.truncate]:whitespace-normal', iconWrap: 'text-black'}, duration: Math.min(7000, 2200 + text.length * 45)})
}
// Asks again two seconds after each answer, and only while the app is on screen.
async function poll() {
 clearTimeout(timer)
 if (polling || !on || document.hidden) return
 polling = true
 const {agent, view, seen} = s
 const r = await call('state', {agent, view: view === 'Chat' ? undefined : view, range: s.range, only: s.only, have: seen?.chat?.id === agent ? seen.mark : null})
 polling = false
 if (!on) return
 if (r.error) lost(r.error)
 else {
  if (s.offline) {set({offline: ''}); toast('Connected'); buzz('good')}
  if (!r.same) got(r, agent)
 }
 timer = setTimeout(poll, r.error ? 3000 : agent === s.agent && view === s.view ? 2000 : 0)
}
function got(r: Any, asked: string) {
 const more: Any = {seen: r}
 if (asked === s.agent && r.chat) {
  more.agent = r.chat.id
  if (s.pending && (lines(r.chat).length > s.pending.count || r.chat.next.length)) more.pending = null
 }
 // Only news from Buffet itself, not what was there before or the answer already shown here.
 if (told !== null && r.hint && r.hint !== told && r.hint !== said) toast(r.hint)
 told = r.hint
 set(more)
}
function lost(kind: string) {if (!s.offline) buzz('bad'); set({offline: kind})}
async function say(text: string) {
 const r = await call('say', {agent: s.agent, text})
 if (r.error) {lost(r.error); toast('May not have been sent. Check first', true); return false}
 buzz(r.failed ? 'bad' : 'good'); said = r.hint
 if (r.failed || text.startsWith('/')) toast(r.hint, r.failed)
 poll()
 return !r.failed
}
async function submit(text = s.text) {
 text = text.trim()
 if (s.sending) return
 if (!text) {if (busyNow()) {set({sending: true}); await say('/stop'); set({sending: false})} return}
 const local = LOCAL[text.toLowerCase()]
 if (local) {type(''); go(local); return}
 const chat = !text.startsWith('/')
 type(''); set({sending: true})
 if (chat) {go('Chat'); if (s.seen?.chat?.id === s.agent) set({pending: {text, count: lines(s.seen.chat).length}})}
 const ok = await say(text)
 set({sending: false})
 if (!ok) {set({pending: null}); if (!s.text) type(text)}
}
// What Buffet's own prompt would offer for this text.
async function type(text: string, focus?: boolean) {
 set({text})
 const mine = ++asking
 if (focus) {const t = document.getElementById('text') as HTMLTextAreaElement; flushSync(() => {}); t.focus(); requestAnimationFrame(() => t.setSelectionRange(text.length, text.length))}
 if (!text.startsWith('/') || !s.seen?.views) {if (s.ideas.length) set({ideas: []}); return}
 const r = await call('suggest', {agent: s.agent, text})
 if (mine === asking) set({ideas: r.list || []})
}
const write = (text: string) => type(text, true)
function go(view: string) {if (view !== s.view) {set({view}); poll()}}
function talkTo(agent: string) {go('Chat'); if (agent !== s.agent) {set({agent, pending: null}); poll()}}

/* Small pieces */
const orb = (state: Any, size: 20 | 64 = 20) => <ThinkingOrb state={state} size={size} theme="dark" />
function Tap({children, run, on: lit, className, ...more}: Any) {
 const [wait, setWait] = useState(false), here = useRef(true)
 useEffect(() => {here.current = true; return () => {here.current = false}}, [])
 return <Button size="sm" variant={lit ? 'primary' : 'outline'} ripple aria-pressed={lit} disabled={wait} {...more}
  className={cn('h-8 shrink-0 rounded-md px-2.5 text-[11.5px] font-semibold', className)}
  onClick={async () => {const r = run(); if (r?.then) {setWait(true); await r; if (here.current) setWait(false)}}}>{children}</Button>
}
const Cmd = ({text, children, ...more}: Any) => <Tap run={() => text.endsWith(' ') || text === '/' ? write(text) : say(text)} {...more}>{children}</Tap>
const Row = ({children, className}: Any) => <div className={cn('flex gap-1 overflow-x-auto', className)}>{children}</div>
const Panel = ({name, side, children, className}: Any) => <section className={cn('panel relative mt-4 rounded-lg border border-[#b8b8b8] bg-black/90 px-2.5 pt-3.5 pb-2.5', className)}>
 <h2 className="absolute inset-x-2 -top-[9px] flex justify-between gap-2 leading-[18px]"><b className="truncate bg-black px-1.5 font-bold">{name}</b>{!!side && <span className="shrink-0 bg-black px-1.5 text-[11px] text-muted-foreground">{side}</span>}</h2>
 {children}</section>
const Meter = ({pct, className}: Any) => <div role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className={cn('bars my-1 h-2 overflow-hidden', className)}><motion.div className="bars-on h-full" initial={{width: 0}} animate={{width: `${Math.max(0, Math.min(100, pct))}%`}} transition={{duration: .8, ease: [.16, 1, .3, 1]}} /></div>
const Two = ({a, b}: Any) => <div className="flex justify-between gap-3"><span className="min-w-0 truncate">{a}</span><span className="shrink-0 text-muted-foreground">{b}</span></div>
const Pct = ({n}: {n: number}) => <AnimatedNumber value={n} duration={.8} startOnView={false} format={v => `${Math.round(v)}%`} />
const None = ({children}: Any) => <p className="py-8 text-center text-muted-foreground">{children}</p>

/* Chat. Text only, never HTML: agents write this. */
const inline = (text: string) => text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/).map((p, k) => /^`.+`$/.test(p) ? <code key={k} className="font-bold">{p.slice(1, -1)}</code> : /^\*\*.+\*\*$/.test(p) ? <strong key={k}>{p.slice(2, -2)}</strong> : p)
const Prose = ({text}: {text: string}) => <div>{text.split(/```[^\n`]*\n?/).map((p, k) => k % 2
 ? <div key={k} className="relative my-1.5 rounded-md border border-border"><pre className="overflow-x-auto px-2.5 py-2 pr-10 text-[11.5px]">{p.replace(/\n$/, '')}</pre><CopyButton value={p.replace(/\n$/, '')} className="absolute top-0.5 right-0.5 size-7 min-h-0 rounded-md border-0 p-0 [&_svg]:size-3.5" /></div>
 : p.trim() && <Fragment key={k}>{inline(p.replace(/^\n+|\n+$/g, '').replace(/^#{1,4} (.+)$/gm, '**$1**'))}</Fragment>)}</div>
const You = ({text, dim}: {text: string, dim?: boolean}) => <div className={cn('you rounded-[4px] bg-white px-2 py-0.5 font-medium text-black', dim && 'opacity-55')}><b>› </b>{text}</div>
function Line({text}: {text: string}) {
 const kind = text[0], rest = text.slice(1).trim()
 return kind === '❯' ? <You text={rest} /> : kind === '✗' || kind === '■' ? <div className="border-l-[3px] border-white pl-2 font-bold">{rest}</div>
  : kind === '→' || kind === '←' ? <div className="text-muted-foreground">{text}</div> : <Prose text={text} />
}
// Commands an agent ran hang off one line, as steps of the same piece of work.
function Steps({list}: {list: string[]}) {
 const reduce = useLogMotion()
 return <ul className="text-[11px] text-muted-foreground">{list.map((t, k) => <LogRow key={k} first={!k} last={k === list.length - 1} reduce={reduce}><div className="truncate py-1 leading-5">{t.slice(1).trim()}</div></LogRow>)}</ul>
}
function Chat() {
 const {seen, agent, pending} = useApp(), box = useRef<HTMLElement>(null), stick = useRef(true), a = seen?.agents.find((a: Any) => a.id === agent), chat = seen?.chat?.id === agent ? seen.chat : null
 // Lines get their number from the end of what fell off the top, so old ones keep their place.
 const rows = useMemo(() => {
  const out: Any[] = []
  for (const l of chat ? lines(chat) : []) {const last = out.at(-1); if (l[0] === '⚙') {if (last?.steps) last.steps.push(l); else out.push({steps: [l]})} else out.push({text: l})}
  const count = new Map<string, number>()
  return out.map(r => {const name = r.steps ? r.steps[0] : r.text.slice(0, 24), n = count.get(name) || 0; count.set(name, n + 1); return {...r, key: `${agent}${name}${n}`}})
 }, [chat, agent])
 useLayoutEffect(() => {stick.current = true}, [agent, pending])
 useLayoutEffect(() => {const c = box.current; if (c && stick.current) c.scrollTop = c.scrollHeight})
 useEffect(() => {const f = () => {const c = box.current; if (c && stick.current) c.scrollTop = c.scrollHeight}, o = new ResizeObserver(f); o.observe(box.current); o.observe(box.current.firstElementChild); return () => o.disconnect()}, [])
 return <div className="flex min-h-0 flex-1 flex-col px-2">
  <div id="agents" className="pt-2"><Tabs value={agent} onValueChange={talkTo}><TabsList className="gap-1 rounded-none bg-transparent p-0" wrapperClassName="rounded-md">{seen?.agents.map((a: Any) =>
   <TabsTrigger key={a.id} value={a.id} className="h-8 gap-1.5 rounded-md border border-border px-2.5 py-0 text-[11px] font-bold text-white" indicatorClassName="rounded-md!">{a.id}{a.busy && <span className="size-1.5 animate-pulse rounded-full bg-current" />}<span className="font-normal opacity-75">{a.model}</span></TabsTrigger>)}</TabsList></Tabs></div>
  <Panel name={<span id="who">{[agent, a?.job].filter(Boolean).join(' ')}</span>} side={a?.quota != null && <><Pct n={a.quota} /> left</>} className="flex min-h-0 flex-1 flex-col bg-transparent pb-0">
   <div className="-mx-2.5 -mt-3.5 flex items-center gap-1 rounded-t-lg border-b border-border bg-black px-2.5 pt-3.5 pb-2">
    <Cmd id="model" text={`/model ${agent} `} className="min-w-0 shrink px-2">{a?.model || 'Model'}<ChevronDown className="size-3" /></Cmd>
    <Cmd id="effort" text={`/effort ${agent} `} className="px-2">{a?.effort || 'auto'} effort<ChevronDown className="size-3" /></Cmd>
    {a?.quota != null && <Meter pct={a.quota} className="min-w-5 flex-1" />}
   </div>
   <main id="chat" ref={box} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain" onScroll={e => {const c = e.currentTarget; stick.current = c.scrollHeight - c.scrollTop - c.clientHeight < 60}}>
    <div className="flex min-h-full flex-col justify-end gap-2 py-2 break-words whitespace-pre-wrap">
     {!chat ? <div className="m-auto">{orb('breathing', 64)}</div> : <AnimatePresence initial={false} key={agent}>
      {rows.map(r => <motion.div key={r.key} initial={{opacity: 0, y: 8}} animate={{opacity: 1, y: 0}} transition={{duration: .3, ease: [.16, 1, .3, 1]}} className="-mx-1 rounded-[4px] bg-black/80 px-1">{r.steps ? <Steps list={r.steps} /> : <Line text={r.text} />}</motion.div>)}
     </AnimatePresence>}
     {chat?.next.map((m: string, k: number) => <You key={`n${k}`} dim text={m.replace(/^❯\s*/, '')} />)}
     {pending && <You dim text={pending.text} />}
     {chat?.doing && <div className="flex items-center gap-2">{orb(/read|search|look/i.test(chat.doing) ? 'searching' : /writ|answer/i.test(chat.doing) ? 'composing' : 'solving')}<TextShimmer>{chat.doing[0].toUpperCase() + chat.doing.slice(1)}</TextShimmer></div>}
     {chat && !rows.length && !chat.next.length && !pending && !chat.doing && <None>No messages yet</None>}
    </div>
   </main>
  </Panel>
 </div>
}

/* The other views, from what Buffet sends for them */
const Mark = ({status}: {status: string}) => status === 'running' ? orb('working') : <span role="img" aria-label={status} className={cn('grid size-4 place-items-center rounded-[4px] border', status === 'done' ? 'border-white bg-white text-black' : status === 'waiting' ? 'border-border' : 'border-white')}>
 {status === 'done' ? <Check className="size-3" strokeWidth={3.5} /> : status === 'failed' ? <X className="size-3" strokeWidth={3.5} /> : status === 'paused' ? <Pause className="size-2.5" fill="currentColor" /> : null}</span>
function Tasks({v, seen}: Any) {
 const [open, setOpen] = useState(''), order = ['running', 'failed', 'waiting', 'paused', 'done'], p = seen.progress
 const list = [...seen.tasks].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.priority - b.priority), done = list.filter(t => t.status === 'done').length
 return <>
  <Row><Cmd text="/task ">+ Task</Cmd><Cmd text="/swarm ">+ Swarm</Cmd>{!!list.length && <Cmd text={seen.paused ? '/go' : '/pause'}>{seen.paused ? 'Resume all' : 'Pause all'}</Cmd>}{!!done && <Cmd text="/clean">Clear done</Cmd>}</Row>
  <Panel name="Tasks" side={list.length ? `${done} of ${list.length} done${seen.paused ? ', paused' : ''}` : ''}>
   {p?.total ? <Meter pct={p.pct} /> : null}
   {list.map(t => <motion.div layout="position" key={t.id} className="border-t border-border first-of-type:border-0">
    <Collapsible open={open === t.id} onOpenChange={o => setOpen(o ? t.id : '')} className="rounded-none border-0 bg-transparent p-0 shadow-none">
     <CollapsibleTrigger className={cn('flex min-h-10 w-full items-center gap-2 rounded-none border-0 bg-transparent p-0 text-left text-[12px] font-normal', t.status === 'done' && 'text-muted-foreground')}>
      <Mark status={t.status} /><b>{t.id}</b><span className="min-w-0 flex-1 truncate">{t.title}</span>
      <span className="shrink-0 text-[11px] text-muted-foreground">{t.agent} {t.status === 'running' ? <Pct n={t.pct || 0} /> : v.waits?.[t.id] ? `after ${v.waits[t.id].join(', ')}` : t.status === 'waiting' ? `P${t.priority}` : t.status}</span>
     </CollapsibleTrigger>
     {t.status === 'running' && <div className="mb-2 h-[3px] bg-border"><motion.div className="h-full bg-white" animate={{width: `${t.pct || 0}%`}} /></div>}
     <CollapsibleContent contentClassName="p-0 pb-2.5">
      {t.note && <p className="pb-2 text-muted-foreground">{t.note}</p>}
      <Row>
       {['running', 'waiting'].includes(t.status) && <Cmd text={`/pause ${t.id}`}>Pause</Cmd>}
       {t.status === 'paused' && <Cmd text={`/go ${t.id}`}>Continue</Cmd>}
       {['failed', 'done'].includes(t.status) && <Cmd text={`/retry ${t.id}`}>Run again</Cmd>}
       {['waiting', 'paused'].includes(t.status) && <Cmd text={`/priority ${t.id} 1`}>Do first</Cmd>}
       {!['done', 'running'].includes(t.status) && <Cmd text={`/move ${t.id} `}>Move to…</Cmd>}
       {t.status !== 'running' && <Cmd text={`/drop ${t.id}`}>Drop</Cmd>}
       {seen.agents.some((a: Any) => a.id === t.agent) && <Tap run={() => talkTo(t.agent)}>Open {t.agent}</Tap>}
      </Row>
     </CollapsibleContent>
    </Collapsible></motion.div>)}
   {!list.length && <None>No tasks yet</None>}
  </Panel></>
}
function Map_({v, seen}: Any) {
 const reduce = useLogMotion(), all: Any[] = seen.agents, info = new Map<string, Any>(v.agents.map((a: Any) => [a.id, a])), chief = all.find(a => a.chief)
 const Card = ({a}: Any) => {
  const i = info.get(a.id) || {}, face = <Button variant="outline" ripple onClick={() => talkTo(a.id)} className={cn('card block h-auto w-full rounded-md px-2.5 py-1.5 text-left text-[12px] font-normal', i.active && 'border-white')}>
   <span className="flex items-center gap-1.5"><b>{a.id}</b><span className="min-w-0 flex-1 truncate">{a.job}</span>{i.active ? <>{orb('working')}<TextShimmer className="text-[11px]">{`${i.text} ${i.time || ''}`}</TextShimmer></> : <span className={cn('text-[11px]', i.warn ? 'font-bold' : 'text-muted-foreground')}>{i.text}</span>}</span>
   <span className="flex justify-between gap-2 text-[11px] text-muted-foreground"><span className="truncate">{a.model} · {i.effort} effort{i.speed ? ` · ${i.speed}` : ''}</span>{a.quota != null && <Pct n={a.quota} />}</span></Button>
  return i.active ? <BorderBeam size="sm" colorVariant="mono" theme="dark" borderRadius={6} className="w-full">{face}</BorderBeam> : face
 }
 const tree = (kids: Any[]): ReactNode => !!kids.length && <ul className="ml-3">{kids.map((a, k) => <LogRow key={a.id} first={!k} last={k === kids.length - 1} reduce={reduce} className="pt-0"><div className="pt-1.5"><Card a={a} /></div>{tree(all.filter(x => x.parent === a.id))}</LogRow>)}</ul>
 const tops = all.filter(a => !a.chief && !all.some(p => p.id === a.parent))
 return <><Row><Cmd text="/add ">+ Agent</Cmd><Cmd text="/open ">Open closed</Cmd><Cmd text="/discuss ">Team chat topic</Cmd></Row>
  <Panel name="Map" side={`${v.agents.filter((a: Any) => a.active).length} of ${all.length} working`}>{chief && <Card a={chief} />}{tree(tops)}</Panel></>
}
function Usage({v}: Any) {
 const o = v.all
 return <><Row><Cmd text="/update">Refresh</Cmd><Cmd text={`/pool ${v.pool ? 'off' : 'on'}`} on={v.pool}>{v.pool ? 'Pool is on' : 'Pool is off'}</Cmd><Cmd text="/limit ">Limit an agent</Cmd></Row>
  <div className="grid grid-cols-2 gap-x-1.5">{v.plans.map((p: Any) => <Panel key={p.name} name={p.name}>{p.left == null ? <p className="text-muted-foreground">No usage reported</p> : <><p className="text-[22px] leading-7 font-bold"><Pct n={p.left} /></p><Meter pct={p.left} /><p>{p.pace}</p><p className="text-[11px] text-muted-foreground">{p.window}{p.resets ? `, resets in ${p.resets}` : ''}</p></>}</Panel>)}</div>
  <Panel name="Overall" side={o && <><Pct n={o.pct} /> done</>}>{o ? <><Meter pct={o.pct} /><Two a={`${o.done} of ${o.total} tasks`} b={o.left && `~${o.left} left`} />{o.range && <p className="text-muted-foreground">Between {o.range}</p>}{!!o.stuck && <p>{o.stuck} failed, paused or held up</p>}</> : <p className="text-muted-foreground">No tasks yet</p>}<p className="text-[11px] text-muted-foreground">{v.guess}</p></Panel>
  <Panel name="Speed"><Two a="Tokens in" b={`${v.speed.in}/s`} /><Two a="Tokens out" b={`${v.speed.out}/s`} /><p className="text-[11px] text-muted-foreground">{v.speed.limit || 'No speed limit'}</p></Panel>
  <Panel name="Agents today">{v.agents.map((a: Any) => <div key={a.id}><Two a={<><b>{a.id}</b> {a.tasks} task{a.tasks === 1 ? '' : 's'}, {a.time}</>} b={`${a.in} in, ${a.out} out`} />{a.pct != null && <><Meter pct={a.pct} /><p className="text-[11px] text-muted-foreground">{a.pct}% of {a.cap}</p></>}</div>)}{!v.agents.length && <p className="text-muted-foreground">No work yet today</p>}</Panel>
  {!!v.keys.length && <Panel name="API keys">{v.keys.join(', ')}</Panel>}</>
}
const WHITE = {light: ['#fff'], dark: ['#fff']} as Any
function Chart({c, span, range, big, tap}: Any) {
 const step = span / c.values.length, ago = (k: number) => {const m = Math.round((c.values.length - 1 - k) * step / 60000); return m < 1 ? 'now' : m < 60 ? `${m} min ago` : `${Math.round(m / 6) / 10} h ago`}
 const data = useMemo(() => c.values.map((v: number, k: number) => ({when: ago(k), v})), [JSON.stringify(c.values), span]), peak = Math.max(...c.values), empty = !peak && !c.top
 return <Panel name={c.name} side={big && `last ${range}`} className={cn('px-2 pb-1.5', big && 'col-span-2')}>
  <button type="button" onClick={tap} aria-expanded={big} aria-label={`${c.name}, ${big ? 'smaller' : 'larger'}`} className="block w-full text-left text-[10.5px] text-muted-foreground">
   <div className="flex justify-between gap-2"><b className="text-[15px] leading-5 text-white"><AnimatedNumber value={peak} startOnView={false} duration={.8} format={v => `${v >= 1000 ? `${Math.round(v / 100) / 10}k` : Math.round(v * 10) / 10}${c.unit}`} /></b><span className="leading-5">peak</span></div>
   {big ? null : <Bars data={data} name={c.name} top={c.top} className="h-14" />}
   <p className="truncate">{empty ? 'nothing yet' : c.note}</p>{c.limit && <p>{c.limit}</p>}
  </button>
  {big && <Bars data={data} name={c.name} top={c.top} className="h-40" big />}
 </Panel>
}
const Bars = ({data, name, top, className, big}: Any) => <div className={cn('border-b border-[#b8b8b8]', className)}><EvilBarChart key={big ? 'big' : 'small'} data={data} config={{v: {label: name, colors: WHITE}} as Any} xDataKey="when" animationType={big ? 'left-to-right' : 'none'} barRadius={1} barCategoryGap={1} className="aspect-auto h-full w-full" chartProps={{margin: {top: 4, right: 0, bottom: 0, left: 0}}}>
 <EvilBarChart.YAxis hide domain={[0, top || 'auto']} />{big && <EvilBarChart.Tooltip />}<EvilBarChart.Bar dataKey="v" variant={big ? 'gradient' : 'default'} enableHoverHighlight={big} /></EvilBarChart></div>
function Graphs({v, seen}: Any) {
 const [big, setBig] = useState(''), tab = 'h-8 rounded-md border border-border px-2.5 py-0 text-[11.5px] font-semibold text-white'
 return <><Tabs value={v.range} onValueChange={r => {set({range: r}); poll()}}><TabsList className="gap-1 rounded-none bg-transparent p-0">{v.ranges.map((r: string) => <TabsTrigger key={r} value={r} className={tab} indicatorClassName="rounded-md!">{r}</TabsTrigger>)}</TabsList></Tabs>
  <div className="mt-1"><Tabs value={v.only || 'all'} onValueChange={a => {set({only: a === 'all' ? '' : a}); poll()}}><TabsList className="gap-1 rounded-none bg-transparent p-0">{['all', ...seen.agents.map((a: Any) => a.id)].map(a => <TabsTrigger key={a} value={a} className={tab} indicatorClassName="rounded-md!">{a === 'all' ? 'All agents' : a}</TabsTrigger>)}</TabsList></Tabs></div>
  <div className="grid grid-cols-2 gap-x-1.5">{v.charts.map((c: Any) => <Chart key={c.name} c={c} span={v.span} range={v.range} big={big === c.name} tap={() => setBig(big === c.name ? '' : c.name)} />)}</div>
  {!!v.agents.length && <Panel name="Tokens by agent">{v.agents.map((a: Any) => <div key={a.id}><Two a={<b>{a.id}</b>} b={`${a.in} in, ${a.out} out`} /><Meter pct={a.pct} /></div>)}</Panel>}</>
}
const Log = ({v}: Any) => <Panel name="Log" side="newest first"><div className="text-[11px]">{[...v.events].reverse().map((e, k) => <div key={v.events.length - k} className={cn('grid grid-cols-[56px_36px_1fr] gap-1.5 py-0.5', ['fail', 'stop'].includes(e.kind) && 'bg-white font-bold text-black')}><time className="opacity-70">{e.t}</time><b className="truncate">{e.id}</b><span className="break-words">{e.text}</span></div>)}{!v.events.length && <None>Nothing yet</None>}</div></Panel>
const PRs = ({v}: Any) => <><Row><Cmd text="/update">Refresh</Cmd><Cmd text="/repo ">Set repo</Cmd><Cmd text="/build ">Build a goal</Cmd></Row>
 {!v.repos?.length ? <Panel name="Pull requests">{v.repos ? <None>No repo set</None> : <div className="grid place-items-center py-6">{orb('searching', 64)}</div>}</Panel> : v.repos.map((r: Any) => <Panel key={r.repo} name={r.repo}>{r.error && <p className="font-bold">{r.error}</p>}{r.prs.map((p: Any) => <Two key={p.number} a={<><b>#{p.number}</b> {p.title}</>} b={p.text} />)}{!r.error && !r.prs.length && <p className="text-muted-foreground">No open pull requests</p>}</Panel>)}</>
function Setting({o}: Any) {
 // Shows the change at once. The next answer from the computer has the last word.
 const [mine, setMine] = useState<Any>(null)
 useEffect(() => setMine(null), [o.value])
 const send = async (value: Any) => {
  const r = await call('set', {key: o.key, ...value})
  if (r.error) lost(r.error); else if (r.failed) toast(r.hint, true)
  if (r.error || r.failed) setMine(null)
  buzz(r.error || r.failed ? 'bad' : 'good'); poll()
 }
 return <div className="flex min-h-11 items-center gap-2 border-t border-border py-1.5 first-of-type:border-0">
  <div className="min-w-0 flex-1 leading-snug"><span className={cn(o.changed && 'font-bold')}>{o.name}</span>{o.desc && <small className="block text-[10.5px] text-muted-foreground">{o.desc}</small>}</div>
  {o.type === 'switch' ? <Switch checked={mine ?? o.on} ariaLabel={o.name} onCheckedChange={c => {setMine(c); send({value: c ? 'on' : 'off'})}} />
   : o.type === 'choice' ? <Select value={mine ?? o.value} onValueChange={c => {setMine(c); send({value: c})}} className="w-28 shrink-0"><SelectTrigger className="h-8 rounded-md px-2.5 text-[11.5px] font-semibold"><SelectValue /></SelectTrigger><SelectContent>{o.options.map((c: string) => <SelectItem key={c} value={c} className="min-h-9 text-[12px]">{c}</SelectItem>)}</SelectContent></Select>
   : <AdaptiveStepper value={0} min={-1} max={1} aria-label={o.name} onValueChange={by => send({by})} className="shrink-0 [zoom:.62]"><AdaptiveStepperDecrement aria-label={`${o.name}, less`} /><AdaptiveStepperValue className={cn('px-1 font-semibold whitespace-nowrap', o.value.length < 6 ? 'text-[17px]' : o.value.length < 9 ? 'text-[15px]' : 'text-[12px]')} onClick={() => write(`/set ${o.key} `)}>{() => o.value}</AdaptiveStepperValue><AdaptiveStepperIncrement aria-label={`${o.name}, more`} /></AdaptiveStepper>}
 </div>
}
const Settings = ({v}: Any) => <>{[...new Set<string>(v.settings.map((o: Any) => o.group))].map(g => <Panel key={g} name={g}>{v.settings.filter((o: Any) => o.group === g).map((o: Any) => <Setting key={o.key} o={o} />)}</Panel>)}</>
const PAGE: Record<string, (p: Any) => ReactNode> = {Tasks, Map: Map_, Usage, Graphs, Log, PRs, Settings}

function Link() {
 const {link, about} = useApp(), [address, setAddress] = useState('')
 useEffect(() => {if (link) setAddress(about.address)}, [link])
 return <BottomSheet open={link} onOpenChange={o => set({link: o})} snapPoints={['auto']} title={about.computer || 'Connection'} className="rounded-t-xl border-white">
  <form className="grid gap-3 text-[12px]" onSubmit={async e => {e.preventDefault(); const r = await call('address', {address}); set({link: false}); toast('Saved'); buzz('good'); bridge.show(r)}}>
   <label className="grid gap-1 text-[11px] text-muted-foreground">Address<input id="address2" value={address} onChange={e => setAddress(e.target.value)} inputMode="decimal" autoComplete="off" className="h-10 rounded-md border border-border bg-black px-3 text-[13px] text-white outline-none focus:border-white" /></label>
   <Button type="submit" ripple className="h-10 rounded-md text-[12px]">Save</Button>
   <HoldActionButton id="forget" type="horizontal" holdDuration={1100} holdingLabel="Keep holding" completeLabel="Unpaired" className="h-10 w-full rounded-md border border-white bg-black" fillClassName="bg-white" labelClassName="text-[12px] text-white mix-blend-difference" onHoldComplete={async () => {const name = about.name, r = await call('forget'); bridge.show(r); toast(r.told ? 'Unpaired' : `Also type /phone remove ${name || 'NAME'} in Buffet`, !r.told)}}>Hold to unpair</HoldActionButton>
  </form></BottomSheet>
}
const TOOLS = [['+ Task', '/task '], ['+ Agent', '/add '], ['Swarm', '/swarm '], ['Ask all', '/all '], ['Pause', '/pause'], ['Go', '/go'], ['New chat', '/new'], ['Old chats', '/resume '], ['Race', '/race '], ['Merge answers', '/merge '], ['Time left', '/eta'], ['All commands', '/']]
function Prompt() {
 const {text, ideas, sending, agent} = useApp(), busy = busyNow(), stop = !text.trim() && busy, t = useRef<HTMLTextAreaElement>(null)
 useLayoutEffect(() => {const e = t.current; e.style.height = '36px'; e.style.height = `${Math.min(120, e.scrollHeight)}px`}, [text])
 return <footer className="bg-black px-2 pt-1.5 pb-2">
  <AnimatePresence initial={false} mode="popLayout">{ideas.length ? <motion.div key="ideas" id="ideas" initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}} transition={{duration: .2}} className="mb-1.5 max-h-56 overflow-y-auto rounded-lg border border-white bg-black py-1">
   {ideas.map((c: Any) => <button key={c.name} type="button" className="block min-h-9 w-full truncate px-2.5 text-left text-[11.5px] active:bg-white active:text-black"
    // A choice that is complete runs. The others go to the prompt for the rest.
    onClick={() => c.run || !c.args ? submit(c.name) : write(`${c.name} `)}><b>{c.name}</b> <span className="opacity-70">{c.desc}</span></button>)}
  </motion.div> : <motion.div key="tools" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}} transition={{duration: .15}}><Row className="pb-1.5">{TOOLS.map(([name, cmd]) => <Cmd key={name} text={cmd}>{name}</Cmd>)}</Row></motion.div>}</AnimatePresence>
  <BorderBeam size="line" colorVariant="mono" theme="dark" borderRadius={8} active={busy} className="w-full">
   <form className="flex items-end gap-1 rounded-lg border border-[#b8b8b8] p-0.5 focus-within:border-white" onSubmit={e => {e.preventDefault(); submit()}}>
    <b aria-hidden className="self-start pt-2 pl-2.5 leading-[19px]">›</b>
    <textarea id="text" ref={t} rows={1} value={text} onChange={e => type(e.target.value)} placeholder={`Message ${agent}, or /`} aria-label={`Message ${agent}, or type / for commands`} className="min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[13px] leading-[19px] outline-none placeholder:text-muted-foreground" />
    <Button id="ship" type="submit" size="icon" variant={text.trim() || stop ? 'primary' : 'ghost'} disabled={sending} aria-label={stop ? `Stop ${agent}` : 'Send'} data-stop={stop || undefined} className="size-9 shrink-0 rounded-md">
     <AnimatePresence mode="popLayout" initial={false}><motion.span key={sending ? 'w' : stop ? 's' : 'a'} initial={{scale: .4, opacity: 0}} animate={{scale: 1, opacity: 1}} exit={{scale: .4, opacity: 0}} transition={{type: 'spring', stiffness: 500, damping: 28}}>{sending ? orb('composing') : stop ? <Square className="size-3" fill="currentColor" /> : <ArrowUp className="size-4" />}</motion.span></AnimatePresence>
    </Button>
   </form></BorderBeam>
 </footer>
}
function App() {
 const {seen, view, offline} = useApp(), p = seen?.progress, n = seen?.agents.filter((a: Any) => a.busy).length, open = seen?.tasks.filter((t: Any) => t.status !== 'done').length, Page = PAGE[view], data = seen?.view?.name === view ? seen.view : null
 const status = offline ? offline === 'refused' ? 'Phone not allowed' : 'Reconnecting' : !seen ? '' : [n ? `${n} working` : 'idle', p && p.done < p.total && `${p.pct}% done`, seen.paused ? 'paused' : p?.left && `~${p.left} left`].filter(Boolean).join(' · ')
 return <MotionConfig reducedMotion="user"><div className="flex h-full flex-col text-[12px] leading-normal text-white">
  <header className="relative bg-black px-2 pt-1 pb-2">
   <div className="flex h-9 items-center gap-2.5 pl-1.5"><i className="size-2 shrink-0 rotate-45 border-2 border-white" /><strong className="max-w-[45%] shrink-0 truncate">{seen?.project}</strong>
    <span id="status" role="status" className={cn('min-w-0 flex-1 truncate text-[11px] text-muted-foreground', offline && 'animate-pulse font-bold text-white')}>{status}</span>
    <Button id="more" variant="ghost" size="icon" aria-label="Connection" onClick={() => {stack.dismiss(); set({link: true})}} className="size-8 rounded-md"><SlidersHorizontal className="size-4" /></Button></div>
   <div id="views" className="grid gap-1">{[0, 4].map(at => <Tabs key={at} value={view} onValueChange={go}><TabsList aria-label="Views" className="grid w-full grid-cols-4 gap-1 rounded-none bg-transparent p-0">{VIEWS.slice(at, at + 4).map(v => <TabsTrigger key={v} value={v} className="h-8 w-full rounded-md border border-border px-1 py-0 text-[11.5px] font-semibold text-white" indicatorClassName="rounded-md!">{v}{v === 'Tasks' && !!open && <small className="ml-1 text-[10px]">{open}</small>}</TabsTrigger>)}</TabsList></Tabs>)}</div>
   <div className="absolute inset-x-0 bottom-0 h-px bg-border"><motion.div className="-mt-px h-[3px] bg-white" animate={{width: `${p && p.done < p.total ? Math.max(2, p.pct) : 0}%`}} /></div>
  </header>
  {view === 'Chat' ? <Chat /> : <motion.main id="page" key={view} initial={{opacity: 0, y: 6}} animate={{opacity: 1, y: 0}} transition={{duration: .22}} className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pt-2 pb-3">
   {data ? <Page v={data} seen={seen} /> : seen && !seen.views ? <None>Update Buffet on your computer to see this</None> : <div className="grid h-full place-items-center">{orb('breathing', 64)}</div>}</motion.main>}
  <Prompt /><Link /></div></MotionConfig>
}

const root = createRoot(document.getElementById('app')), back = sky(document.getElementById('sky') as HTMLCanvasElement)
createRoot(document.getElementById('toasts')).render(<Toaster position="bottom-center" mobileOffset={100} offset={100} maxVisible={1} />)
;(window as Any).BuffetUI = {
 open(about: Any, b: Any) {bridge = b; if (!on) {Object.assign(s, fresh()); told = null; on = true; root.render(<App />); back.flares(true)} set({about}); poll()},
 close() {on = false; clearTimeout(timer); root.render(null); back.flares(false)},
 // The phone's back button: closes what is open first, then goes back to the chat.
 back() {if (s.link) set({link: false}); else if (s.ideas.length) type(''); else if (s.view !== 'Chat') go('Chat'); else return false; return true},
 wake: poll, toast,
 orb: (e: Element, state: string) => createRoot(e).render(orb(state)),
}
