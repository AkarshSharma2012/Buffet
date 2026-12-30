// The phone's own connection, and Buffet's settings on the computer.
import {useEffect, useState} from 'react'
import {ChevronDown, CircleAlert, Monitor} from 'lucide-react'
import {Switch} from '@/components/motion/switch'
import {Act, Empty, Group, Row, Screen, Wait, nice} from './parts'
import {alerts, back, call, change, sheet, toast, useApp, type Any} from './store'

export const VERSION = '1.8'
// What only changes the screen of the computer is left to the computer. The graphs are on this phone too.
const HERE = (o: Any) => o.group !== 'Screen' && !['graphHeight', 'sparks'].includes(o.key), last = (g: string) => Number(g === 'Graphs')
// What people change. The rest comes with "All settings", and what is not as usual always shows.
const FIRST = ['teamDaily', 'agentDaily', 'pool', 'slots', 'newEffort', 'newFolder', 'notify', 'warnAt']
function Toggle({o}: Any) {
 // Shows the change at once. The next answer from the computer has the last word.
 const [mine, setMine] = useState<boolean | null>(null)
 useEffect(() => setMine(null), [o.on])
 return <Switch checked={mine ?? o.on} ariaLabel={o.name} onCheckedChange={(c: boolean) => {setMine(c); change(o.key, {value: c ? 'on' : 'off'}).then(ok => {if (!ok) setMine(null)})}} />
}
// What Android still has to allow, as a person would say it.
export const BLOCKED: Record<string, [string, string]> = {
 notifications: ['Allow notifications', 'Android blocks Buffet’s notifications right now'],
 battery: ['Allow it in the background', 'Or Android cuts the connection while the phone sleeps'],
 screen: ['Allow full-screen calls', 'So a call shows on a locked phone']
}
function Alerts({now, blocked}: Any) {
 const [mine, setMine] = useState<Any>(null), on = mine ?? now ?? {}, flip = (more: Any) => {const next = {calls: !!on.calls, updates: !!on.updates, ...more}; setMine(next); alerts(next.calls, next.updates).then(ok => {setMine(null); if (ok && Object.values(more)[0]) sheet({kind: 'alerts'})})}
 return <Group title="Alerts" note="They also come while the app is closed, and only when nobody used Buffet for a minute.">
  <Row lines title="Calls" sub="When an agent asks you something, fails or is stuck" toggle><Switch checked={!!on.calls} ariaLabel="Calls" onCheckedChange={(calls: boolean) => flip({calls})} /></Row>
  <Row lines title="Updates" sub="A notification when work is done" toggle><Switch checked={!!on.updates} ariaLabel="Updates" onCheckedChange={(updates: boolean) => flip({updates})} /></Row>
  {(on.calls || on.updates) && BLOCKED[blocked] && <Row icon={<CircleAlert className="size-[22px]" strokeWidth={1.75} />} lines title={BLOCKED[blocked][0]} sub={BLOCKED[blocked][1]} go onClick={() => sheet({kind: 'alerts'})} />}
  {on.calls && <Act title="Try a call" run={async () => {const r = await call('ring'); toast(r.error ? 'Your computer can’t be reached' : 'It rings in 10 seconds. You can lock the phone', !!r.error)}} />}
 </Group>
}
export function Settings() {
 const {views, about, offline, base} = useApp('views', 'about', 'offline', 'base'), v = views.Settings, [all, setAll] = useState(false), list: Any[] = v?.settings.filter((o: Any) => HERE(o) && (all || o.changed || FIRST.includes(o.key))) ?? [], groups = [...new Set<string>(list.map(o => o.group))].sort((a, b) => last(a) - last(b))
 return <Screen title="Settings" onBack={back}>
  <Group title="Computer"><Row icon={<Monitor className="size-[22px]" strokeWidth={1.75} />} title={about.computer || 'My computer'} sub={offline ? 'Not connected' : 'Connected'} go onClick={() => sheet({kind: offline === 'refused' ? 'removed' : 'computer'})} /></Group>
  {base?.alerts !== undefined && <Alerts now={base.alerts} blocked={about.blocked} />}
  {v ? groups.map(g => <Group key={g} title={g}>{list.filter(o => o.group === g).map(o => o.type === 'switch'
   ? <Row key={o.key} lines title={o.key === 'pool' ? 'Use both plans together' : o.name} sub={o.desc} toggle><Toggle o={o} /></Row>
   : <Row key={o.key} title={o.name} side={<span className={o.changed ? 'text-foreground' : ''}>{nice(o.value)}</span>} go onClick={() => sheet({kind: 'setting', id: o.key})} />)}</Group>) : base && !base.views ? <Empty title="Update Buffet on your computer" /> : <div className="mt-7"><Wait rows={6} /></div>}
  {v && !all && <Group><Row title="All settings" onClick={() => setAll(true)}><ChevronDown aria-hidden className="size-5 text-muted-foreground" /></Row></Group>}
  <p className="pt-8 text-center text-[13px] text-faint">Buffet Remote {VERSION}</p>
 </Screen>
}
