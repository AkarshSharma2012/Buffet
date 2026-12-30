// What happened, newest first, and the pull requests.
import {useMemo} from 'react'
import {ArrowUpRight, Check, CircleAlert, CornerDownRight, CornerUpLeft, GitPullRequest, Info, MessageCircle, RefreshCw, CircleStop, Terminal, User} from 'lucide-react'
import {cn} from '@/lib/utils'
import {Empty, Group, Round, Row, Screen, Segments, Wait, cap, doing, orb, strip} from './parts'
import {call, poll, run, set, sheet, toast, useApp, type Any} from './store'

const ICON: Record<string, Any> = {user: User, task: CornerDownRight, report: CornerUpLeft, tool: Terminal, fail: CircleAlert, done: Check, chat: MessageCircle, stop: CircleStop, info: Info, reply: MessageCircle}
function Log({v}: Any) {
 // The computer also notes that something came from this phone, right before what it was.
 const list = useMemo(() => v.events.filter((e: Any) => !(e.id === 'You' && /^from [^:]+$/.test(e.text))).reverse(), [v])
 if (!list.length) return <Empty title="Nothing yet" />
 return <ol className="glass grid gap-px rounded-[20px] bg-card px-4 py-2">{list.map((e: Any, k: number) => {
  const Icon = ICON[e.kind] ?? Info, bad = e.kind === 'fail', minute = e.t.slice(0, 5)
  return <li key={v.events.length - k} className="flex gap-3 py-2 text-[15px] leading-[21px]">
   <Icon aria-hidden className={cn('mt-0.5 size-[17px] shrink-0 text-faint', bad && 'text-foreground')} strokeWidth={bad ? 2.25 : 1.75} />
   <p dir="auto" className={cn('line-clamp-3 min-w-0 flex-1 text-left', bad ? 'text-foreground' : 'text-muted-foreground')}><b className="font-medium text-foreground">{e.id}</b> {e.kind === 'tool' ? doing(e.text).text.replace(/^./, c => c.toLowerCase()) : ['reply', 'chat', 'report'].includes(e.kind) ? strip(e.text) : e.text}</p>
   <time className="shrink-0 pt-px text-[13px] text-faint tabular-nums">{minute === list[k - 1]?.t.slice(0, 5) ? '' : minute}</time></li>
 })}</ol>
}
function Pulls({v}: Any) {
 if (!v.repos) return <div className="grid place-items-center pt-24">{orb('searching', 64)}</div>
 if (!v.repos.length) return <Empty title="No repository"><button type="button" className="min-h-11 text-foreground underline underline-offset-4" onClick={() => sheet({kind: 'say', cmd: '/repo ', title: 'Repository', label: 'owner/name', button: 'Set', line: true})}>Set one</button></Empty>
 return v.repos.map((r: Any) => <Group key={r.repo} title={r.repo} note={r.error && cap(r.error)}>
  {r.prs.map((p: Any) => <Row key={p.number} lines title={p.title} sub={`#${p.number}, ${p.text}`} icon={<GitPullRequest className="size-[22px] self-start text-muted-foreground" strokeWidth={1.75} />}
   onClick={async () => {const a = await call('open', {url: `https://github.com/${r.repo}/pull/${p.number}`}); if (!a.ok) toast('Could not open GitHub', true)}}><ArrowUpRight aria-hidden className="size-[18px] shrink-0 text-[#6a6a6a]" /></Row>)}
  {!r.prs.length && <Row title={<span className="text-muted-foreground">{r.error ? 'Nothing to show' : 'No open pull requests'}</span>} />}</Group>)
}
export function Activity() {
 const {views, feed, base} = useApp('views', 'feed', 'base'), v = views[feed]
 return <Screen title="Activity" actions={feed === 'PRs' && <Round label="Refresh" onClick={() => run('/update')}><RefreshCw /></Round>}>
  <Segments label="Show" options={[{id: 'Log', name: 'Log'}, {id: 'PRs', name: 'Pull requests'}]} value={feed} onChange={(f: string) => {set({feed: f}); poll()}} className="mb-5" />
  {v ? feed === 'Log' ? <Log v={v} /> : <Pulls v={v} /> : base && !base.views ? <Empty title="Update Buffet on your computer" /> : <Wait rows={6} />}
 </Screen>
}
