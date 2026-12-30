// What the app knows, and how it asks the computer. It lives outside React, because the phone's buttons and timers change it too.
import {useSyncExternalStore} from 'react'
import {toast as pill} from '@/components/motion/animated-toast-stack'

export type Any = any
export type Tab = 'agents' | 'tasks' | 'activity' | 'usage'
export type Page = {kind: 'chat' | 'settings', id?: string}
export type Sheet = {kind: string, [more: string]: Any}
// `start` is the number of the first line, counted from the start of the conversation. Lines keep their number when older ones go.
export type Chat = {id: string, start: number, lines: string[], next: string[], doing: string, posts?: Any[]}

const fresh = () => ({
 tab: 'agents' as Tab, pages: [] as Page[], sheets: [] as Sheet[], feed: 'Log', chart: '', range: undefined as string | undefined, only: '',
 base: null as Any, views: {} as Record<string, Any>, chats: {} as Record<string, Chat>, read: {} as Record<string, string>,
 offline: '', about: {} as Any,
 drafts: {} as Record<string, string>, form: {} as Any, ideas: [] as Any[], sent: {} as Record<string, {text: string, done: number}>, sending: ''
})
export const s = fresh()
let version = 0, on = false, polling = false, again = false, timer: Any, bridge: Any, told: string | null = null, said = '', asking = 0, refused = 0
const heard = new Set<() => void>(), answers = new Map<string, Any>(), stamps: Record<string, number> = {}
export const set = (more: Partial<typeof s>) => {Object.assign(s, more); version++; for (const k in more) stamps[k] = version; heard.forEach(f => f())}
const listen = (f: () => void) => {heard.add(f); return () => {heard.delete(f)}}
// Draws again only when one of these changed. Typing a message must not draw every screen again.
export const useApp = (...keys: (keyof typeof s)[]) => {useSyncExternalStore(listen, () => keys.reduce((n, k) => Math.max(n, stamps[k] ?? 0), 0)); return s}
export const call = (op: string, value?: Any): Promise<Any> => bridge.call(op, value)
export const buzz = (kind: string) => bridge.buzz(kind)
export const show = (about: Any) => bridge.show(about)

export function open(about: Any, b: Any) {
 bridge = b
 if (!on) {set(fresh()); answers.clear(); told = null; said = ''; refused = 0; on = true}
 set({about}); poll()
}
export function close() {on = false; clearTimeout(timer); pill.dismiss()}

/* Messages at the top of the screen */
// Buffet also explains keys, clicks and commands, which nobody needs here.
const KEYS = /\b(Ctrl-|Esc|Enter|F2|[Cc]lick|[Pp]anel)|(^|\s)\/[a-z]/
export function clean(text = '') {
 const all = text.split(/(?<=[.?!])\s+/), kept = all.filter(t => !KEYS.test(t)), out = (kept.length ? kept : all).join(' ')
 return out.replace(/^([^.?!]+)\.$/, '$1').trim()
}
export function toast(text: string, bad?: boolean) {
 text = clean(text)
 if (text) (bad ? pill.error : pill)(text, {id: 'said', status: bad ? 'error' : 'neutral', duration: Math.min(6500, 2000 + text.length * 45)} as Any)
}

/* Asking the computer */
type Want = {agent: string | null, view?: string, range?: string, only?: string}
// Only what the screen shows. A chat comes without the views, and the views without a chat.
function wants(): Want[] {
 const page = s.pages.at(-1), sheet = s.sheets.at(-1)
 if (page?.kind === 'settings') return [{agent: null, view: 'Settings'}]
 if (page) return [{agent: page.id, view: 'Map'}]
 if (s.tab === 'tasks') return [{agent: null, view: 'Tasks', only: sheet?.kind === 'task' ? sheet.id : undefined}]
 if (s.tab === 'activity') return [{agent: null, view: s.feed}]
 if (s.tab === 'usage') return [{agent: null, view: 'Usage'}, {agent: null, view: 'Graphs', range: s.range, only: s.only}]
 return [{agent: null, view: 'Map'}]
}
// Asks again two seconds after the last answer, and only while the app is on the screen.
export async function poll() {
 clearTimeout(timer)
 if (polling) {again = true; return}
 if (!on || document.hidden) return
 polling = true; again = false
 let wrong = ''
 for (const want of wants()) {
  const key = JSON.stringify(want), had = answers.get(key), began = performance.now()
  const r = await call('state', {...want, have: had?.mark ?? null})
  if (!on) break
  if (r.error) {wrong = r.error; break}
  if (!r.same) {answers.delete(key); answers.set(key, r); if (answers.size > 12) answers.delete(answers.keys().next().value)}
  found()
  // "The same" means as this very question was answered last time, which is not always what is on the screen now.
  if (r.same ? had : r) take(r.same ? had : r, began)
  if (again) break
 }
 polling = false
 if (!on) return
 if (wrong) lost(wrong)
 const id = s.pages.at(-1)?.id, live = id && (id === 'Chat' ? s.base?.room?.talking : s.base?.agents.find((a: Any) => a.id === id)?.busy)
 timer = setTimeout(poll, again ? 0 : wrong ? 3000 : live ? 1200 : 2000)
}
function take(r: Any, began: number) {
 const more: Partial<typeof s> = {}, page = s.pages.at(-1), id = r.chat?.id
 if (r !== s.base) more.base = r
 if (r.view && s.views[r.view.name] !== r.view) more.views = {...s.views, [r.view.name]: r.view}
 if (id && r !== s.base) more.chats = {...s.chats, [id]: keep(s.chats[id], r.chat)}
 // Once the computer has the message, it is in the chat and the copy shown meanwhile can go.
 const mine = s.sent[id]
 if (mine?.done && began >= mine.done && (arrived(r.chat, mine.text) || began - mine.done > 8000)) {more.sent = {...s.sent}; delete more.sent[id]}
 // What was there before the app opened, and what is on the screen, counts as read.
 const read: Record<string, string> = {}, seen = (who: string, last: string) => {if (last !== undefined && s.read[who] !== last && (s.read[who] === undefined || page?.id === who)) read[who] = last}
 if (r.view?.name === 'Map') for (const a of r.view.agents) seen(a.id, a.last)
 if (r.room) seen('Chat', String(r.room.count))
 if (Object.keys(read).length) more.read = {...s.read, ...read}
 // Only news from Buffet itself, not what was there before or the answer already shown here.
 if (told !== null && r.hint && r.hint !== told && r.hint !== said) toast(r.hint)
 told = r.hint
 if (Object.keys(more).length) set(more)
}
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
const arrived = (chat: Any, text: string) => [...chat.next, ...(chat.lines ?? []).slice(-40).filter((l: string) => l[0] === '❯'), ...(chat.posts ?? []).slice(-20).filter((p: Any) => p.from === 'You').map((p: Any) => p.text)].some(l => flat(l.replace(/^❯\s*/, '')).startsWith(flat(text).slice(0, 80)))
function keep(old: Chat | undefined, now: Any): Chat {
 const lines: string[] = now.lines ?? []
 return {...now, lines, start: old ? old.start + fell(old.lines, lines) : 0}
}
// How many lines went off the top since last time. The last one of before may have been growing still.
export function fell(was: string[], now: string[]) {
 const end = was.length - 1
 for (let k = 0; k <= end; k++) {
  let at = k
  while (at < end && at - k < now.length && was[at] === now[at - k]) at++
  if (at === end && at - k < now.length) return k
 }
 return was.length
}
function found() {
 refused = 0
 if (!s.offline) return
 set({offline: ''}); buzz('good')
}
function lost(kind: string) {
 // Once may be a mix-up after the computer slept. After that it says so, and again when that was put away.
 if (kind === 'refused' && ++refused % 12 === 2) set({sheets: [{kind: 'removed'}]})
 if (s.offline) return
 buzz('bad'); set({offline: kind})
}

/* Telling the computer */
const lead = () => s.base?.agents[0]?.id ?? 'Chief'
export async function say(text: string, agent = lead()): Promise<{ok: boolean, hint: string, at?: number}> {
 const r = await call('say', {agent, text})
 if (r.error) {lost(r.error); return {ok: false, hint: 'That may not have arrived. Check before you send it again'}}
 buzz(r.failed ? 'bad' : 'good'); said = r.hint
 const at = performance.now()
 poll()
 return {ok: !r.failed, hint: r.hint, at}
}
// Says it and shows what Buffet answers.
export async function run(text: string, agent?: string) {
 const r = await say(text, agent)
 toast(r.hint, !r.ok)
 return r.ok
}
export async function change(key: string, value: Any) {
 const r = await call('set', {key, ...value})
 if (r.error) lost(r.error); else if (r.failed) toast(r.hint, true)
 buzz(r.error || r.failed ? 'bad' : 'good')
 await poll()
 return !r.error && !r.failed
}
// The same choices as on Buffet's own prompt line. Nothing when the computer cannot be reached.
export const offer = async (text: string, agent = lead()): Promise<Any[] | undefined> => (await call('suggest', {agent, text})).list
export const stop = (id: string) => run(id === 'Chief' ? '/stop' : `/stop ${id}`, id)
export async function submit(id: string, text = s.drafts[id] ?? '') {
 text = text.trim()
 if (!text || s.sending) return
 if (local(text, id)) return
 const command = text.startsWith('/')
 write(id, ''); set({sending: id, ...command ? {} : {sent: {...s.sent, [id]: {text, done: 0}}}})
 const r = await say(text, id)
 if (command || !r.ok) toast(r.hint, !r.ok)
 const sent = {...s.sent}
 if (!r.ok) {delete sent[id]; if (!s.drafts[id]) write(id, text)} else if (sent[id]) sent[id] = {text, done: r.at}
 set({sending: '', sent})
 // A new agent still needs an effort and a job, and its sheet has both.
 const added = r.ok && /^\/add /i.test(text) && /^Added (\S+)/.exec(r.hint)?.[1]
 if (added) sheet({kind: 'agent', id: added})
}
// Commands that open a tab on the computer open the matching screen here.
function local(text: string, from: string) {
 const [word, ...rest] = text.toLowerCase().split(/\s+/), agent = (name = '') => s.base?.agents.find((a: Any) => a.id.toLowerCase() === name)?.id
 if (word === '/tasks') goTab('tasks')
 else if (word === '/map') goTab('agents')
 else if (word === '/log' || word === '/prs') {set({feed: word === '/log' ? 'Log' : 'PRs'}); goTab('activity')}
 else if (word === '/usage') goTab('usage')
 else if (word === '/graphs') {const range = {'10min': '10 min', '1hour': '1 hour', '1day': '1 day'}[rest.find(w => /^1/.test(w)) ?? '']; set({range: range ?? s.range, only: rest.map(agent).find(Boolean) ?? ''}); goTab('usage')}
 else if ((word === '/set' || word === '/settings') && !rest.length) set({pages: [...s.pages, {kind: 'settings'}]})
 else if (word === '/chat' && s.base?.room) openChat('Chat')
 else if (word === '/switch' && agent(rest[0])) openChat(agent(rest[0]))
 else if (word === '/help') {write(from, '/'); return true}
 else return false
 write(from, ''); poll()
 return true
}
export async function write(id: string, text: string) {
 set({drafts: {...s.drafts, [id]: text}})
 const mine = ++asking
 if (!text.startsWith('/')) {if (s.ideas.length) set({ideas: []}); return}
 const list = await offer(text, id === 'Chat' ? undefined : id)
 if (mine === asking) set({ideas: list ?? []})
}

/* Getting around */
export function goTab(tab: Tab) {
 if (tab === s.tab && !s.pages.length) {document.querySelector(`#panel-${tab} main`)?.scrollTo({top: 0, behavior: 'smooth'}); return}
 set({tab, pages: [], sheets: []}); poll()
}
export function openChat(id: string) {asking++; set({pages: [{kind: 'chat', id}], sheets: [], ideas: []}); poll()}
export function openSettings() {set({pages: [...s.pages, {kind: 'settings'}], sheets: []}); poll()}
export const sheet = (x: Sheet) => {set({sheets: [x], form: {}}); poll()}
export const deeper = (x: Sheet) => set({sheets: [...s.sheets, x]})
export const shallower = () => set({sheets: s.sheets.slice(0, -1)})
export const shut = () => {if (s.sheets.length) set({sheets: []})}
// Closes what is on top. False when nothing was, so the phone leaves the app.
export function back() {
 if (s.sheets.length) shallower()
 else if (s.ideas.length) write(s.pages.at(-1)?.id ?? '', '')
 else if (s.pages.length) set({pages: s.pages.slice(0, -1)})
 else if (s.tab !== 'agents') set({tab: 'agents'})
 else return false
 poll()
 return true
}
