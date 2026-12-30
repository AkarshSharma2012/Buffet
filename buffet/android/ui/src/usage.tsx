// How much is left, and one graph at a time.
import {useMemo} from 'react'
import {ChevronDown, RefreshCw} from 'lucide-react'
import {AnimatedNumber} from '@/components/motion/animated-number'
import {Switch} from '@/components/motion/switch'
import {EvilBarChart} from '@/registry/charts/recharts-bar-chart'
import {cn} from '@/lib/utils'
import {Bar, Empty, Group, Ring, Round, Row, Screen, Segments, Wait, cap, plural} from './parts'
import {poll, run, set, sheet, useApp, type Any} from './store'

const Pct = ({n, className}: Any) => <AnimatedNumber value={n} duration={.8} startOnView={false} format={v => `${Math.round(v)}%`} className={className} />
const Plan = ({p}: Any) => <div className="flex flex-col items-center rounded-2xl bg-card px-3 pt-5 pb-4 text-center">
 <Ring pct={p.left ?? 0} size={92} width={8} label={`${p.name}, ${p.left ?? 0}% left`}><span className="font-semibold tracking-tight tabular-nums" style={{fontSize: 'calc(22px / max(1, var(--text, 1) * .7))'}}>{p.left == null ? '–' : <Pct n={p.left} />}</span></Ring>
 <p className="mt-3 text-[16px] font-semibold">{p.name}</p>
 <p className="text-[13px] leading-[18px] text-muted-foreground">{p.left == null ? 'No usage reported' : p.resets ? `Resets in ${p.resets}` : cap(p.window)}</p>
 {/* Only when it will not last until then. */ /^(used|lasts)/.test(p.pace) && <p className="text-[13px] leading-[18px]">{cap(p.pace)}</p>}
</div>
const GREY = {light: ['#9b9b9b'], dark: ['#9b9b9b']} as Any
const Pick = ({children, label, onClick, className}: Any) => <button type="button" aria-label={label} onClick={onClick} className={cn('flex min-h-11 min-w-0 items-center gap-1 text-left transition-opacity active:opacity-60', className)}>{children}<ChevronDown className="size-4 shrink-0 text-muted-foreground" /></button>
function Graph({v}: Any) {
 const {chart, range, only} = useApp('chart', 'range', 'only'), c = v.charts.find((x: Any) => x.name === chart) ?? v.charts.find((x: Any) => /^Tokens out/.test(x.name)) ?? v.charts[0], stale = (range && range !== v.range) || only !== v.only
 const step = v.span / (c?.values.length || 1), ago = (k: number) => {const m = Math.round((c.values.length - 1 - k) * step / 60000); return m < 1 ? 'Now' : m < 60 ? `${m} min ago` : `${Math.round(m / 6) / 10} h ago`}
 const data = useMemo(() => c?.values.map((n: number, k: number) => ({when: ago(k), n})) ?? [], [JSON.stringify(c?.values), v.span])
 if (!c) return <p className="px-4 py-6 text-center text-[15px] text-muted-foreground">Every graph is off. Settings has them</p>
 const peak = Math.max(...c.values), empty = !peak && !c.top
 return <div className={cn('px-4 pt-1.5 pb-4 transition-opacity duration-200', stale && 'opacity-40')}>
  <div className="flex justify-between gap-4"><Pick label={`Graph: ${c.name}`} onClick={() => sheet({kind: 'chart', charts: v.charts.map((x: Any) => x.name), now: c.name})}><b className="truncate text-[16px] font-semibold">{c.name}</b></Pick>
   <Pick label={`Agent: ${v.only || 'Everyone'}`} onClick={() => sheet({kind: 'who'})} className="shrink-0"><span className="text-[15px] text-muted-foreground">{v.only || 'Everyone'}</span></Pick></div>
  <p className="pointer-events-none -mt-1 text-[14px] text-muted-foreground">{empty ? 'Nothing yet' : <>{c.top ? '' : <><b className="font-semibold text-foreground tabular-nums">{peak >= 1000 ? `${Math.round(peak / 100) / 10}k` : Math.round(peak * 10) / 10}{c.unit}</b> at the peak, </>}{c.note}</>}</p>
  {c.limit && <p className="text-[13px] text-faint">{c.limit}</p>}
  <div className="mt-4 h-36 border-b border-[#4a4a4a]"><EvilBarChart key={c.name} data={data} config={{n: {label: c.name, colors: GREY}} as Any} xDataKey="when" animationType="none" barRadius={2} barCategoryGap={1} className="aspect-auto h-full w-full" chartProps={{margin: {top: 4, right: 0, bottom: 0, left: 0}}}>
   <EvilBarChart.YAxis hide domain={[0, c.top || 'auto']} /><EvilBarChart.Tooltip /><EvilBarChart.Bar dataKey="n" variant="default" /></EvilBarChart></div>
  <div className="flex justify-between pt-1.5 pb-4 text-[12.5px] text-faint"><span>{ago(0)}</span><span>Now</span></div>
  <Segments label="How far back" options={v.ranges.map((r: string) => ({id: r, name: r}))} value={range ?? v.range} onChange={(r: string) => {set({range: r}); poll()}} className="[--card:#0e0e0e]" />
 </div>
}
export function Usage() {
 const {views, base} = useApp('views', 'base'), v = views.Usage, g = views.Graphs
 return <Screen title="Usage" sub={v?.all?.left ? `About ${v.all.left} of work left` : 'What your plans have left'} actions={<Round label="Refresh" onClick={() => run('/update')}><RefreshCw /></Round>}>
  {!v ? base && !base.views ? <Empty title="Update Buffet on your computer" /> : <Wait /> : <>
   <div className={cn('grid gap-3', v.plans.length > 1 && 'grid-cols-2')}>{v.plans.map((p: Any) => <Plan key={p.name} p={p} />)}</div>
   <Group title="Over time">{g ? <Graph v={g} /> : <div className="h-72" />}</Group>
   <Group title="Today">{v.agents.map((a: Any) => <Row key={a.id} title={<><b className="font-semibold">{a.id}</b><span className="text-muted-foreground"> {plural(a.tasks, 'task')}, {a.time}</span></>} sub={a.pct != null ? <span className="block pt-1.5"><Bar pct={a.pct} label={`${a.id}'s limit`} /><span className="block truncate pt-1.5">{a.pct}% of {a.cap}</span></span> : null} go onClick={() => sheet({kind: 'limit', id: a.id, now: a.cap, used: `${a.in} in, ${a.out} out`})} />)}
    {!v.agents.length && <Row title={<span className="text-muted-foreground">No work yet today</span>} />}</Group>
   <Group note="When one plan runs low, work moves to the other."><Row title="Use both plans together" toggle><Switch checked={v.pool} ariaLabel="Use both plans together" onCheckedChange={(on: boolean) => run(`/pool ${on ? 'on' : 'off'}`)} /></Row></Group>
   {!!v.keys.length && <Group title="API keys">{v.keys.map((k: string) => <Row key={k} title={k} side="Ready" />)}</Group>}
  </>}
 </Screen>
}
