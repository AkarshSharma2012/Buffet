// What the app knows, and how it asks the computer. It lives outside React, because the phone's buttons and timers change it too.
import {useSyncExternalStore} from 'react'
import {toast as pill} from '@/components/motion/animated-toast-stack'

export type Any = any
export type Tab = 'agents' | 'tasks' | 'activity' | 'usage'
export type Page = {kind: 'chat' | 'settings', id?: string}
export type Sheet = {kind: string, [more: string]: Any}
// `start` is the number of the first line here, and no two lines ever share one, not even with an earlier conversation.
// `from` is its number on the computer, in the conversation that is called `talk`.
export type Chat = {id: string, start: number, lines: string[], next: string[], doing: string, posts?: Any[], talk?: string, from?: number}
// A message that is on its way. `had` is how many with the same words came before it, `done` is when the computer said that it has it.
type Sent = {key: number, text: string, done: number, had: number}

const fresh = () => ({
 tab: 'agents' as Tab, pages: [] as Page[], sheets: [] as Sheet[], feed: 'Log', chart: '', range: undefined as string | undefined, only: '',
 base: null as Any, views: {} as Record<string, Any>, chats: {} as Record<string, Chat>, read: {} as Record<string, string>,
 offline: '', about: {} as Any,
 drafts: {} as Record<string, string>, form: {} as Any, ideas: [] as Any[], sent: {} as Record<string, Sent[]>, sending: ''
})
export const s = fresh()
let version = 0, on = false, polling = false, again = false, timer: Any, bridge: Any, told: string | null = null, said = '', asking = 0, refused = 0, count = 0, offered = false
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
 const all = text.split(/(?<=[.?!])\s+/), kept = all.filter(t => /^Unknown command/.test(t) || !KEYS.test(t)), out = (kept.length ? kept : all).join(' ')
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
 if (s.tab === 'tasks') return [{agent: null, view: 'Tasks', only: s.sheets.find(x => x.kind === 'task')?.id}]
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
 for (const [n, want] of wants().entries()) {
  const key = JSON.stringify(want), had = answers.get(key), began = performance.now()
  const r = await call('state', {...want, have: had?.mark ?? null})
  if (!on) break
  if (r.error) {wrong = r.error; break}
  if (!r.same) {answers.delete(key); answers.set(key, r); if (answers.size > 12) answers.delete(answers.keys().next().value)}
  found()
  // "The same" means as this very question was answered last time, which is not always what is on the screen now.
  if (r.same ? had : r) take(r.same ? had : r, began, !n)
  if (again) break
 }
 polling = false
 if (!on) return
 if (wrong) lost(wrong)
 const id = s.pages.at(-1)?.id, live = id && (id === 'Chat' ? s.base?.room?.talking : s.base?.agents.find((a: Any) => a.id === id)?.busy)
 timer = setTimeout(poll, again ? 0 : wrong ? 3000 : live ? 1200 : 2000)
}
// Every answer has the state of the team in it. Of the two for Usage the first one counts, or both would take turns and draw everything again.
function take(r: Any, began: number, first: boolean) {
 const more: Partial<typeof s> = {}, page = s.pages.at(-1), id = r.chat?.id
 if (first && r !== s.base) more.base = r
 if (r.view && s.views[r.view.name] !== r.view) more.views = {...s.views, [r.view.name]: r.view}
 if (id && r !== s.base) more.chats = {...s.chats, [id]: keep(s.chats[id], r.chat)}
 // Once the computer has the message, it is in the chat and the copy shown meanwhile can go. The same words may be in there from before.
 const mine = s.sent[id], still = mine?.filter(m => {const n = copies(r.chat, m.text); return !(n > m.had || (m.done && began >= m.done && (n || began - m.done > 8000)))})
 if (still?.length < mine?.length) more.sent = {...s.sent, [id]: still.length ? still : undefined}
 // What was there before the app opened, and what is on the screen, counts as read.
 const read: Record<string, string> = {}, seen = (who: string, last: string) => {if (last !== undefined && s.read[who] !== last && (s.read[who] === undefined || page?.id === who)) read[who] = last}
 if (r.view?.name === 'Map') for (const a of r.view.agents) seen(a.id, a.last)
 if (r.room) seen('Chat', String(r.room.count))
 if (Object.keys(read).length) more.read = {...s.read, ...read}
 // Only news from Buffet itself, not what was there before or the answer already shown here.
 if (told !== null && r.hint && r.hint !== told && r.hint !== said) toast(r.hint)
 told = r.hint
 if (Object.keys(more).length) set(more)
 // Asked once, when nothing else is open. Swiping it away asks again the next time the app starts.
 if (r.alerts === null && !offered && !s.sheets.length && !s.pages.length) {offered = true; set({sheets: [{kind: 'alerts'}]})}
}
const flat = (text: string) => text.replace(/\s+/g, ' ').trim()
const copies = (chat: Any, text: string) => !chat ? 0 : [...chat.next, ...(chat.lines ?? []).slice(-LINES).filter((l: string) => l[0] === '❯'), ...(chat.posts ?? []).filter((p: Any) => p.from === 'You').map((p: Any) => p.text)].filter(l => flat(l.replace(/^❯\s*/, '')).startsWith(flat(text).slice(0, 80))).length
// The computer sends the last 150 lines. Older ones that were already here stay, so nothing moves away from someone who reads them.
export const LINES = 150
export function keep(old: Chat | undefined, now: Any): Chat {
 const lines: string[] = now.lines ?? []
 if (!old) return {...now, lines, start: 0}
 // A Buffet before 1.7 does not say where its lines belong, so there only what it sends is shown.
 if (!now.talk) return {...now, lines, start: old.start + fell(old.lines, lines)}
 const same = now.talk === old.talk && now.from >= old.from, gone = same ? now.from - old.from : old.lines.length
 // The last few lines may have been growing still when they were seen, so the two have to overlap by more than those.
 if (!same || !gone || gone > old.lines.length - 10) return {...now, lines, start: old.start + gone}
 const all = [...old.lines.slice(0, gone), ...lines], over = all.length > 600 ? all.length - 400 : 0
 return {...now, lines: all.slice(over), start: old.start + over, from: old.from + over}
}
// How many lines went off the top since last time. The last one of before may have been growing still.
export function fell(was: string[], now: string[]) {
 let best = 0, at = was.length
 for (let k = 0; k < was.length; k++) {
  let n = 0
  while (k + n < was.length && n < now.length && was[k + n] === now[n]) n++
  if (n > best) {best = n; at = k}
 }
 return !best && was.length === 1 && now.length ? 0 : at
}
function found() {
 refused = 0
 if (s.sheets.at(-1)?.kind === 'removed') shallower()
 if (!s.offline) return
 set({offline: ''}); buzz('good')
}
function lost(kind: string) {
 // Once may be a mix-up after the computer slept. After that it says so, and again when that was put away.
 if (kind === 'refused' && ++refused % 12 === 2) set({sheets: [...s.sheets.filter(x => x.kind !== 'removed'), {kind: 'removed'}]})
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
// The same choices as on Buffet's own prompt line. Nothing when the computer cannot be reached, or when a newer question took its place:
// they go one at a time and only the newest waits, or on a slow line every key would stand in a queue.
let looking = false, next: ((go: boolean) => void) | null = null
export async function offer(text: string, agent = lead()): Promise<Any[] | undefined> {
 if (looking) {next?.(false); if (!await new Promise<boolean>(go => {next = go})) return undefined}
 looking = true
 const r = await call('suggest', {agent, text}), go = next
 next = null
 if (go) go(true); else looking = false
 return r.list
}
// A stop also drops the messages that wait behind the running one. They go back into the field, so nothing that was typed is lost.
let halting = ''
export async function stop(id: string) {
 if (halting === id) return false
 halting = id
 const look = async () => {const {chat} = await call('state', {agent: id}); return chat?.id === id ? chat : null}, had = s.pages.at(-1)?.id === id && !s.sent[id] && s.chats[id] || await look()
 const ok = await run(id === 'Chief' ? '/stop' : `/stop ${id}`, id), now = had?.next.length ? await look() ?? (ok && {...had, next: []}) : null
 const dropped = now ? had.next.map((m: string) => m.replace(/^❯\s*/, '')).filter((m: string) => copies(now, m) < copies(had, m)) : []
 if (dropped.length) write(id, [...dropped, s.drafts[id]].filter(Boolean).join('\n'))
 halting = ''
 return ok
}
export async function submit(id: string, text = s.drafts[id] ?? '') {
 text = text.trim()
 if (!text || s.sending) return
 if (local(text, id)) return
 if (/^\/stop$/i.test(text)) {write(id, ''); stop(id); return}
 const command = text.startsWith('/')
 // How often the same words are in a chat that was not read yet, nobody knows.
 const before = s.sent[id] ?? [], had = s.chats[id] ? copies(s.chats[id], text) + before.filter(m => flat(m.text).startsWith(flat(text).slice(0, 80))).length : Infinity, one = {key: ++count, text, done: 0, had}
 write(id, ''); set({sending: id, ...command ? {} : {sent: {...s.sent, [id]: [...before, one]}}})
 const still = asked(), r = await say(text, id)
 if (command || !r.ok) toast(r.hint, !r.ok)
 const list = (s.sent[id] ?? []).flatMap(m => m !== one ? [m] : r.ok ? [{...one, done: r.at}] : [])
 // What did not arrive goes back into the field, in front of what was typed since.
 if (!r.ok) {const typed = s.drafts[id]; if (!typed) write(id, text); else if (!command) write(id, `${text}\n${typed}`)}
 set({sending: '', sent: {...s.sent, [id]: list.length ? list : undefined}})
 // A new agent still needs an effort and a job, and its sheet has both.
 const added = r.ok && /^\/add /i.test(text) && /^Added (\S+)/.exec(r.hint)?.[1]
 if (added && still()) sheet({kind: 'agent', id: added, fresh: true})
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

/* Calls and notifications. Android has to allow some of it, and `blocked` is what it does not allow yet. */
export async function look() {
 const about = await call('about')
 if (on && about.paired && about.blocked !== s.about.blocked) set({about})
}
export async function alerts(calls: boolean, updates: boolean) {
 const r = await call('alerts', {calls, updates})
 if (r.error) {lost(r.error); toast('Your computer can’t be reached', true)} else {buzz('good'); set({about: {...s.about, blocked: r.blocked}, base: {...s.base, alerts: {calls: r.calls, updates: r.updates}}})}
 poll()
 return !r.error
}
export const allow = () => call('allow')

/* Getting around */
// Where an alert leads: "chat:B1" or "task:E3".
export function go(to: string) {
 const [kind, id] = to.split(':')
 if (kind === 'chat') openChat(id); else {goTab('tasks'); sheet({kind: 'task', id})}
}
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
// An answer can take a while. Before it closes or opens anything: is the person still where they asked?
export const asked = () => {const sheet = s.sheets.at(-1), page = s.pages.at(-1); return () => s.sheets.at(-1) === sheet && s.pages.at(-1) === page}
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
