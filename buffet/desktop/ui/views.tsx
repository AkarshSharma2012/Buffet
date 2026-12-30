// The board, the browser, usage and activity.
import {useEffect, useId, useRef, useState} from 'react'
import {ArrowLeft, ArrowRight, CirclePause, CirclePlay, ExternalLink, GitPullRequest, Globe, LayoutList, MousePointerClick, Plus, RotateCw} from 'lucide-react'
import {Bar, Button, cap, cn, Empty, Field, Icon} from './parts'
import {bad, call, engine, mention, put, run, talkTo, useApp, type Any, type Task} from './store'

/* Board */
const COLUMNS: [string, (t: Task) => boolean][] = [['Waiting', t => ['waiting', 'paused'].includes(t.status)], ['Working', t => t.status === 'running'], ['Needs you', t => t.status === 'failed'], ['Done', t => t.status === 'done']]
export function BoardView() {
 const s = useApp(s => s.state), [text, setText] = useState(''), [over, setOver] = useState('')
 const tasks: Task[] = s.tasks, add = () => {if (text.trim()) {run(`/task ${text.trim()}`); setText('')}}
 // Dropping a card says what should happen to it.
 const drop = (to: string, id: string) => {const t = tasks.find(t => t.id === id); if (!t) return; if (to === 'Waiting' && t.status === 'running') run(`/pause ${id}`); else if (to === 'Waiting' && ['failed', 'done'].includes(t.status)) run(`/retry ${id}`); else if (to === 'Working' && t.status === 'paused') run(`/go ${id}`); else if (to === 'Working' && t.status === 'failed') run(`/retry ${id}`)}
 return <div className="flex h-full flex-col"><header className="flex shrink-0 items-center gap-2 px-5 py-3"><form className="flex max-w-xl flex-1 gap-2" onSubmit={e => {e.preventDefault(); add()}}><Field value={text} onChange={e => setText(e.target.value)} placeholder="Add a task. Buffet picks the agent" aria-label="Add a task" /><Button type="submit" disabled={!text.trim()}><Plus />Add</Button></form><span className="flex-1" />
   {tasks.some(t => t.status === 'done') && <Button onClick={() => run('/clean')}>Clear done</Button>}<Button onClick={() => run(s.paused ? '/go' : '/pause')}>{s.paused ? <CirclePlay /> : <CirclePause />}{s.paused ? 'Continue' : 'Pause'}</Button></header>
  {!tasks.length ? <Empty icon={<LayoutList />} title="No tasks yet" text="Tell the Chief what you want, and it plans the tasks for you." ><Button strong onClick={() => talkTo('Chief')}>Talk to the Chief</Button></Empty> :
  <div className="grid min-h-0 flex-1 auto-cols-[minmax(220px,1fr)] grid-flow-col gap-4 overflow-x-auto px-5 pb-5">{COLUMNS.map(([name, fits]) => {const list = tasks.filter(fits); if (name === 'Done') list.reverse(); return <section key={name} aria-label={name} onDragOver={e => {e.preventDefault(); if (over !== name) setOver(name)}} onDragLeave={e => {if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver('')}} onDrop={e => {setOver(''); drop(name, e.dataTransfer.getData('text/task'))}} className={cn('flex min-h-0 flex-col rounded-2xl transition-colors', over === name && 'bg-white/6')}>
    <h2 className="ink flex shrink-0 gap-2 px-1 py-2 font-medium">{name}<span className="font-normal text-faint tabular-nums">{list.length || ''}</span></h2><div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">{list.map(t => <button key={t.id} type="button" draggable onDragStart={e => e.dataTransfer.setData('text/task', t.id)} onClick={() => put({dialog: 'task', about: t.id})} className="pane shrink-0 px-3.5 py-3 text-left transition-colors hover:bg-[#1c1c1cd6]!"><span className={cn('line-clamp-3', t.status === 'done' && 'text-soft')}>{t.title}</span>
     {t.pct !== null && <Bar pct={t.pct} className="mt-2.5 bg-track" />}<span className="mt-1.5 flex gap-2 text-[12px] text-faint"><span className="shrink-0">{t.agent || (t.status === 'paused' ? 'On hold' : 'Anyone')}</span><span className="min-w-0 flex-1 truncate">{t.status === 'paused' && t.agent ? 'On hold' : t.status !== 'done' && t.note || (t.status === 'waiting' && t.after.length ? `after ${t.after.join(', ')}` : '')}</span>{t.priority < 3 && t.status !== 'done' && <span className="text-ink">Soon</span>}</span></button>)}</div></section>})}</div>}</div>
}

/* Browser: the page you are building, and a way to point at things in it */
const PICKER = `new Promise(done=>{const b=document.createElement('div');b.style.cssText='position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #fff;outline:2px solid #000;border-radius:4px;transition:all .08s';document.documentElement.append(b);let at;
const move=e=>{at=e.target;const r=at.getBoundingClientRect();Object.assign(b.style,{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'})},stop=v=>{b.remove();removeEventListener('mousemove',move,true);removeEventListener('click',click,true);removeEventListener('keydown',key,true);done(v)},
click=e=>{e.preventDefault();e.stopImmediatePropagation();const way=[];for(let n=e.target;n&&n.nodeType===1&&way.length<5;n=n.parentElement)way.unshift(n.tagName.toLowerCase()+(n.id?'#'+n.id:n.classList.length?'.'+[...n.classList].slice(0,2).join('.'):''));stop({way:way.join(' > '),html:e.target.outerHTML.slice(0,600),text:(e.target.innerText||'').slice(0,120)})},key=e=>{if(e.key==='Escape')stop(null)};
addEventListener('mousemove',move,true);addEventListener('click',click,true);addEventListener('keydown',key,true);window.__buffetStop?.();window.__buffetStop=()=>stop(null)})`
export function BrowserView() {
 const site = useApp(s => s.site), [typed, setTyped] = useState(site), [picking, setPicking] = useState(false), [title, setTitle] = useState(''), [wrong, setWrong] = useState(''), view = useRef<Any>(null)
 const go = (text: string) => {text = text.trim(); if (!text) return; const url = /^https?:\/\//i.test(text) ? text : /^\d+$/.test(text) ? `http://localhost:${text}` : /^(localhost|127\.|\[::1\]|192\.168\.|10\.)/.test(text) ? `http://${text}` : `https://${text}`; setWrong(''); setTyped(url); if (site) {view.current?.loadURL(url).catch(() => {})} put({site: url})}
 const first = useRef(site)
 if (!first.current && site) first.current = site
 useEffect(() => {
  const v = view.current; if (!v) return
  const moved = (e: Any) => {if (e.isMainFrame === false) return; setTyped(e.url); put({site: e.url})}, named = (e: Any) => setTitle(e.title), fail = (e: Any) => {if (e.isMainFrame && e.errorCode !== -3) setWrong(e.errorDescription)}, start = () => {setWrong(''); setPicking(false)}
  v.addEventListener('did-navigate', moved); v.addEventListener('did-navigate-in-page', moved); v.addEventListener('page-title-updated', named); v.addEventListener('did-fail-load', fail); v.addEventListener('did-start-loading', start)
  return () => {v.removeEventListener('did-navigate', moved); v.removeEventListener('did-navigate-in-page', moved); v.removeEventListener('page-title-updated', named); v.removeEventListener('did-fail-load', fail); v.removeEventListener('did-start-loading', start)}
 }, [!site])
 async function pick() {
  if (picking) {view.current.executeJavaScript('window.__buffetStop?.()').catch(() => {}); return}
  setPicking(true)
  const hit = await view.current.executeJavaScript(PICKER).catch(() => null); setPicking(false)
  if (hit) mention(`On ${site}, this element (${String(hit.way).slice(0, 300)}):\n\`\`\`html\n${String(hit.html).slice(0, 600).replaceAll('```', '')}\n\`\`\`\n`)
 }
 return <div className="flex h-full flex-col"><form className="flex h-11 shrink-0 items-center gap-1 border-b px-3" onSubmit={e => {e.preventDefault(); go(typed)}}><Icon label="Back" disabled={!site} onClick={() => view.current?.goBack()}><ArrowLeft /></Icon><Icon label="Forward" disabled={!site} onClick={() => view.current?.goForward()}><ArrowRight /></Icon><Icon label="Load again" disabled={!site} onClick={() => {setWrong(''); view.current?.reload()}}><RotateCw /></Icon>
   <Field value={typed} onChange={e => setTyped(e.target.value)} onFocus={e => e.target.select()} placeholder="localhost:3000" aria-label="Address" title={title} className="mx-1" /><Icon label="Point at something for the agent" data-on={picking} disabled={!site} onClick={pick}><MousePointerClick /></Icon><Icon label="Open in your browser" disabled={!site} onClick={() => call('link', site)}><ExternalLink /></Icon></form>
  <div className="relative min-h-0 flex-1">{site ? <webview ref={view} src={first.current} {...{partition: 'persist:preview'} as Any} className="absolute inset-0 bg-white" style={{display: 'flex', visibility: wrong ? 'hidden' : undefined}} /> : <div className="flex h-full"><Empty icon={<Globe />} title="See what you are building" text="Open your local site, then point at something to tell an agent about it.">{['3000', '5173', '8080'].map(p => <Button key={p} onClick={() => go(p)}>localhost:{p}</Button>)}</Empty></div>}{wrong && <div className="absolute inset-0 flex"><Empty icon={<Globe />} title="This page did not open" text={wrong.replace(/^ERR_/, '').replaceAll('_', ' ').toLowerCase()}><Button onClick={() => {setWrong(''); view.current?.reload()}}>Try again</Button></Empty></div>}</div></div>
}

/* Usage and activity ask Buffet again every few seconds while they are open */
export function useView(name: string, options: Any = {}, every = 3000) {
 const [v, set] = useState<Any>(null), key = JSON.stringify(options)
 useEffect(() => {let live = true; const get = () => engine('view', {name, ...options}).then(x => live && set(x), () => {}); get(); const t = setInterval(get, every); return () => {live = false; clearInterval(t)}}, [name, key])
 return v
}
const Page = ({title, right, children}: {title: string, right?: Any, children: Any}) => <div className="h-full overflow-y-auto"><div className="mx-auto max-w-5xl px-6 pt-3 pb-10"><header className="mb-5 flex min-h-8 items-center justify-between gap-4"><h1 className="ink text-[18px] font-semibold">{title}</h1>{right}</header>{children}</div></div>
export function Graph({c}: {c: Any}) {
 const id = useId(), top = Math.max(1e-9, ...c.values), W = 100, H = 34, gap = W / c.values.length
 return <figure className="min-w-0 pane p-4"><figcaption className="flex justify-between gap-3"><span className="truncate font-medium">{c.name}</span><span className="shrink-0 text-soft tabular-nums">{c.note}</span></figcaption>
  <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-3 h-16 w-full" role="img" aria-label={`${c.name}, ${c.note}`}>{c.values.map((v: number, k: number) => <rect key={k} x={k * gap + gap * .14} width={gap * .72} y={H - Math.max(v ? 1 : .4, v / top * H)} height={Math.max(v ? 1 : .4, v / top * H)} fill={v ? `url(#g${id})` : '#ffffff24'} />)}<defs><linearGradient id={`g${id}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={H}><stop stopColor="#fff" /><stop offset="1" stopColor="#6e6e6e" /></linearGradient></defs></svg></figure>
}
export function UsageView() {
 const [range, setRange] = useState(''), u = useView('Usage'), g = useView('Graphs', range ? {range} : {}, 4000)
 return <Page title="Usage" right={g && <div className="flex gap-1">{g.ranges.map((r: string) => <button key={r} type="button" aria-pressed={g.range === r} onClick={() => setRange(r)} className={cn('h-7 rounded-lg px-2.5 text-soft hover:text-ink', g.range === r && 'bg-raised text-white')}>{r}</button>)}</div>}>
  <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-3">{u?.plans.map((p: Any) => <section key={p.name} className="pane p-4"><h2 className="font-medium">{p.name}</h2>{p.left === undefined ? <p className="mt-1 text-soft">Not known yet</p> : <><p className="mt-1 text-[26px] font-semibold tabular-nums">{p.left}%<span className="text-[13.5px] font-normal text-soft"> left</span></p><Bar pct={p.left} className="mt-2 bg-track" /><p className="mt-2.5 text-[12.5px] text-faint">{cap(p.pace)}{p.resets && `, resets in ${p.resets}`}</p></>}</section>)}
   {u?.all && <section className="pane p-4"><h2 className="font-medium">Tasks</h2><p className="mt-1 text-[26px] font-semibold tabular-nums">{u.all.pct}%<span className="text-[13.5px] font-normal text-soft"> done</span></p><Bar pct={u.all.pct} className="mt-2 bg-track" /><p className="mt-2.5 text-[12.5px] text-faint">{u.all.done} of {u.all.total}{u.all.left && `, about ${u.all.left} left`}</p></section>}</div>
  {g && <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3">{g.charts.map((c: Any) => <Graph key={c.name} c={c} />)}</div>}
  {!!u?.agents.length && <div className="pane mt-3 px-4 pt-1 pb-2"><table className="w-full text-left tabular-nums"><thead className="text-[12.5px] text-faint"><tr>{['Today', 'Turns', 'Tokens read', 'Tokens written', 'Time'].map(h => <th key={h} className="border-b py-2 font-normal">{h}</th>)}</tr></thead><tbody>{u.agents.map((a: Any) => <tr key={a.id}><td className="border-b py-2 font-medium">{a.id}</td><td className="border-b text-soft">{a.tasks}</td><td className="border-b text-soft">{a.in}</td><td className="border-b text-soft">{a.out}</td><td className="border-b text-soft">{a.time}</td></tr>)}</tbody></table></div>}</Page>
}
export function ActivityView() {
 const log = useView('Log', {}, 1500), prs = useView('PRs', {}, 5000), repos = (prs?.repos ?? []).filter((r: Any) => r.prs.length || r.error)
 return <Page title="Activity">{repos.map((r: Any) => <section key={r.repo} className="pane mb-3 p-4"><h2 className="mb-1 text-[12.5px] text-faint">Pull requests in {r.repo}{r.error && `, ${r.error}`}</h2>{r.prs.map((p: Any) => <button key={p.number} type="button" onClick={() => call('link', `https://github.com/${r.repo}/pull/${p.number}`)} className="row -mx-2.5 h-9 w-[calc(100%+20px)]! gap-2.5 px-2.5"><GitPullRequest className="size-4 shrink-0 text-soft" /><span className="min-w-0 flex-1 truncate">{p.title}</span><span className="shrink-0 text-[12.5px] text-faint">{cap(p.text)}</span></button>)}</section>)}
  {log && !log.events.length ? <p className="text-soft">Nothing has happened yet</p> : <ol className="pane grid gap-0.5 p-4">{log?.events.toReversed().map((e: Any, k: number) => <li key={`${e.t}${e.text}${k}`} className="flex gap-3 py-0.5"><time className="shrink-0 text-[12.5px] leading-5 text-faint tabular-nums">{e.t}</time><span className="w-14 shrink-0 truncate font-medium">{e.id}</span><span className={cn('min-w-0 flex-1 text-pick [overflow-wrap:anywhere]', e.kind === 'fail' ? 'text-white' : 'text-soft')}>{e.kind === 'fail' && 'Problem: '}{e.text}</span></li>)}</ol>}</Page>
}
