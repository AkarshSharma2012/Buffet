// The phone's own connection, and Buffet's settings on the computer.
import {useEffect, useState} from 'react'
import {ChevronDown, Monitor} from 'lucide-react'
import {Switch} from '@/components/motion/switch'
import {Empty, Group, Row, Screen, Wait, nice} from './parts'
import {back, change, sheet, useApp, type Any} from './store'

export const VERSION = '1.7'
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
export function Settings() {
 const {views, about, offline, base} = useApp('views', 'about', 'offline', 'base'), v = views.Settings, [all, setAll] = useState(false), list: Any[] = v?.settings.filter((o: Any) => HERE(o) && (all || o.changed || FIRST.includes(o.key))) ?? [], groups = [...new Set<string>(list.map(o => o.group))].sort((a, b) => last(a) - last(b))
 return <Screen title="Settings" onBack={back}>
  <Group title="Computer"><Row icon={<Monitor className="size-[22px]" strokeWidth={1.75} />} title={about.computer || 'My computer'} sub={offline ? 'Not connected' : 'Connected'} go onClick={() => sheet({kind: offline === 'refused' ? 'removed' : 'computer'})} /></Group>
  {v ? groups.map(g => <Group key={g} title={g}>{list.filter(o => o.group === g).map(o => o.type === 'switch'
   ? <Row key={o.key} lines title={o.key === 'pool' ? 'Use both plans together' : o.name} sub={o.desc} toggle><Toggle o={o} /></Row>
   : <Row key={o.key} title={o.name} side={<span className={o.changed ? 'text-foreground' : ''}>{nice(o.value)}</span>} go onClick={() => sheet({kind: 'setting', id: o.key})} />)}</Group>) : base && !base.views ? <Empty title="Update Buffet on your computer" /> : <div className="mt-7"><Wait rows={6} /></div>}
  {v && !all && <Group><Row title="All settings" onClick={() => setAll(true)}><ChevronDown aria-hidden className="size-5 text-muted-foreground" /></Row></Group>}
  <p className="pt-8 text-center text-[13px] text-faint">Buffet Remote {VERSION}</p>
 </Screen>
}
