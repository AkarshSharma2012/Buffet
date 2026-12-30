// A conversation with one agent, or with the whole team.
import {memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {AnimatePresence, motion} from 'motion/react'
import {ArrowDown, ArrowUp, ChevronDown, CircleAlert, CornerDownRight, CornerUpLeft, Ellipsis, Plus, Square} from 'lucide-react'
import {LogRow, useLogMotion} from '@/components/application/agent-log/agent-log'
import {cn} from '@/lib/utils'
import {Back, EASE, Empty, Face, Reconnecting, Round, Shimmer, cap, did, doing, orb} from './parts'
import {Prose} from './prose'
import {LINES, back, sheet, stop, submit, useApp, write, type Any, type Chat} from './store'

/* Turning Buffet's lines into rows. The first character says what a line is. */
type Step = {text: string, bad?: boolean}
type Line = {key: string, kind: 'you' | 'text' | 'error' | 'notice' | 'out' | 'in' | 'steps' | 'post', text: string, from?: string, steps?: Step[]}
const KIND: Record<string, Line['kind']> = {'❯': 'you', '✗': 'error', '■': 'notice', '→': 'out', '←': 'in'}
function rows(chat: Chat): Line[] {
 if (chat.posts) return chat.posts.map((p, k) => ({key: `p${k}`, kind: p.from === 'You' ? 'you' : 'post', text: p.text, from: p.from === chat.posts[k - 1]?.from ? '' : p.from}))
 const out: Line[] = []
 chat.lines.forEach((line, k) => {
  if (!line.trim()) return
  const mark = line[0], rest = line.slice(1).trim(), key = String(chat.start + k), last = out.at(-1)
  // Commands an agent ran are steps of the same piece of work, and one that failed is part of it too.
  const step = mark === '⚙' ? {text: rest} : mark === '✗' && /^\S+ failed$/.test(rest) && last?.steps ? {text: rest, bad: true} : null
  if (step && last?.steps) {if (step.bad) last.steps[last.steps.length - 1].bad = true; else last.steps.push(step)}
  else if (step) out.push({key, kind: 'steps', text: '', steps: [step]})
  // A turn in the team chat, not something the person wrote.
  else if (line === '❯ Team chat') out.push({key, kind: 'notice', text: 'In the team chat'})
  else out.push(KIND[mark] ? {key, kind: KIND[mark], text: rest} : {key, kind: 'text', text: line})
 })
 return out
}
const You = ({text, note}: {text: string, note?: string}) => <div className="flex flex-col items-end pl-12">
 <div className={cn('max-w-full rounded-[20px] px-4 py-2.5 text-[16px] leading-[1.4] whitespace-pre-wrap', note ? 'bg-raised text-[#c4c4c4]' : 'bg-white text-black')} dir="auto">{text}</div>{note && <small className="pt-1 pr-2 text-[12.5px] text-faint">{note}</small>}</div>
function Steps({list, live}: {list: Step[], live: boolean}) {
 const [open, setOpen] = useState(false), reduce = useLogMotion(), bad = list.filter(s => s.bad).length, more = list.some(s => s.text[0] === '/')
 return <div className="text-[14px] text-muted-foreground">
  <button type="button" disabled={!more} aria-expanded={more ? open : undefined} onClick={() => setOpen(!open)} className="press relative z-10 -mx-2 flex min-h-9 max-w-full items-center after:absolute after:inset-x-0 after:-inset-y-1 gap-1.5 rounded-lg px-2 text-left">
   <span className="truncate">{did(list)}{bad ? `, ${bad} failed` : ''}</span>{more && <ChevronDown className={cn('size-4 shrink-0 transition-transform duration-200', open && 'rotate-180')} />}</button>
  <AnimatePresence initial={false}>{open && <motion.div initial={{height: 0, opacity: 0}} animate={{height: 'auto', opacity: 1}} exit={{height: 0, opacity: 0}} transition={{duration: .28, ease: EASE}} className="overflow-hidden">
   <ul className="text-[13.5px]">{list.map((s, k) => <LogRow key={k} first={!k} last={k === list.length - 1 && !live} reduce={reduce}><div className={cn('truncate py-1 leading-5', s.bad && 'text-foreground')}>{s.text[0] === '/' ? s.text : did([s]).replace(' 1 ', ' a ')}{s.bad && ', failed'}</div></LogRow>)}</ul></motion.div>}</AnimatePresence>
 </div>
}
const Item = memo(({r, live}: {r: Line, live: boolean}) => {
 if (r.kind === 'you') return <You text={r.text} />
 if (r.kind === 'steps') return <Steps list={r.steps} live={live} />
 if (r.kind === 'text') return <Prose text={r.text} />
 if (r.kind === 'post') return <div className="pr-8">{r.from && <h2 className="pb-1 pl-4 text-[12.5px] text-faint">{r.from}</h2>}<div className="w-fit max-w-full rounded-[20px] bg-card px-4 py-2.5"><Prose text={r.text} /></div></div>
 if (r.kind === 'error') return <div className="flex gap-2.5 rounded-xl bg-card px-3.5 py-3 text-[14.5px] leading-[20px]"><CircleAlert className="mt-px size-[18px] shrink-0" /><span className="min-w-0">{r.text}</span></div>
 if (r.kind === 'notice') return <p className="mx-auto max-w-[86%] py-1 text-center text-[13px] leading-[18px] text-faint">{cap(r.text)}</p>
 return <p className="flex gap-2 text-[13.5px] leading-[19px] text-muted-foreground">{r.kind === 'out' ? <CornerDownRight className="mt-0.5 size-3.5 shrink-0" /> : <CornerUpLeft className="mt-0.5 size-3.5 shrink-0" />}<span className="min-w-0">{r.text}</span></p>
}, (a, b) => a.live === b.live && a.r.key === b.r.key && a.r.text === b.r.text && a.r.kind === b.r.kind && a.r.from === b.r.from && JSON.stringify(a.r.steps) === JSON.stringify(b.r.steps))

export const ChatPage = memo(function ChatPage({id}: {id: string}) {
 // Whose words these are, for those who cannot see on which side they stand.
 const speaker = (r: Line, before?: Line) => r.kind === 'you' ? before?.kind !== 'you' && <h2 className="sr-only">You</h2> : id !== 'Chat' && (!before || before.kind === 'you') && <h2 className="sr-only">{id}</h2>
 const {base, chats, views, sent, offline} = useApp('base', 'chats', 'views', 'sent', 'offline'), room = id === 'Chat', a = room ? null : base?.agents.find((x: Any) => x.id === id), i = views.Map?.agents.find((x: Any) => x.id === id), chat = chats[id], here = !base || room || a, mine = here ? sent[id] : undefined, latest = mine?.at(-1)?.key
 const every = useMemo(() => chat ? rows(chat) : [], [chat]), list = useDeferredValue(every, every.slice(-20)), busy = room ? !!base?.room?.talking : !!a?.busy, now = here && chat?.doing && doing(room || !i?.active ? chat.doing : i.text)
 // The chat is drawn a little later. Until then those on their way and next in line stay too, so a message never goes missing in between.
 const kept = useRef<Any>(null), {going, line} = list === every || !kept.current ? {going: mine, line: chat?.next ?? []} : kept.current
 useLayoutEffect(() => {kept.current = {going, line}})
 const box = useRef<HTMLElement>(null), stick = useRef(true), [away, setAway] = useState(false), known = useRef(0)
 // Rows that were there when the chat opened stay still. Only new ones move in.
 const newest = chat ? chat.start + chat.lines.length : 0
 if (!known.current && chat) known.current = newest
 const down = (smooth?: boolean) => {const c = box.current; c?.scrollTo({top: c.scrollHeight, behavior: smooth ? 'smooth' : 'instant'})}
 useLayoutEffect(() => {stick.current = true; known.current = 0; setAway(false); down()}, [id])
 useLayoutEffect(() => {if (latest) {stick.current = true; down()}}, [latest])
 useLayoutEffect(() => {if (stick.current) down()}, [list, now?.text, mine])
 useEffect(() => {const o = new ResizeObserver(() => {if (stick.current) down()}); o.observe(box.current); o.observe(box.current.firstElementChild); return () => o.disconnect()}, [])
 return <div className="absolute inset-0 flex flex-col">
  <header className="relative z-10 flex min-h-14 shrink-0 items-center justify-center border-b border-hair px-14 [@media(max-height:260px)]:hidden">
   <Back onClick={back} className="top-1.5" />
   <h1 className="min-w-0 max-w-full"><button type="button" disabled={!a} onClick={() => sheet({kind: 'agent', id})} className="block w-full px-2 py-1 text-center">
    <span className="block truncate text-[16px] leading-5 font-semibold">{room ? 'Team chat' : id}{a?.job && <> <span dir="auto">{a.job}</span></>}</span>
    <span className="block truncate text-[12.5px] leading-[17px] text-muted-foreground">{offline ? <Reconnecting /> : room ? base ? `${base.agents.length} members` : '' : base && !a ? 'Closed' : a?.model}</span></button></h1>
   {a && <div className="absolute top-1.5 right-1"><Round label={`About ${id}`} className="[&>span]:bg-transparent [&>span]:bg-none [&>span]:shadow-none [&>span]:backdrop-filter-none" onClick={() => sheet({kind: 'agent', id})}><Ellipsis /></Round></div>}
  </header>
  <div className="relative min-h-0 flex-1">
   <main id="chat" ref={box} className="absolute inset-0 isolate touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain" onScroll={e => {const c = e.currentTarget; stick.current = c.scrollHeight - c.scrollTop - c.clientHeight < 60; if (away === stick.current) setAway(!stick.current)}}>
    <div role="log" aria-live={list === every ? 'polite' : 'off'} className="flex min-h-full flex-col justify-end gap-3.5 px-4 pt-4 pb-3">
     {!chat || (!list.length && every.length) ? <div className="m-auto">{orb('breathing', 64)}</div> : <>
      {chat.lines.length >= LINES && <p className="pb-2 text-center text-[13px] text-faint">Older messages are on your computer</p>}
      {list.map((r, k) => <motion.div key={r.key} initial={chat.posts || r.kind === 'you' || Number(r.key) < known.current ? false : {opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} transition={{duration: .32, ease: EASE}} className="min-w-0">{speaker(r, list[k - 1])}<Item r={r} live={busy && k === list.length - 1} /></motion.div>)}
      {line.map((m: string, k: number) => <You key={`n${k}`} text={m.replace(/^❯\s*/, '')} note="Next in line" />)}
      {going?.map((m: Any) => <You key={m.key} text={m.text} note="Sending" />)}
      {now && <div className="flex min-h-6 items-center gap-2.5 text-[14.5px]">{orb(now.orb)}<Shimmer>{now.text}</Shimmer>{i?.time && !room && <span className="shrink-0 text-faint tabular-nums">{i.time}</span>}</div>}
      {!list.length && !line.length && !going && !now && <div className="m-auto grid justify-items-center gap-4 pb-10 text-center">{!room && <Face a={a ?? {id}} size={64} />}<p className="max-w-60 text-[15px] text-muted-foreground">{room ? 'Say what the team should discuss' : a?.chief ? 'Tell the Chief what you want done. It hands the work out' : 'No messages yet'}</p></div>}
     </>}
    </div>
   </main>
   <AnimatePresence>{away && <motion.button type="button" aria-label="Newest message" onClick={() => {stick.current = true; down(true)}} initial={{opacity: 0, y: 10, scale: .9}} animate={{opacity: 1, y: 0, scale: 1}} exit={{opacity: 0, y: 10, scale: .9}} transition={{duration: .2}} className="absolute right-3 bottom-3 grid size-11 place-items-center rounded-full border border-hair bg-raised"><ArrowDown className="size-5" /></motion.button>}</AnimatePresence>
  </div>
  {!here ? <p className="shrink-0 px-6 pt-4 pb-8 text-center text-[15px] text-muted-foreground">{id} is closed</p> : <Composer id={id} busy={busy} />}
 </div>
})

/* The field at the bottom */
function Composer({id, busy}: {id: string, busy: boolean}) {
 const {drafts, sending} = useApp('drafts', 'sending'), text = drafts[id] ?? '', t = useRef<HTMLTextAreaElement>(null), sent = useRef(0), halt = useRef(0), full = !!text.trim()
 useLayoutEffect(() => {const e = t.current; e.style.height = '44px'; e.style.height = `${Math.min(132, e.scrollHeight)}px`}, [text])
 return <footer className="relative shrink-0 px-3 pt-1.5 pb-3">
  <Ideas id={id} text={text} />
  <form className="flex items-end gap-2" onSubmit={e => {e.preventDefault(); if (performance.now() - halt.current < 700) return; sent.current = performance.now(); submit(id)}}>
   <Round label="More" className="[&>span]:size-11" onClick={() => sheet({kind: 'new', chat: id})}><Plus /></Round>
   <div className="flex min-w-0 flex-1 items-end rounded-[22px] glass bg-card">
    <textarea id="text" ref={t} rows={1} dir="auto" value={text} onChange={e => write(id, e.target.value)} placeholder={id === 'Chat' ? 'Message the team' : `Message ${id}`} aria-label={id === 'Chat' ? 'Message the team' : `Message ${id}`} className="min-w-0 flex-1 touch-pan-y resize-none bg-transparent py-[11px] pr-2 pl-4 text-[16px] leading-[22px] outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-faint" />
    <AnimatePresence initial={false} mode="popLayout">{/* Stop comes where Send was and Send where Stop was, so the second tap of a double one must not count. */(full || busy) && <motion.button key={full ? 'send' : 'stop'} id="ship" type={full ? 'submit' : 'button'} disabled={!!sending} data-stop={!full || undefined} aria-label={full ? 'Send' : 'Stop'} onClick={full ? undefined : () => {if (performance.now() - sent.current > 700) {halt.current = performance.now(); stop(id)}}} initial={{scale: .4, opacity: 0}} animate={{scale: 1, opacity: 1}} exit={{scale: .4, opacity: 0}} transition={{type: 'spring', stiffness: 500, damping: 30}}
     className="group grid size-11 shrink-0 place-items-center"><span className={cn('grid size-8 place-items-center rounded-full transition-transform group-active:scale-90', full ? 'bg-white text-black' : 'bg-track')}>{full ? <ArrowUp className="size-[18px]" strokeWidth={2.5} /> : <Square className="size-3" fill="currentColor" />}</span></motion.button>}</AnimatePresence>
   </div>
  </form>
 </footer>
}
// What Buffet's own prompt line would offer for a command.
function Ideas({id, text}: {id: string, text: string}) {
 const {ideas} = useApp('ideas'), typed = /^(\/\S+ (?:.* )?)/.exec(text)?.[1] ?? ''
 const list = ideas.filter(c => !/^\/(tasks|map|usage|graphs|log|prs|set|settings)$/.test(c.name))
 return <AnimatePresence>{!!list.length && <motion.div id="ideas" initial={{opacity: 0, y: 12}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: 8}} transition={{duration: .2}} className="absolute inset-x-3 bottom-full z-10 max-h-[min(46vh,calc(100vh-128px))] overflow-y-auto [@media(max-height:260px)]:max-h-[calc(100vh-68px)] overscroll-contain rounded-2xl border border-hair glass bg-bar">
  <div className="rows">{list.map(c => <button key={c.name} type="button" className="press flex min-h-[52px] w-full flex-col justify-center px-4 py-2 text-left"
   // A choice that is complete runs. The others go to the field for the rest.
   onClick={() => c.run || !c.args ? submit(id, c.name) : (write(id, `${c.name} `), document.getElementById('text')?.focus())}>
   <span className="max-w-full truncate font-mono text-[14px]">{typed && c.name.toLowerCase().startsWith(typed.toLowerCase()) ? c.name.slice(typed.length) : c.name}</span>{c.desc && <span className="max-w-full truncate text-[13px] text-muted-foreground">{c.desc}</span>}</button>)}</div></motion.div>}</AnimatePresence>
}
