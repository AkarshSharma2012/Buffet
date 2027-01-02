import {useEffect, Component, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Tooltip} from 'radix-ui'
import {Toaster} from 'sonner'
import {Group, Panel} from 'react-resizable-panels'
import {Activity, Bot, ChartNoAxesColumn, ChevronDown, CirclePause, CirclePlay, CodeXml, Ellipsis, FolderOpen, Globe, LayoutList, MessagesSquare, PanelLeft, Plus, Search, Settings, SquareTerminal} from 'lucide-react'
import {AgentMenu, ChatPane, doing} from './chat'
import {CodeView, Grip} from './code'
import {Dialogs, Palette} from './dialogs'
import {saveAll} from './editor'
import {Bar, Button, cn, Dot, Empty, Head, Icon, Item, Keys, Line, Mark, Menu, Tip} from './parts'
import {begin, call, closeTab, draft, leave, now, openProject, put, run, talkTo, toggleTerminal, useApp, VIEWS, type Agent, type Any} from './store'
import {space, type Place} from './sky'
import {TerminalPanel} from './terminal'
import {ActivityView, BoardView, BrowserView, UsageView} from './views'
const sky = space(document.getElementById('sky') as HTMLCanvasElement), SUN: Record<string, Place> = {Agents: 'agents', Code: 'code', Board: 'board', Browser: 'code', Usage: 'low', Activity: 'low'}
const ICONS = {Agents: Bot, Code: CodeXml, Board: LayoutList, Browser: Globe, Usage: ChartNoAxesColumn, Activity}
function Top() {
 const {state, view, begin, changes, termOpen, side} = useApp(), p = state?.progress, stuck = state?.tasks.some((t: Any) => t.status === 'failed')
 return <header className="drag flex h-11 shrink-0 items-center gap-1 pl-3" style={{paddingRight: 'calc(100vw - env(titlebar-area-width, 100vw) - env(titlebar-area-x, 0px) + 8px)', paddingLeft: 'max(12px, env(titlebar-area-x, 0px))'}}>
  <Mark className="mr-1 size-3.5 shrink-0" />
  <Menu button={<button type="button" className="nodrag flex h-7 min-w-0 max-w-48 items-center gap-1 ink rounded-lg px-2 font-medium hover:bg-white/10"><span className="truncate">{state?.name ?? 'Buffet'}</span><ChevronDown className="size-3.5 shrink-0 text-soft" /></button>}>
   <Item icon={<FolderOpen />} keys="Ctrl O" onSelect={() => openProject()}>Open a project</Item><Item icon={<Plus />} onSelect={() => openProject(undefined, true)}>Open in a new window</Item>{state && <Item icon={<CodeXml />} onSelect={() => call('vscode')}>Open in VS Code</Item>}
   {!!begin?.recent.length && <><Line /><Head>Recent</Head>{begin.recent.map((r: Any) => <Item key={r.path} note={r.path} on={r.path === state?.project} onSelect={() => {if (r.path !== state?.project) openProject(r.path)}}>{r.name}</Item>)}</>}</Menu>
  {state && <nav aria-label="Views" className="nodrag ml-2 flex min-w-0 gap-0.5">{VIEWS.map((v, k) => {const I = ICONS[v]; return <Tip key={v} text={v} keys={`Ctrl ${k + 1}`}><button type="button" aria-current={view === v || undefined} onClick={() => put({view: v})} className={cn('ink flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-soft transition-colors hover:text-ink', view === v && 'bg-white/14 text-white')}><I className="size-4 shrink-0" /><span className="hidden min-[1080px]:block">{v}</span>{v === 'Code' && !!changes?.files?.length && <span className="hidden text-[11.5px] text-faint tabular-nums min-[1080px]:block">{changes.files.length}</span>}{v === 'Board' && stuck && <span aria-label="Needs you" className="size-1.5 rounded-full bg-white" />}</button></Tip>})}</nav>}
  <span className="min-w-2 flex-1" />
  {p && p.done < p.total && <Tip text={state.paused ? 'Continue the board' : 'Pause the board'}><button type="button" onClick={() => run(state.paused ? '/go' : '/pause')} className="nodrag flex h-7 items-center gap-2.5 rounded-lg px-2.5 text-[12.5px] text-soft hover:bg-raised"><Bar pct={p.pct} className="hidden w-20 min-[900px]:block" /><span className="tabular-nums">{state.paused ? 'Paused' : p.left ? `${p.left} left` : `${p.pct}%`}</span>{state.paused ? <CirclePlay className="size-4" /> : <CirclePause className="size-4" />}</button></Tip>}
  {state && <><button type="button" onClick={() => put({palette: ''})} className="nodrag flex h-7 items-center gap-2 rounded-lg bg-card px-2.5 text-soft hover:bg-raised"><Search className="size-3.5" /><span className="hidden min-[1240px]:block">Find anything</span><Keys>Ctrl K</Keys></button><Icon label="Terminal" keys="Ctrl `" data-on={termOpen} onClick={toggleTerminal}><SquareTerminal /></Icon><Icon label="Agents" keys="Ctrl B" data-on={side} onClick={() => put({side: !now().side})}><PanelLeft /></Icon></>}
 </header>
}
function Side() {
 const {state, focus, columns, view} = useApp(), agents: Agent[] = state.agents, open = agents.filter(a => !a.closed), closed = agents.filter(a => a.closed && !(a.parent && agents.find(p => p.id === a.parent)?.closed))
 const row = (a: Agent) => <div key={a.id} data-on={focus === a.id && (view === 'Agents' || view === 'Code')} className={cn('row group relative min-h-11 pr-1.5', a.parent ? 'pl-7' : 'pl-3', view === 'Agents' && columns.includes(a.id) && focus !== a.id && 'bg-white/6')}>
  <button type="button" onClick={e => talkTo(a.id, e.ctrlKey || e.metaKey)} className="flex min-w-0 flex-1 items-center gap-2.5 py-1.5 text-left"><Dot a={a} /><span className="min-w-0 flex-1"><span className="block truncate leading-[18px]"><span className="font-medium">{a.id}</span>{a.job && <span className="text-soft"> {a.job}</span>}</span><span className={cn('block truncate text-[12px] leading-4', a.busy ? 'text-soft' : 'text-faint')}>{a.busy ? a.label || doing(a.doing || 'working') : a.quota === 0 ? 'Out of usage' : a.failed ? 'Ran into a problem' : a.waiting ? `${a.waiting} to bring over` : a.model}</span></span></button>
  <AgentMenu a={a}><button type="button" aria-label={`More for ${a.id}`} className="grid size-6 shrink-0 place-items-center rounded-md text-soft opacity-0 group-hover:opacity-100 hover:bg-track focus-visible:opacity-100 data-[state=open]:opacity-100"><Ellipsis className="size-4" /></button></AgentMenu></div>
 return <aside className="pane flex h-full flex-col"><div className="flex h-10 shrink-0 items-center pr-2 pl-3.5"><h2 className="flex-1 text-[12.5px] text-faint">Agents</h2><Icon label="Add an agent" onClick={() => {talkTo(open.some(a => a.id === focus) ? focus : 'Chief'); draft(now().focus, '/add ')}}><Plus /></Icon></div>
  <div className="grid min-h-0 flex-1 auto-rows-min gap-0.5 overflow-y-auto px-1.5">{open.filter(a => !a.parent).flatMap(a => [row(a), ...open.filter(s => s.parent === a.id).map(row)])}
   <button type="button" data-on={focus === 'Chat' && view === 'Agents'} onClick={e => talkTo('Chat', e.ctrlKey || e.metaKey)} className="row mt-1 h-9 gap-2 px-2.5 text-soft"><MessagesSquare className="size-4" />Team chat{state.room.talking && <Dot a={{busy: true} as Any} />}</button>
   {!!closed.length && <Menu button={<button type="button" className="row h-8 px-3 text-[12.5px] text-faint">{closed.length} closed</button>}>{closed.map(a => <Item key={a.id} onSelect={() => run(`/open ${a.id}`)}>Open {a.id}</Item>)}<Line /><Item onSelect={() => run('/open all')}>Open all</Item></Menu>}</div>
  <div className="shrink-0 border-t border-white/8 p-1.5"><button type="button" onClick={() => put({view: 'Usage'})} className="row block! px-2.5 py-2">{state.plans.map((p: Any) => <span key={p.id} className="flex h-5 w-full items-center gap-2.5 text-[12.5px]"><span className="w-12 text-soft">{p.name}</span><Bar pct={p.left ?? 0} className="flex-1" /><span className="w-9 text-right text-faint tabular-nums">{p.left === null ? '?' : `${p.left}%`}</span></span>)}</button>
   <button type="button" onClick={() => put({dialog: 'settings'})} className="row h-9 gap-2.5 px-2.5 text-soft"><Settings className="size-4" /><span className="flex-1">Settings</span><Keys>Ctrl ,</Keys></button></div></aside>
}
function Columns() {
 const columns = useApp(s => s.columns)
 return <Group key={columns.length} orientation="horizontal" className="h-full">{columns.flatMap((id, k) => [k ? <Grip key={`g${k}`} /> : null, <Panel key={k} id={`c${k}`} minSize={260}><ChatPane key={id} id={id} alone={columns.length === 1} /></Panel>])}</Group>
}
function Main() {
 const {view, termOpen, terms, side, site} = useApp(), [seen] = [site]
 return <Group orientation="horizontal" className="min-h-0 flex-1 px-2 pb-2">{side && <><Panel id="side" defaultSize={232} minSize={180} maxSize={400} groupResizeBehavior="preserve-pixel-size"><Side /></Panel><Grip /></>}
  <Panel id="main" minSize={400}><Group orientation="vertical" className="h-full"><Panel id="top" minSize={160} className="relative">
   {view === 'Agents' && <Columns />}{view === 'Code' && <CodeView />}{view === 'Board' && <BoardView />}{view === 'Usage' && <UsageView />}{view === 'Activity' && <ActivityView />}
   {/* The page stays loaded while another view is open. */(view === 'Browser' || seen) && <div className={cn('pane absolute inset-0', view !== 'Browser' && 'invisible')}><BrowserView /></div>}
  </Panel>{termOpen && !!terms.length && <><Grip down /><Panel id="terminal" defaultSize={260} minSize={100} groupResizeBehavior="preserve-pixel-size"><TerminalPanel /></Panel></>}</Group></Panel></Group>
}
function keys(e: KeyboardEvent) {
 const s = now(), mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase(), hit = (f: () => void) => {e.preventDefault(); e.stopPropagation(); f()}
 if (!mod || e.altKey) return
 const inTerminal = !!document.activeElement?.closest('.xterm')
 if (key === 'o' && !inTerminal) return hit(() => openProject())
 if (!s.state) return
 if (e.code === 'Backquote') return hit(toggleTerminal)
 if (key === 'p' && e.shiftKey) return hit(() => put({palette: '/'}))
 // A terminal needs the other keys itself.
 if (inTerminal) return
 if (key === 'k' && !document.activeElement?.closest('.monaco-editor') || key === 'p') return hit(() => put({palette: s.palette === null ? '' : null}))
 if (key === 'f' && e.shiftKey) return hit(() => put({view: 'Code', explorer: 'Search'}))
 if (key === 'g' && e.shiftKey) return hit(() => put({view: 'Code', explorer: 'Changes'}))
 if (key === 'b') return hit(() => put({side: !s.side}))
 if (key === ',') return hit(() => put({dialog: 'settings'}))
 if (key === 's') return hit(saveAll)
 if (key === 'w') return hit(() => {if (s.view === 'Code' && s.tab) closeTab(s.tab); else if (s.view === 'Agents' && s.columns.length > 1) leave(s.focus)})
 if (key === 'tab' && s.view === 'Code' && s.tabs.length > 1) return hit(() => {const k = s.tabs.findIndex(t => t.id === s.tab); put({tab: s.tabs[(k + (e.shiftKey ? s.tabs.length - 1 : 1)) % s.tabs.length].id})})
 if (/^[1-6]$/.test(key)) return hit(() => put({view: VIEWS[+key - 1]}))
}
const Welcome = () => {const {begin, trouble} = useApp(); return <div className="flex min-h-0 flex-1 overflow-y-auto">{trouble ? <Empty title="Buffet stopped" text={trouble}><Button strong onClick={() => {put({trouble: ''}); call('again')}}>Start again</Button><Button onClick={() => openProject()}>Open another project</Button></Empty> : begin?.root ? <Mark className="m-auto size-8 animate-pulse" /> :
 <div className="pane rise m-auto w-[min(440px,90vw)] p-8"><Mark className="size-10" /><h1 className="mt-5 text-[22px] font-semibold">Open a project</h1><p className="mt-1 text-soft">Buffet's agents work in the folder you pick.</p><Button strong className="mt-5 h-9" onClick={() => openProject()}><FolderOpen />Choose a folder</Button>{!!begin?.recent.length && <div className="mt-8"><h2 className="px-2.5 pb-1 text-[12.5px] text-faint">Recent</h2>{begin.recent.map((r: Any) => <button key={r.path} type="button" onClick={() => openProject(r.path)} className="row h-9 gap-3 px-2.5"><span className="shrink-0">{r.name}</span><span className="truncate text-[12.5px] text-faint">{r.path}</span></button>)}</div>}</div>}</div>}
function Hint() {
 const {hint, failed, invite, building} = useApp(s => s.state)
 const text = invite ? `One-time code: ${invite}` : building ? `${building}. ${hint}` : hint
 return text ? <p role="status" className={cn('ink -mt-1 shrink-0 truncate px-4 pb-1.5 text-[12px]', failed || invite ? 'text-ink' : 'text-soft')}>{text}</p> : null
}
function App() {
 const ready = useApp(s => !!s.state && !s.trouble), view = useApp(s => s.view), busy = useApp(s => s.state?.agents.filter((a: Agent) => a.busy).length ?? 0)
 useEffect(() => sky.run(true), [])
 useEffect(() => sky.look(ready ? SUN[view] : 'open', busy), [ready, view, busy])
 useEffect(() => {begin(); addEventListener('keydown', keys, true); const no = (e: Event) => e.preventDefault(); addEventListener('dragover', no); addEventListener('drop', no); return () => removeEventListener('keydown', keys, true)}, [])
 return <Tooltip.Provider delayDuration={500} skipDelayDuration={200}><div className="relative flex h-full flex-col"><Top />{ready ? <><Main /><Hint /></> : <Welcome />}</div>{ready && <><Palette /><Dialogs /></>}
  <Toaster theme="dark" position="top-center" offset={52} toastOptions={{style: {background: '#1a1a1a', border: '1px solid #303030', color: '#f5f5f5', fontFamily: 'Geist', fontSize: 13}}} icons={{error: <span />}} /></Tooltip.Provider>
}
class Guard extends Component<{children: ReactNode}, {error?: Error}> {
 state: {error?: Error} = {}
 static getDerivedStateFromError(error: Error) {return {error}}
 render() {return this.state.error ? <div className="flex h-full"><Empty title="The window had a problem" text={`${this.state.error.message}. Your agents are still working.`}><Button strong onClick={() => location.reload()}>Load it again</Button></Empty></div> : this.props.children}
}
createRoot(document.getElementById('app')!).render(<Guard><App /></Guard>)
