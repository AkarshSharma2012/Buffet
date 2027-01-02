// What the window knows, and what it can ask for.
import {create} from 'zustand'
import {toast} from 'sonner'
export type Any = any
declare global {interface Window {pc: {call: (name: string, ...args: Any[]) => Promise<Any>, on: (run: (type: string, data: Any) => void) => () => void, pathOf: (file: File) => string}}}
export type Agent = {id: string, chief: boolean, parent: string | null, closed: boolean, provider: string, plan: string, model: string, job: string, busy: boolean, doing: string, task: string, label: string, quota: number | null, effort: string, speed: string, folder: string, waiting: number, failed: boolean}
export type Task = {id: string, title: string, status: string, agent: string, pinned: boolean, priority: number, size: string, note: string, after: string[], pct: number | null}
export type Chat = {id: string, start?: number, lines?: string[], posts?: {from: string, text: string, t: number}[], next: string[], doing: string, since?: number}
export type Tab = {id: string, kind: 'file' | 'diff' | 'patch', path: string, line?: number}
export const VIEWS = ['Agents', 'Code', 'Board', 'Browser', 'Usage', 'Activity'] as const
export type View = typeof VIEWS[number]
type S = {
 begin: Any, trouble: string, state: Any, chats: Record<string, Chat>, view: View, columns: string[], focus: string, drafts: Record<string, string>, going: Record<string, string[]>,
 side: boolean, tabs: Tab[], tab: string, explorer: 'Files' | 'Search' | 'Changes', dirty: Record<string, boolean>, files: string[], touched: {names: string[], n: number}, changes: Any,
 terms: {id: number, name: string}[], term: number, termOpen: boolean, palette: string | null, dialog: null | 'settings' | 'screen' | 'agent' | 'task', about: string, color: boolean, site: string
}
const kept = (() => {try {return JSON.parse(localStorage.getItem('look') ?? '{}')} catch {return {}}})()
export const useApp = create<S>(() => ({
 begin: null, trouble: '', state: null, chats: {}, view: 'Agents', columns: ['Chief'], focus: 'Chief', drafts: {}, going: {},
 side: kept.side ?? true, tabs: [], tab: '', explorer: 'Files', dirty: {}, files: [], touched: {names: [], n: 0}, changes: null,
 terms: [], term: 0, termOpen: false, palette: null, dialog: null, about: '', color: kept.color ?? true, site: ''
}))
export const put = useApp.setState, now = useApp.getState
useApp.subscribe((s, was) => {
 if (s.side !== was.side || s.color !== was.color) localStorage.setItem('look', JSON.stringify({side: s.side, color: s.color}))
 if (s.dirty !== was.dirty) call('unsaved', Object.values(s.dirty).filter(Boolean).length)
 if (s.columns !== was.columns || s.focus !== was.focus || s.view !== was.view) watch()
})
export const bad = (e: Any) => {toast.error(String(e?.message ?? e).split('\n')[0].slice(0, 300))}
export const call = (name: string, ...args: Any[]) => window.pc.call(name, ...args)
export const engine = (op: string, rest: Any = {}) => call('engine', op, rest)
export const project = (name: string, ...args: Any[]) => call('project', name, ...args)
// The chats that are on screen are the only ones that are kept up to date.
let watched = ''
export function watch(again = false) {
 const {view, columns, focus, state} = now(), ids = view === 'Agents' ? columns : [focus], key = ids.join()
 if (!state || key === watched && !again) return
 watched = key; engine('watch', {ids}).catch(() => {})
}

/* Starting */
const terminals = new Map<number, (data: string | null) => void>()
export const onTerminal = (id: number, run: (data: string | null) => void) => {terminals.set(id, run); return () => {terminals.delete(id)}}
window.pc.on((type, data) => {
 if (type === 'state') {
  const first = !now().state
  put({state: data, trouble: ''})
  // An agent that was removed or closed leaves its column.
  const open = (id: string) => id === 'Chat' || data.agents.some((a: Agent) => a.id === id && !a.closed), {columns, focus} = now()
  if (!columns.every(open) || !open(focus)) {const left = columns.filter(open), next = left.length ? left : [data.agents.find((a: Agent) => !a.closed)?.id ?? 'Chief']; if (next.join() !== columns.join() || !next.includes(focus)) put({columns: next, focus: open(focus) ? focus : next[0]})}
  if (first) {watched = ''; watch()}
 } else if (type === 'chat') put(s => {
  const was = s.chats[data.id], lines = data.lines && [...was?.lines && data.from ? was.lines.slice(0, data.from) : [], ...data.lines]
  const said = (lines ?? data.posts ?? []).length + data.next.length, had = (was?.lines ?? was?.posts ?? []).length + (was?.next.length ?? 0)
  return {chats: {...s.chats, [data.id]: {...data, lines}}, going: said !== had || !was ? {...s.going, [data.id]: []} : s.going}
 })
 else if (type === 'files') {
  put(s => ({touched: {names: data, n: s.touched.n + 1}}))
  refresh()
 } else if (type === 'terminal') {
  if (data.over) {put(s => {const terms = s.terms.filter(t => t.id !== data.id); return {terms, term: s.term === data.id ? terms.at(-1)?.id ?? 0 : s.term, termOpen: s.termOpen && !!terms.length}}); terminals.get(data.id)?.(null)}
  else {const run = terminals.get(data.id); if (run) run(data.data); else early.set(data.id, (early.get(data.id) ?? '') + data.data)}
 } else if (type === 'toast') toast(data)
 else if (type === 'trouble') put({trouble: data})
})
export const early = new Map<number, string>()
let due: Any, slow = 0
export function refresh() {
 clearTimeout(due)
 due = setTimeout(async () => {
  const t = performance.now()
  await Promise.all([project('list').then(files => put({files})), project('changes').then(changes => put({changes}))]).catch(() => {})
  slow = performance.now() - t
 }, Math.min(5000, 150 + slow * 3))
}
export async function begin() {
 const b = await call('begin')
 put({begin: b, state: b.state, trouble: b.trouble})
 if (b.root) {refresh(); watched = ''; watch(true); engine('hello').catch(() => {})}
}
export async function openProject(dir?: string, fresh = false) {
 try {
  if (Object.values(now().dirty).some(Boolean) && !fresh) return void bad('Save or close your files first')
  if (!await call('open', dir ?? null, fresh)) return
  put({state: null, chats: {}, tabs: [], tab: '', dirty: {}, files: [], changes: null, terms: [], term: 0, termOpen: false, columns: ['Chief'], focus: 'Chief', drafts: {}, going: {}, view: 'Agents', dialog: null, palette: null})
  watched = ''; await begin()
 } catch (e) {bad(e)}
}

/* Agents */
export function talkTo(id: string, beside = false) {
 const {columns, focus, view} = now()
 if (view !== 'Agents') {put({focus: id}); if (view !== 'Code') put({view: 'Agents', columns: columns.includes(id) ? columns : columns.map(c => c === focus ? id : c)}); return}
 if (columns.includes(id)) put({focus: id})
 else if (beside) put({columns: [...columns.slice(0, 3), id], focus: id})
 else put({columns: columns.includes(focus) ? columns.map(c => c === focus ? id : c) : [id], focus: id})
}
export function leave(id: string) {const columns = now().columns.filter(c => c !== id); if (columns.length) put({columns, focus: columns.includes(now().focus) ? now().focus : columns[0]})}
export const draft = (id: string, text: string) => put(s => ({drafts: {...s.drafts, [id]: text}}))
// Add something to the message to whoever is in focus, and go there.
export function mention(text: string) {
 const {focus, view, drafts} = now(), was = drafts[focus] ?? ''
 if (view !== 'Agents' && view !== 'Code') put({view: 'Agents'})
 draft(focus, `${was}${was && !/\s$/.test(was) ? ' ' : ''}${text}`)
 setTimeout(() => {const t = document.querySelector<HTMLTextAreaElement>(`[data-chat="${CSS.escape(focus)}"] textarea`); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length)}, 60)
}
// What the terminal version draws in its own way has a place of its own here.
const PLACES: Record<string, () => void> = {
 '/tasks': () => put({view: 'Board'}), '/map': () => put({view: 'Agents', side: true}), '/usage': () => put({view: 'Usage'}), '/graphs': () => put({view: 'Usage'}),
 '/log': () => put({view: 'Activity'}), '/prs': () => put({view: 'Activity'}), '/chat': () => talkTo('Chat'), '/settings': () => put({dialog: 'settings'}), '/set': () => put({dialog: 'settings'})
}
export async function say(id: string, text: string) {
 text = text.trim()
 if (!text) return
 const [word, name] = text.toLowerCase().split(/\s+/)
 if (PLACES[text.toLowerCase()]) return PLACES[text.toLowerCase()]()
 if (word === '/graphs') return PLACES[word]()
 if (['/quit', '/exit'].includes(word)) return window.close()
 if (['/split', '/stack', '/pop', '/format', '/save', '/layout'].includes(word)) return void toast('Hold Ctrl and click an agent to open it beside this one')
 if (word === '/switch' || word === '/settings' && name && name !== 'reset') {
  const found = name && await engine('find', {name}).catch(bad)
  if (!found || found === 'Queue') return bad(`There is no agent called ${name ?? 'that'}`)
  return word === '/switch' ? talkTo(found) : put({dialog: 'agent', about: found})
 }
 if (!text.startsWith('/')) put(s => ({going: {...s.going, [id]: [...s.going[id] ?? [], text]}}))
 try {
  const r = await engine('say', {agent: id, text})
  if (r.failed && !text.startsWith('/')) put(s => ({going: {...s.going, [id]: []}}))
  if (r.next && !now().drafts[id]) draft(id, r.next)
  if (r.failed) bad(r.hint)
  else if (word === '/phone' || word === '/help') put({dialog: 'screen'})
  else if (text.startsWith('/') && r.hint) toast(r.hint)
 } catch (e) {put(s => ({going: {...s.going, [id]: []}})); if (!now().drafts[id]) draft(id, text); bad(e)}
}
export const run = (line: string) => say(now().focus, line)

/* Files */
export function openTab(kind: Tab['kind'], path: string, line?: number) {
 const id = `${kind}:${path}`
 put(s => ({view: 'Code', tab: id, tabs: s.tabs.some(t => t.id === id) ? s.tabs.map(t => t.id === id ? {...t, line} : t) : [...s.tabs, {id, kind, path, line}]}))
}
export function closeTab(id: string) {
 const {tabs, tab, dirty} = now(), t = tabs.find(t => t.id === id), at = tabs.indexOf(t!)
 if (!t) return
 const alone = !tabs.some(o => o !== t && o.path === t.path && o.kind !== 'patch')
 if (t.kind !== 'patch' && alone && dirty[t.path] && !confirmLoss(t.path)) return
 const left = tabs.filter(o => o !== t)
 put({tabs: left, tab: tab === id ? (left[at] ?? left[at - 1])?.id ?? '' : tab})
 if (alone && t.kind !== 'patch') forget?.(t.path)
}
let asked = ['', 0] as [string, number]
function confirmLoss(path: string) {
 if (asked[0] === path && Date.now() - asked[1] < 6000) return true
 asked = [path, Date.now()]; toast('Not saved yet. Close it again to lose the changes'); return false
}
let forget: (path: string) => void
export const onForget = (run: typeof forget) => {forget = run}
export async function newTerminal(tool = '') {
 try {
  const id = await call('terminal', 'open', tool, 100, 20), name = now().begin.tools.find((t: Any) => t.id === tool)?.name ?? 'Terminal'
  put(s => ({terms: [...s.terms, {id, name}], term: id, termOpen: true}))
 } catch (e) {bad(e)}
}
export const toggleTerminal = () => {const s = now(); if (!s.terms.length) newTerminal(); else put({termOpen: !s.termOpen})}
