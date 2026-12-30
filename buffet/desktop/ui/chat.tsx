// A conversation with one agent, or with the whole team.
import {memo, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react'
import {ArrowDown, ArrowUp, ChevronDown, ChevronRight, CircleAlert, Columns2, CornerDownRight, CornerUpLeft, Ellipsis, FileText, History, Plus, Square, SquarePen, X} from 'lucide-react'
import {Prose} from './prose'
import {cap, cn, Dot, Empty, Head, Icon, Item, Line, Mark, Menu, nice, plural} from './parts'
import {bad, call, draft, engine, leave, now, openTab, put, say, talkTo, useApp, type Agent, type Any, type Chat} from './store'

/* Buffet's lines as rows. The first character says what a line is. */
type Step = {text: string, bad?: boolean}
type Row = {key: string, kind: 'you' | 'text' | 'error' | 'notice' | 'out' | 'in' | 'steps' | 'post', text: string, from?: string, steps?: Step[]}
const KIND: Record<string, Row['kind']> = {'❯': 'you', '✗': 'error', '■': 'notice', '→': 'out', '←': 'in'}
export function rows(chat: Chat): Row[] {
 if (chat.posts) return chat.posts.map((p, k) => ({key: `p${p.t}${k}`, kind: p.from === 'You' ? 'you' : 'post', text: p.text, from: p.from === chat.posts![k - 1]?.from ? '' : p.from}))
 const out: Row[] = []
 chat.lines!.forEach((line, k) => {
  if (!line.trim()) return
  const mark = line[0], rest = line.slice(1).trim(), key = String((chat.start ?? 0) + k), last = out.at(-1)
  const step: Step | null = mark === '⚙' ? {text: rest} : mark === '✗' && /^\S+ failed$/.test(rest) && last?.steps ? {text: rest, bad: true} : null
  if (step && last?.steps) {if (step.bad) last.steps[last.steps.length - 1].bad = true; else last.steps.push(step)}
  else if (step) out.push({key, kind: 'steps', text: '', steps: [step]})
  else out.push(KIND[mark] ? {key, kind: KIND[mark], text: rest} : {key, kind: 'text', text: line})
 })
 return out
}
const DID: [RegExp, string, string, string][] = [[/^(read|view)/, 'read', 'file', 'Reading'], [/^write/, 'wrote', 'file', 'Writing'], [/^(edit|multiedit|patch|applypatch)/, 'edited', 'file', 'Editing'], [/^(bash|shell|exec)/, 'ran', 'command', 'Running'], [/^(webfetch|browser)/, 'opened', 'page', 'Opening'], [/^(ls|glob|grep|agentgrep|codesearch|websearch)/, 'searched', '', 'Searching for'], [/^todo/, 'updated the plan', '', 'Planning'], [/^(task|subagent)/, 'handed out', 'task', 'Handing out']]
const known = (text: string) => DID.find(([like]) => like.test(text.toLowerCase().replace(/^[^a-z]+|_/g, '')))
export function did(steps: Step[]) {
 const count = new Map<string, number>(), thing: Record<string, string> = {}
 for (const {text} of steps) {const [, verb, what] = text[0] === '/' ? [0, 'used', 'command'] : known(text) ?? [0, 'took', 'step']; thing[verb] = what as string; count.set(verb as string, (count.get(verb as string) ?? 0) + 1)}
 return cap([...count].map(([verb, n]) => thing[verb] ? `${verb} ${plural(n, thing[verb])}` : n > 1 && verb === 'searched' ? `searched ${n} times` : verb).join(', '))
}
export function doing(text: string) {
 const k = known(text), what = text.split(' ').slice(1).join(' ')
 return /^(thinking|working|writing|waiting|copying|getting)/.test(text) || !k ? cap(text) : what ? `${k[3]} ${what}` : k[3].replace(/ (for|out)$/, '')
}
const You = ({text, note}: {text: string, note?: string}) => <div className="flex flex-col items-end pl-10"><div dir="auto" className={cn('max-w-full rounded-[18px] rounded-br-md px-3.5 py-2 whitespace-pre-wrap text-pick [overflow-wrap:anywhere]', note ? 'bg-[#2c2c2c]' : 'bg-white text-black selection:bg-[#b5d3ff]')}>{text}</div>{note && <small className="pt-1 pr-1.5 text-[11.5px] text-faint">{note}</small>}</div>
function Steps({list}: {list: Step[]}) {
 const [open, setOpen] = useState(false), n = list.filter(s => s.bad).length
 return <div className="text-[13px] text-soft"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="-ml-1.5 flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 hover:text-ink"><span className="truncate">{did(list)}{n ? `, ${n} failed` : ''}</span><ChevronRight className={cn('size-3.5 shrink-0 transition-transform', open && 'rotate-90')} /></button>
  {open && <ul className="rise mt-1 ml-0.5 border-l pl-3">{list.map((s, k) => <li key={k} className={cn('truncate py-0.5 font-mono text-[12px]', s.bad && 'text-ink')}>{s.text}{s.bad && ', failed'}</li>)}</ul>}</div>
}
const One = memo(({r}: {r: Row}) => {
 if (r.kind === 'you') return <You text={r.text} />
 if (r.kind === 'steps') return <Steps list={r.steps!} />
 if (r.kind === 'text') return <Prose text={r.text} />
 if (r.kind === 'post') return <div className="pr-6">{r.from && <h3 className="pb-1 pl-3 text-[12px] text-faint">{r.from}</h3>}<div className="w-fit max-w-full rounded-2xl bg-card px-3.5 py-2"><Prose text={r.text} /></div></div>
 if (r.kind === 'error') return <div className="flex gap-2.5 rounded-xl bg-card px-3 py-2.5"><CircleAlert className="mt-px size-4 shrink-0" /><span className="min-w-0 text-pick [overflow-wrap:anywhere]">{r.text}</span></div>
 if (r.kind === 'notice') return <p className="mx-auto max-w-[88%] text-center text-[12.5px] text-faint text-pick">{cap(r.text)}</p>
 return <p className="flex gap-2 text-[12.5px] text-soft">{r.kind === 'out' ? <CornerDownRight className="mt-0.5 size-3.5 shrink-0" /> : <CornerUpLeft className="mt-0.5 size-3.5 shrink-0" />}<span className="min-w-0 [overflow-wrap:anywhere]">{r.text}</span></p>
}, (a, b) => a.r.key === b.r.key && a.r.text === b.r.text && a.r.kind === b.r.kind && a.r.from === b.r.from && a.r.steps?.length === b.r.steps?.length && a.r.steps?.every((s, k) => s.bad === b.r.steps![k].bad && s.text === b.r.steps![k].text) !== false)
function Since({at}: {at: number}) {
 const [, tick] = useState(0), s = Math.max(0, Math.floor((Date.now() - at) / 1000))
 useEffect(() => {const t = setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(t)}, [])
 return <span className="shrink-0 text-faint tabular-nums">{s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`}</span>
}

export const ChatPane = memo(function ChatPane({id, alone}: {id: string, alone: boolean}) {
 const a: Agent | undefined = useApp(s => s.state?.agents.find((x: Agent) => x.id === id)), room = id === 'Chat', talking = useApp(s => room && !!s.state?.room.talking)
 const chat = useApp(s => s.chats[id]), going = useApp(s => s.going[id]), focus = useApp(s => s.focus === id)
 const every = useMemo(() => chat ? rows(chat) : [], [chat]), list = useDeferredValue(every), busy = room ? talking : !!a?.busy
 const box = useRef<HTMLDivElement>(null), stick = useRef(true), [away, setAway] = useState(false)
 const down = (smooth = false) => box.current?.scrollTo({top: box.current.scrollHeight, behavior: smooth ? 'smooth' : 'instant'})
 useLayoutEffect(() => {stick.current = true; setAway(false); down()}, [id])
 useLayoutEffect(() => {if (going?.length) stick.current = true; if (stick.current) down()}, [list, going, chat?.doing, chat?.next.length])
 useEffect(() => {const o = new ResizeObserver(() => {if (stick.current) down()}); o.observe(box.current!); o.observe(box.current!.firstElementChild!); return () => o.disconnect()}, [])
 const clean = !list.length && !going?.length && !chat?.next.length && !chat?.doing
 return <section data-chat={id} aria-label={room ? 'Team chat' : id} onFocusCapture={() => {if (now().focus !== id) put({focus: id})}} onMouseDown={() => {if (now().focus !== id) put({focus: id})}} className={cn('pane flex h-full min-w-0 flex-col transition-[background-color] duration-500', clean && chat && 'clear')}>
  <Header id={id} a={a} alone={alone} />
  <div className="relative min-h-0 flex-1">
   <div ref={box} className="absolute inset-0 overflow-x-hidden overflow-y-auto" onScroll={e => {const c = e.currentTarget; stick.current = c.scrollHeight - c.scrollTop - c.clientHeight < 60; if (away === stick.current) setAway(!stick.current)}}>
    <div role="log" className="mx-auto flex min-h-full w-full max-w-[760px] flex-col gap-3 px-5 py-4">
     {!chat ? null : clean ? <Empty icon={<Mark className="size-7!" />} title={room ? 'Team chat' : a?.chief ? 'What should we build?' : `Talk to ${id}`} text={room ? 'Say what the agents should discuss.' : a?.chief ? 'Tell the Chief. It plans the work and hands it to your agents.' : a?.parent ? `${a.parent} can hand it work too.` : 'It can do the work itself or run its own sub agents.'} />
      : list.map(r => <One key={r.key} r={r} />)}
     {chat?.next.map((m, k) => <You key={`n${k}`} text={m.replace(/^❯\s*/, '')} note="Next in line" />)}
     {going?.map((m, k) => <You key={`g${k}`} text={m} note="Sending" />)}
     {chat?.doing && <div className="flex min-h-5 min-w-0 items-center gap-2 text-[13px]"><Dot a={{busy: true} as Any} /><span className="glow min-w-0 truncate">{doing(chat.doing)}</span>{!!chat.since && <Since at={chat.since} />}</div>}
    </div>
   </div>
   {away && <button type="button" aria-label="Newest message" onClick={() => {stick.current = true; down(true)}} className="rise absolute right-5 bottom-3 grid size-8 place-items-center rounded-full border border-line bg-pop hover:bg-[#333]"><ArrowDown className="size-4" /></button>}
  </div>
  <Composer id={id} busy={busy} focus={focus} model={a && `${a.model}, ${nice(a.effort).toLowerCase()} effort`} />
 </section>
})
function Header({id, a, alone}: {id: string, a?: Agent, alone: boolean}) {
 const columns = useApp(s => s.view === 'Agents' ? s.columns.length : 0)
 return <header className="flex h-10 shrink-0 items-center gap-2 border-b pr-2 pl-4">
  <Dot a={a} /><h2 className="max-w-[60%] shrink-0 truncate font-medium">{id === 'Chat' ? 'Team chat' : id}{a?.job && <span className="font-normal text-soft"> {a.job}</span>}</h2>
  {a && <Pick id={id} what="model"><button type="button" className="flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] text-soft hover:bg-raised hover:text-ink"><span className="truncate">{a.model}</span><ChevronDown className="size-3 shrink-0" /></button></Pick>}
  {a && <Pick id={id} what="effort"><button type="button" className="-ml-1.5 flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[12.5px] text-soft hover:bg-raised hover:text-ink">{nice(a.effort)}<ChevronDown className="size-3" /></button></Pick>}
  <span className="flex-1" />
  {!!a?.waiting && <button type="button" onClick={() => openTab('patch', id)} className="shrink-0 rounded-md px-1.5 py-0.5 text-[12.5px] text-soft hover:bg-raised hover:text-ink">{plural(a.waiting, 'file')} to bring over</button>}
  {a && <Icon label="New chat" onClick={() => say(id, '/new')}><SquarePen /></Icon>}
  {a && <AgentMenu a={a}><button type="button" aria-label={`More for ${id}`} className="grid size-7 shrink-0 place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink"><Ellipsis className="size-4" /></button></AgentMenu>}
  {columns > 1 && !alone && <Icon label="Close column" onClick={() => leave(id)}><X /></Icon>}
 </header>
}
// The choices Buffet's own prompt would offer, as a menu.
export function Pick({id, what, children}: {id: string, what: 'model' | 'effort' | 'resume' | 'speed', children: Any}) {
 const [list, setList] = useState<Any[] | null>(null)
 return <span className="contents" onPointerDownCapture={() => load()} onKeyDownCapture={e => {if (e.key === 'Enter' || e.key === ' ') load()}}><Menu button={children}>{!list ? <Head>Loading</Head> : !list.length ? <Head>Nothing to choose</Head> : list.map(c => <Item key={c.name} note={c.desc.replace(/, in use$/, '')} on={/in use$/.test(c.desc)} onSelect={() => say(id, c.name)}>{nice(c.name.split(' ').slice(what === 'resume' ? 1 : 2).join(' '))}</Item>)}</Menu></span>
 function load() {engine('suggest', {agent: id, text: what === 'resume' ? '/resume ' : `/${what} ${id} `}).then(setList, bad)}
}
export function AgentMenu({a, children}: {a: Agent, children: Any}) {
 return <Menu align="end" button={children}>
  <Item icon={<Columns2 />} keys="Ctrl click" onSelect={() => {put({view: 'Agents'}); talkTo(a.id, true)}}>Open beside</Item>
  <Item icon={<Ellipsis />} onSelect={() => put({dialog: 'agent', about: a.id})}>Settings of {a.id}</Item>
  <Item icon={<History />} onSelect={() => {talkTo(a.id); draft(a.id, '/resume ')}}>Older chats</Item>
  {a.folder === 'own' && <Item icon={<FileText />} onSelect={() => openTab('patch', a.id)}>Changes in its folder</Item>}
  {!a.parent && !a.chief && <Item icon={<Plus />} onSelect={() => {talkTo(a.id); draft(a.id, '/add ')}}>Add a sub agent</Item>}
  <Line />
  {a.busy && <Item icon={<Square />} onSelect={() => say(a.id, `/stop ${a.id}`)}>Stop</Item>}
  <Item icon={<X />} onSelect={() => say(a.id, a.parent ? `/remove ${a.id}` : `/close ${a.id}`)}>{a.parent ? 'Remove' : 'Close'} {a.id}</Item>
 </Menu>
}

/* The field at the bottom. "/" offers commands and "@" files. */
const quote = (path: string) => /\s/.test(path) ? `"${path}"` : path
function Composer({id, busy, focus, model}: {id: string, busy: boolean, focus: boolean, model?: string}) {
 const text = useApp(s => s.drafts[id] ?? ''), t = useRef<HTMLTextAreaElement>(null), [ideas, setIdeas] = useState<Any[]>([]), [at, setAt] = useState(0), [over, setOver] = useState(false), back = useRef(-1), full = !!text.trim()
 useLayoutEffect(() => {const e = t.current!; e.style.height = '0'; e.style.height = `${Math.min(220, Math.max(22, e.scrollHeight))}px`}, [text])
 useEffect(() => {if (focus && !document.activeElement?.closest('[role=dialog],.monaco-editor,.xterm')) t.current?.focus()}, [focus, id])
 useEffect(() => {
  let live = true
  const file = /(?:^|\s)@([^\s@]*)$/.exec(text)
  if (text.startsWith('/')) engine('suggest', {agent: id, text}).then(l => {if (live) {setIdeas(l); setAt(0)}}, () => {})
  else if (file) {const want = file[1].toLowerCase(), who = id === 'Chat' ? now().state.agents.filter((a: Agent) => !a.closed && a.id.toLowerCase().startsWith(want)).map((a: Agent) => ({name: `@${a.id}`, desc: a.model, put: `@${a.id} `})) : []
   setIdeas([...who, ...now().files.filter(f => f.toLowerCase().includes(want)).sort((a, b) => a.length - b.length).slice(0, 12).map(f => ({name: f.split('/').at(-1), desc: f, put: `${quote(f)} `}))]); setAt(0)}
  else setIdeas([])
  return () => {live = false}
 }, [text, id])
 const send = (what = text) => {if (!what.trim()) return; draft(id, ''); setIdeas([]); back.current = -1; say(id, what)}
 function take(c: Any, enter = false) {
  // Enter after a whole command runs it when nothing has to follow, as in the terminal version.
  if (enter && !c.put && c.name === text.trim().toLowerCase() && /^\[/.test(c.args ?? '')) send(c.name)
  else if (c.put) draft(id, text.replace(/@[^\s@]*$/, c.put))
  else if (c.run || !c.args) send(c.name)
  else draft(id, `${c.name} `)
  t.current?.focus()
 }
 const add = (paths: string[]) => {const was = now().drafts[id] ?? ''; draft(id, `${was}${was && !/\s$/.test(was) ? ' ' : ''}${paths.map(quote).join(' ')} `); t.current?.focus()}
 return <footer className="relative mx-auto w-full max-w-[760px] shrink-0 px-4 pb-4">
  {!!ideas.length && <div role="listbox" className="absolute inset-x-4 bottom-full z-20 mb-1.5 max-h-72 overflow-y-auto rounded-xl border border-line bg-pop p-1">{ideas.map((c, k) => <button key={c.put ?? c.name} role="option" aria-selected={k === at} type="button" ref={e => {if (k === at) e?.scrollIntoView({block: 'nearest'})}} onMouseMove={() => at !== k && setAt(k)} onMouseDown={e => {e.preventDefault(); take(c)}} className={cn('flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left', k === at && 'bg-raised')}>
   <span className="max-w-[55%] shrink-0 truncate font-mono text-[12.5px]">{c.name}{c.args && <span className="text-faint"> {c.args}</span>}</span><span className="min-w-0 truncate text-[12.5px] text-soft">{c.desc}</span></button>)}</div>}
  <form onSubmit={e => {e.preventDefault(); send()}} onDragOver={e => {if (e.dataTransfer.types.includes('Files')) {e.preventDefault(); setOver(true)}}} onDragLeave={() => setOver(false)} onDrop={e => {e.preventDefault(); setOver(false); add([...e.dataTransfer.files].map(f => window.pc.pathOf(f)).filter(Boolean))}}
   className={cn('rounded-2xl border border-white/10 bg-[#191919f2] shadow-[inset_0_1px_0_#ffffff1a,0_12px_32px_-12px_#000] transition-colors focus-within:border-white/25', over && 'border-white')} onClick={() => t.current?.focus()}>
   <textarea ref={t} rows={1} dir="auto" value={text} aria-label={id === 'Chat' ? 'Message the team' : `Message ${id}`} placeholder={id === 'Chat' ? 'Message the team, or @B1 to ask one' : `Message ${id}`} onChange={e => draft(id, e.target.value)}
    onPaste={e => {if (![...e.clipboardData.items].some(i => i.type.startsWith('image/')) || e.clipboardData.types.includes('text/plain')) return; e.preventDefault(); call('picture').then(f => f && add([f]), bad)}}
    onKeyDown={e => {
     if (e.nativeEvent.isComposing) return
     if (ideas.length) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {e.preventDefault(); return setAt((at + (e.key === 'ArrowDown' ? 1 : ideas.length - 1)) % ideas.length)}
      if (e.key === 'Tab') {e.preventDefault(); const c = ideas[at]; return c.put ? take(c) : draft(id, c.name + (c.args ? ' ' : ''))}
      if (e.key === 'Escape') {e.preventDefault(); return setIdeas([])}
      if (e.key === 'Enter' && !e.shiftKey && (ideas[at].put || at || !text.trim().includes(' ') || ideas[at].run && ideas[at].name.toLowerCase().startsWith(text.trim().toLowerCase()))) {e.preventDefault(); return take(ideas[at], true)}
     }
     if (e.key === 'Enter' && !e.shiftKey) {e.preventDefault(); send()}
     // The arrow up in an empty field brings back what you wrote before.
     if (e.key === 'ArrowUp' && (!text || back.current >= 0)) {const mine = (now().chats[id]?.lines ?? []).filter(l => l.startsWith('❯ ')).map(l => l.slice(2)).reverse(), n = Math.min(back.current + 1, mine.length - 1); if (mine[n]) {e.preventDefault(); back.current = n; draft(id, mine[n])}}
     else if (e.key.length === 1) back.current = -1
    }} className="block w-full resize-none bg-transparent px-3.5 pt-3 leading-[22px] outline-none placeholder:text-faint" style={{boxSizing: 'content-box', width: 'calc(100% - 28px)'}} />
   <div className="flex h-10 items-center gap-1 pr-2 pl-2">
    <Icon label="Commands" side="top" onClick={() => {if (!text) draft(id, '/')}}><Plus /></Icon><span className="min-w-0 flex-1 truncate text-[12px] text-faint">{model}</span>
    {busy && !full && <button type="button" aria-label="Stop" onClick={() => say(id, id === 'Chat' ? '/stop Chat' : `/stop ${id}`)} className="grid size-7 place-items-center rounded-full bg-raised hover:bg-track"><Square className="size-2.5" fill="currentColor" /></button>}
    {(full || !busy) && <button type="submit" aria-label="Send" disabled={!full} className="grid size-7 place-items-center rounded-full bg-white text-black transition-[transform,opacity] active:scale-90 disabled:opacity-25"><ArrowUp className="size-4" strokeWidth={2.5} /></button>}
   </div>
  </form>
 </footer>
}
