// Files, search and Git on the left, open files in the middle, the agent on the right.
import {useEffect, useMemo, useRef, useState} from 'react'
import {ContextMenu} from 'radix-ui'
import {Group, Panel, Separator} from 'react-resizable-panels'
import {ArrowDown, ArrowUp, Check, ChevronRight, CodeXml, FilePlus, FolderPlus, GitBranch, GitCompare, Minus, Plus, RotateCw, Search, Undo2, X} from 'lucide-react'
import {Editor} from './editor'
import {ChatPane} from './chat'
import {Button, cn, Empty, Field, Head, Icon, Item, Line, Menu, plural} from './parts'
import {bad, call, closeTab, engine, mention, now, openTab, project, put, refresh, say, useApp, type Agent, type Any} from './store'
import {toast} from 'sonner'
export const Grip = ({down}: {down?: boolean}) => <Separator className={cn('group/grip relative grid shrink-0 place-items-center outline-none', down ? 'h-2' : 'w-2')}><span className={cn('rounded-full bg-white opacity-0 transition-opacity group-hover/grip:opacity-50 group-data-[separator=active]/grip:opacity-100', down ? 'h-0.5 w-10' : 'h-10 w-0.5')} /></Separator>
export function CodeView() {
 const {tabs, tab, focus, explorer, dirty, changes} = useApp(), t = tabs.find(t => t.id === tab)
 return <Group orientation="horizontal" className="h-full">
  <Panel id="left" defaultSize={260} minSize={190} groupResizeBehavior="preserve-pixel-size" className="pane flex flex-col">
   <div role="tablist" className="flex h-10 shrink-0 items-center gap-1 border-b px-2">{(['Files', 'Search', 'Changes'] as const).map(x => <button key={x} role="tab" aria-selected={explorer === x} type="button" onClick={() => put({explorer: x})} className={cn('flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-soft hover:text-ink', explorer === x && 'bg-raised text-white')}>{x}{x === 'Changes' && !!changes?.files?.length && <span className="text-[11.5px] text-faint tabular-nums">{changes.files.length}</span>}</button>)}</div>
   {explorer === 'Files' ? <Files /> : explorer === 'Search' ? <Find /> : <Changes />}
  </Panel><Grip />
  <Panel id="middle" minSize={260} className="pane flex flex-col bg-black!">
   {!!tabs.length && <div role="tablist" className="flex h-10 shrink-0 overflow-x-auto border-b [scrollbar-width:none]">{tabs.map(x => <div key={x.id} role="tab" tabIndex={0} aria-selected={x.id === tab} ref={e => {if (x.id === tab) e?.scrollIntoView({block: 'nearest', inline: 'nearest'})}} title={x.path} onMouseDown={e => {if (e.button === 1) {e.preventDefault(); closeTab(x.id)} else if (e.button === 0) put({tab: x.id})}} onKeyDown={e => {if (e.key === 'Enter') put({tab: x.id})}}
     className={cn('group flex max-w-56 shrink-0 items-center gap-1.5 border-r pr-1.5 pl-3.5 text-soft', x.id === tab ? 'text-white shadow-[inset_0_-1.5px_#fff]' : 'hover:text-ink')}>
     {x.kind !== 'file' && <GitCompare className="size-3.5 shrink-0" />}<span className="truncate">{x.kind === 'patch' ? `${x.path}'s changes` : x.path.split('/').at(-1)}</span>
     <button type="button" aria-label={`Close ${x.path}`} onMouseDown={e => e.stopPropagation()} onClick={() => closeTab(x.id)} className="grid size-5 shrink-0 place-items-center rounded-md hover:bg-track">{dirty[x.path] && x.kind !== 'patch' ? <><span className="size-2 rounded-full bg-white group-hover:hidden" /><X className="hidden size-3.5 group-hover:block" /></> : <X className={cn('size-3.5 opacity-0 group-hover:opacity-100', x.id === tab && 'opacity-100')} />}</button></div>)}</div>}
   <div className="min-h-0 flex-1">{!t ? <div className="flex h-full"><Empty icon={<CodeXml />} title="Open a file" text="Pick one on the left, or press Ctrl P to find it by name." /></div> : t.kind === 'patch' ? <Patch key={t.path} id={t.path} /> : <Editor key={t.id} path={t.path} line={t.line} compare={t.kind === 'diff'} />}</div>
  </Panel><Grip />
  <Panel id="chat" defaultSize={380} minSize={280} groupResizeBehavior="preserve-pixel-size"><ChatPane key={focus} id={focus} alone /></Panel>
 </Group>
}

/* Files */
const KIND: Record<string, string> = {new: 'New', changed: 'Changed', deleted: 'Deleted', clash: 'Clash'}
type Entry = {name: string, dir: boolean}
function Files() {
 const [open, setOpen] = useState<Set<string>>(() => new Set(remembered)), [dirs, setDirs] = useState<Record<string, Entry[]>>({}), [naming, setNaming] = useState<{at: string, dir?: boolean, from?: string} | null>(null)
 const {tab, tabs, touched, changes} = useApp(), here = tabs.find(t => t.id === tab)?.path, state = useMemo(() => new Map<string, string>(changes?.files?.map((f: Any) => [f.path, f.kind])), [changes])
 const touchedDirs = useMemo(() => {const s = new Set<string>(); for (const p of state.keys()) {const parts = p.split('/'); while (parts.pop() && parts.length) s.add(parts.join('/'))} return s}, [state])
 useEffect(() => {remembered = [...open]; for (const d of ['', ...open]) project('dir', d).then(list => setDirs(s => ({...s, [d]: list})), () => setDirs(s => {const {[d]: _, ...rest} = s; return rest}))}, [open, touched])
 const toggle = (p: string, on = !open.has(p)) => setOpen(s => {const n = new Set(s); on ? n.add(p) : n.delete(p); return n})
 const start = (at: string, dir: boolean) => {if (at) toggle(at, true); setNaming({at, dir})}
 async function name(text: string) {
  const n = naming; setNaming(null)
  if (!n || !text.trim()) return
  const to = `${n.at ? n.at + '/' : ''}${text.trim()}`
  try {if (n.from) {if (n.from !== to) await project('rename', n.from, to)} else {await project('make', to, !!n.dir); if (!n.dir) openTab('file', to)} put(s => ({touched: {names: [], n: s.touched.n + 1}})); refresh()} catch (e) {bad(e)}
 }
 const Naming = ({deep, value = ''}: {deep: number, value?: string}) => <div className="flex h-7 items-center pr-2" style={{paddingLeft: 12 + deep * 14 + 18}}><input autoFocus defaultValue={value} aria-label="Name" spellCheck={false} onFocus={e => {const dot = value.lastIndexOf('.'); e.target.setSelectionRange(0, dot > 0 ? dot : value.length)}} onBlur={e => name(e.target.value)} onKeyDown={e => {if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') {setNaming(null); e.stopPropagation()}}} className="h-6 w-full rounded-md bg-raised px-1.5 outline-none" /></div>
 const draw = (dir: string, deep: number): Any => <>{naming && !naming.from && naming.at === dir && Naming({deep})}{(dirs[dir] ?? []).map(e => {
  const p = dir ? `${dir}/${e.name}` : e.name, on = open.has(p), k = state.get(p)
  if (naming?.from === p) return <div key={p}>{Naming({deep, value: e.name})}</div>
  return <div key={p} role="none"><ContextMenu.Root modal={false}><ContextMenu.Trigger asChild><button type="button" role="treeitem" aria-expanded={e.dir ? on : undefined} aria-selected={p === here} data-on={p === here} onClick={() => e.dir ? toggle(p) : openTab('file', p)} className="row h-7 gap-1.5 rounded-none! pr-3" style={{paddingLeft: 12 + deep * 14}}>
    {e.dir ? <ChevronRight className={cn('size-3.5 shrink-0 text-faint transition-transform', on && 'rotate-90')} /> : <span className="w-3.5 shrink-0" />}<span className={cn('truncate', k === 'deleted' && 'line-through', !k && !touchedDirs.has(p) && 'text-[#c9c9c9]', e.dir && 'text-ink')}>{e.name}</span>{(k || e.dir && touchedDirs.has(p)) && <span title={k ? KIND[k] : 'Has changes'} className={cn('ml-auto shrink-0', k ? 'text-[11.5px] text-soft' : 'size-1.5 rounded-full bg-[#6a6a6a]')}>{k ? KIND[k][0] : ''}</span>}</button></ContextMenu.Trigger>
    <ContextMenu.Portal><ContextMenu.Content className="pop-in z-50 min-w-48 rounded-xl border border-line bg-pop p-1">
     {([!e.dir && ['Ask the agent about it', () => mention(`${p} `)], e.dir && ['New file', () => start(p, false)], e.dir && ['New folder', () => start(p, true)], k && !e.dir && ['Show changes', () => openTab('diff', p)], ['Rename', () => setNaming({at: dir, from: p})], ['Copy path', () => call('copy', p)], ['Show in folder', () => call('reveal', p).catch(bad)], ['Open in VS Code', () => call('vscode', p).catch(bad)], ['Delete', () => call('trash', p).then(gone => {if (gone) for (const t of now().tabs) if (t.path === p || t.path.startsWith(p + '/')) {put(s => ({dirty: {...s.dirty, [t.path]: false}})); closeTab(t.id)}}).catch(bad)]] as Any[]).filter(Boolean).map(([text, go]) => <ContextMenu.Item key={text} onSelect={() => setTimeout(go, 30)} className="flex h-8 items-center rounded-lg px-2.5 outline-none data-[highlighted]:bg-raised">{text}</ContextMenu.Item>)}
    </ContextMenu.Content></ContextMenu.Portal></ContextMenu.Root>{e.dir && on && draw(p, deep + 1)}</div>
 })}</>
 return <><div className="flex h-9 shrink-0 items-center gap-0.5 pr-2 pl-3.5"><span className="min-w-0 flex-1 truncate font-medium">{useApp(s => s.state?.name)}</span><Icon label="New file" onClick={() => start('', false)}><FilePlus /></Icon><Icon label="New folder" onClick={() => start('', true)}><FolderPlus /></Icon></div><div role="tree" aria-label="Files" className="min-h-0 flex-1 overflow-y-auto pb-6">{draw('', 0)}</div></>
}
let remembered: string[] = []

/* Search */
let lastSearch = {text: '', out: null as Any}
function Find() {
 const [text, setText] = useState(lastSearch.text), [exact, setExact] = useState(false), [out, setOut] = useState<Any>(lastSearch.out)
 useEffect(() => {
  if (text.length < 2) {setOut(null); return}
  let live = true
  const t = setTimeout(() => project('search', text, {exact}).then(r => {if (live) {setOut(r); lastSearch = {text, out: r}}}, e => live && bad(e)), 250)
  return () => {live = false; clearTimeout(t)}
 }, [text, exact])
 return <><div className="flex shrink-0 items-center gap-1 p-2"><Field autoFocus value={text} onChange={e => setText(e.target.value)} placeholder="Search in files" aria-label="Search in files" className="bg-raised" /><Icon label="Match capitals" data-on={exact} onClick={() => setExact(!exact)}><span className="text-[12.5px]">Aa</span></Icon></div>
  <div className="min-h-0 flex-1 overflow-y-auto pb-4">{out && !out.files.length && <p className="px-4 py-2 text-soft">Nothing found</p>}{out?.files.map((f: Any) => <section key={f.path} className="pb-2"><h3 className="flex gap-2 px-3.5 py-1"><span className="truncate font-medium">{f.path.split('/').at(-1)}</span><span className="min-w-0 flex-1 truncate text-[12px] leading-5 text-faint">{f.path.split('/').slice(0, -1).join('/')}</span></h3>
   {f.hits.map((h: Any) => <button key={h.line} type="button" onClick={() => openTab('file', f.path, h.line)} className="row h-6 gap-2 rounded-none! px-3.5 font-mono text-[12px] text-soft"><span className="w-7 shrink-0 text-right text-faint tabular-nums">{h.line}</span><Hit text={h.text} find={text} /></button>)}</section>)}{out?.more && <p className="px-4 text-faint">There is more. Search for something longer.</p>}</div></>
}
function Hit({text, find}: {text: string, find: string}) {
 const at = text.toLowerCase().indexOf(find.toLowerCase()), from = Math.max(0, at - 24)
 return <span className="truncate">{at < 0 ? text : <>{from ? '…' : ''}{text.slice(from, at)}<mark className="rounded-sm bg-track text-white">{text.slice(at, at + find.length)}</mark>{text.slice(at + find.length)}</>}</span>
}

/* Git */
function Changes() {
 const c = useApp(s => s.changes), agents: Agent[] = useApp(s => s.state?.agents) ?? [], tab = useApp(s => s.tab), [off, setOff] = useState<Set<string>>(new Set()), [text, setText] = useState(''), [busy, setBusy] = useState('')
 const files: Any[] = c?.files ?? [], picked = files.filter(f => !off.has(f.path)), waiting = agents.filter(a => a.waiting)
 async function act(what: string, go: () => Promise<Any>) {setBusy(what); try {const r = await go(); if (typeof r === 'string') toast(r)} catch (e) {bad(e)} setBusy(''); refresh()}
 const commit = () => act('commit', async () => {const n = picked.length; await project('commit', text, picked.map(f => f.path)); setText(''); return `Committed ${plural(n, 'file')}`})
 if (!c) return null
 if (c.none) return <Empty title="No Git here" text={c.none} />
 return <><div className="flex h-10 shrink-0 items-center gap-0.5 pr-2 pl-2"><Branches name={c.branch} act={act} /><span className="flex-1" />
   <Icon label={c.behind ? `Get ${plural(c.behind, 'new commit')}` : 'Get new commits'} disabled={!!busy || !c.upstream} onClick={() => act('pull', () => project('pull').then(() => 'Up to date'))}><ArrowDown /></Icon><Icon label={!c.upstream ? 'Publish this branch' : c.ahead ? `Push ${plural(c.ahead, 'commit')}` : 'Nothing to push'} disabled={!!busy || c.upstream && !c.ahead} data-on={!!c.ahead} onClick={() => act('push', () => project('push').then(() => 'Pushed'))}>{busy === 'push' ? <RotateCw className="animate-spin" /> : <ArrowUp />}</Icon></div>
  <div className="grid shrink-0 gap-2 px-3 pb-3"><textarea value={text} onChange={e => setText(e.target.value)} onKeyDown={e => {if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) commit()}} rows={2} aria-label="What changed" placeholder="What changed" className="resize-none rounded-lg border border-transparent bg-raised px-2.5 py-2 outline-none placeholder:text-faint focus:border-[#4a4a4a]" />
   <Button strong disabled={!text.trim() || !picked.length || !!busy} onClick={commit}>Commit {picked.length === files.length ? '' : `${picked.length} of `}{files.length ? plural(files.length, 'file') : ''}</Button></div>
  <div className="min-h-0 flex-1 overflow-y-auto pb-4">
   {!!waiting.length && <section className="pb-2"><h3 className="px-3.5 py-1.5 text-[12px] text-faint">Waiting with agents</h3>{waiting.map(a => <button key={a.id} type="button" data-on={tab === `patch:${a.id}`} onClick={() => openTab('patch', a.id)} className="row h-8 rounded-none! px-3.5"><span className="flex-1 truncate">{a.id}</span><span className="text-[12px] text-faint">{plural(a.waiting, 'file')}</span></button>)}</section>}
   {!files.length ? <p className="px-3.5 py-2 text-soft">Everything is committed</p> : <h3 className="flex items-center px-3.5 pt-1 pr-2 text-[12px] text-faint"><button type="button" className="flex-1 py-1 text-left hover:text-ink" onClick={() => setOff(picked.length === files.length ? new Set(files.map(f => f.path)) : new Set())}>{picked.length === files.length ? 'Leave all out' : 'Pick all'}</button><Icon label="Undo all changes" onClick={() => act('undo', () => call('discard', files))}><Undo2 /></Icon></h3>}
   {files.map(f => <div key={f.path} data-on={tab === `diff:${f.path}`} className="row group h-8 rounded-none! pr-2 pl-3.5"><button type="button" role="checkbox" aria-checked={!off.has(f.path)} aria-label={`Commit ${f.path}`} onClick={() => setOff(s => {const n = new Set(s); n.has(f.path) ? n.delete(f.path) : n.add(f.path); return n})} className={cn('mr-2.5 grid size-4 shrink-0 place-items-center rounded-[5px] border [&_svg]:size-3', off.has(f.path) ? 'border-[#5c5c5c]' : 'border-white bg-white text-black')}>{!off.has(f.path) && <Check strokeWidth={3} />}</button>
    <button type="button" title={f.path} onClick={() => openTab('diff', f.path)} className="flex h-full min-w-0 flex-1 items-center gap-2 text-left"><span className={cn('shrink-0 max-w-[75%] truncate', f.kind === 'deleted' && 'line-through')}>{f.path.split('/').at(-1)}</span><span className="min-w-0 flex-1 truncate text-[12px] text-faint">{f.path.split('/').slice(0, -1).join('/')}</span></button>
    <span className="text-[12px] text-faint group-hover:hidden">{KIND[f.kind]}</span><span className="hidden group-hover:block"><Icon label="Undo changes" onClick={() => act('undo', () => call('discard', [f]))}><Undo2 /></Icon></span></div>)}
  </div></>
}
function Branches({name, act}: {name: string, act: (what: string, go: () => Promise<Any>) => void}) {
 const [list, setList] = useState<string[]>([]), [making, setMaking] = useState(false)
 if (making) return <Field autoFocus placeholder="Name of the new branch" aria-label="Name of the new branch" onBlur={() => setMaking(false)} onKeyDown={e => {if (e.key === 'Escape') setMaking(false); if (e.key === 'Enter') {const v = e.currentTarget.value.trim().replace(/\s+/g, '-'); setMaking(false); if (v) act('branch', () => project('branch', v, true))}}} />
 return <span className="contents" onPointerDownCapture={() => project('branches').then(setList, () => {})}><Menu button={<button type="button" className="flex h-7 min-w-0 items-center gap-1.5 rounded-lg px-2 hover:bg-raised"><GitBranch className="size-3.5 shrink-0 text-soft" /><span className="truncate">{name === '(detached)' ? 'No branch' : name}</span></button>}>
  <Item icon={<Plus />} onSelect={() => setTimeout(() => setMaking(true), 60)}>New branch</Item><Line /><Head>Branches</Head>{list.slice(0, 40).map(b => <Item key={b} on={b === name} onSelect={() => {if (b !== name) act('branch', () => project('branch', b))}}>{b}</Item>)}</Menu></span>
}

/* What an agent changed in its own copy of the project */
function Patch({id}: {id: string}) {
 const [text, setText] = useState<string | null>(null), [shut, setShut] = useState<Set<string>>(new Set()), a: Agent = useApp(s => s.state?.agents.find((a: Agent) => a.id === id)), mark = `${a?.waiting}|${a?.busy}`
 useEffect(() => {let live = true; const get = () => engine('diff', {id}).then(t => live && setText(t), e => {if (live) {setText(''); bad(e)}}); get(); const t = a?.busy ? setInterval(get, 5000) : 0; return () => {live = false; clearInterval(t)}}, [id, mark])
 const files = useMemo(() => read(text ?? ''), [text])
 if (text === null) return null
 if (!files.length) return <div className="flex h-full"><Empty icon={<GitCompare />} title="Nothing to bring over" text={`Everything ${id} did is in the main folder.`} /></div>
 return <div className="h-full overflow-y-auto"><div className="sticky top-0 z-10 flex h-11 items-center gap-2 border-b bg-black px-4"><span className="flex-1 truncate text-soft">{plural(files.length, 'file')} changed in {id}'s own copy</span><Button onClick={() => mention('Change this in your copy: ')}>Ask for changes</Button><Button strong disabled={a?.busy} onClick={() => say(id, `/bring ${id}`)}>Bring over</Button></div>
  {files.map(f => <section key={f.name} className="border-b"><h3><button type="button" aria-expanded={!shut.has(f.name)} onClick={() => setShut(s => {const n = new Set(s); n.has(f.name) ? n.delete(f.name) : n.add(f.name); return n})} className="row h-9 gap-2 rounded-none! px-4"><ChevronRight className={cn('size-3.5 shrink-0 text-faint transition-transform', !shut.has(f.name) && 'rotate-90')} /><span className="min-w-0 flex-1 truncate">{f.name}</span><span className="text-[12px] text-add tabular-nums">+{f.plus}</span><span className="text-[12px] text-del tabular-nums">-{f.minus}</span></button></h3>
   {!shut.has(f.name) && <pre className="overflow-x-auto pb-3 font-mono text-[12.5px] leading-5 text-pick"><div className="w-max min-w-full">{f.lines.map((l, k) => <div key={k} className={cn('px-4', l[0] === '+' ? 'bg-[#2ea04322]' : l[0] === '-' ? 'bg-[#f8514922]' : l[0] === '@' ? 'py-1 text-faint' : 'text-soft')}>{l || ' '}</div>)}</div></pre>}</section>)}</div>
}
export function read(text: string) {
 const out: {name: string, plus: number, minus: number, lines: string[]}[] = []
 for (const part of text.split(/^diff --git /m).slice(1)) {
  const lines = part.replace(/\n$/, '').split('\n'), from = lines.findIndex(l => l.startsWith('@@')), body = from < 0 ? [/^Binary/m.test(part) ? 'Not a text file' : 'Empty file'] : lines.slice(from)
  out.push({name: (/^\+\+\+ b\/(.+)$/m.exec(part) ?? /^--- a\/(.+)$/m.exec(part) ?? / b\/(.+)$/.exec(lines[0]))?.[1] ?? '', plus: body.filter(l => l[0] === '+').length, minus: body.filter(l => l[0] === '-').length, lines: body.slice(0, 3000).map(l => /^@@ .*? @@/.exec(l) ? l.replace(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@ ?/, '@ Line $1  ') : l)})
 }
 return out
}
