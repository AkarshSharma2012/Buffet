// The connected part of Buffet Remote: four tabs, and pages that slide in over them. Pairing is in ../../assets/app.js.
import {memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore, type PointerEvent, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {AnimatePresence, animate, motion, motionValue, MotionConfig, useDragControls, usePresence, useReducedMotion, useTransform} from 'motion/react'
import {CircleAlert} from 'lucide-react'
import {TabBar} from '@/components/motion/tab-bar'
import {Toaster} from '@/components/motion/animated-toast-stack'
import {Activity} from './activity'
import {Agents} from './agents'
import {ChatPage} from './chat'
import {Awake, orb} from './parts'
import {Settings} from './settings'
import {Sheets} from './sheets'
import {night, space, type Place} from './sky'
import {back, close, go, goTab, look, open, poll, s, toast, useApp, type Any, type Page, type Tab} from './store'
import {Tasks} from './tasks'
import {Usage} from './usage'

const TABS = [
 {id: 'agents', label: 'Agents', icon: <path d="M12 3.5c-5 0-9 3.4-9 7.7 0 2.4 1.2 4.5 3.2 5.9L5.4 21l4.2-2.3c.8.2 1.6.2 2.4.2 5 0 9-3.4 9-7.7s-4-7.7-9-7.7Z" />},
 {id: 'tasks', label: 'Tasks', icon: <><circle cx="12" cy="12" r="9" /><path d="m8.2 12.4 2.6 2.6 5-5.4" /></>, solid: <><circle cx="12" cy="12" r="9" /><path d="m8.2 12.4 2.6 2.6 5-5.4" stroke="#000" strokeWidth="2.2" fill="none" /></>},
 {id: 'activity', label: 'Activity', icon: <path d="M3 12h4l3-8 4.5 16 3-8H21" />, solid: <path d="M3 12h4l3-8 4.5 16 3-8H21" fill="none" strokeWidth="2.6" />},
 {id: 'usage', label: 'Usage', icon: <><path d="M5.6 18.4A9 9 0 1 1 18.4 18.4" /><path d="m12 13 3.6-4.4" /></>, solid: <><path d="M5.6 18.4A9 9 0 1 1 18.4 18.4Z" /><path d="m12 13 3.6-4.4" stroke="#000" strokeWidth="2.2" fill="none" /></>}
]
const SCREEN: Record<string, () => ReactNode> = {agents: memo(Agents), tasks: memo(Tasks), activity: memo(Activity), usage: memo(Usage)} as Any

/* Pages slide in from the right, and a finger can pull them back. X[n] is how far the page at level n is out. */
const X = Array.from({length: 5}, () => motionValue(9999)), PUSH = {duration: .46, ease: [.32, .72, 0, 1]} as const
const out = (v: number) => Math.max(0, Math.min(1, v / innerWidth))
// What is under a page moves a little and ends where the page begins. Pages have no colour of their own, because the sky is
// behind all of them. Not done with opacity or clip-path: inside those, glass can't see the sky.
function Under({level, children}: {level: number, children: ReactNode}) {
 const over = X[level + 1], edge = useTransform(over, v => -innerWidth * (1 - out(v))), x = useTransform(over, v => .78 * innerWidth * (1 - out(v))), visibility = useTransform(over, v => v <= 0 ? 'hidden' as const : 'visible' as const)
 const covered = useSyncExternalStore(f => over.on('change', f), () => over.get() <= 0)
 return <motion.div style={{x: edge, visibility}} inert={covered} className="absolute inset-0 overflow-hidden"><motion.div style={{x}} className="absolute inset-0">{children}</motion.div></motion.div>
}
function Layer({level, label, children}: {level: number, label: string, children: ReactNode}) {
 const x = X[level], [here, gone] = usePresence(), calm = useReducedMotion(), slide = calm ? {duration: 0} : PUSH, hand = useDragControls(), page = useRef<HTMLDivElement>(null), rests = useRef(false)
 // The page gets the focus, and what opened it gets it back.
 useEffect(() => {const from = document.activeElement as HTMLElement; page.current.focus({preventScroll: true}); return () => {(from !== document.body && from?.isConnected ? from : document.getElementById(`panel-${s.tab}`))?.focus({preventScroll: true})}}, [])
 // One effect for both ways, so a page that opens while the last one still closes comes in from where that one is.
 useLayoutEffect(() => {
  let on = true
  if (here) x.set(Math.min(x.get(), innerWidth))
  const a = animate(x, here ? 0 : innerWidth, slide)
  a.then(() => {if (!on) return; rests.current = true; if (!here) {x.set(9999); gone()}})
  return () => {on = rests.current = false; a.stop()}
 }, [here])
 // A touch while it still slides must not stop it halfway. Over its last few pixels it slides for longer than anyone would wait.
 const touch = (e: PointerEvent) => {if (here && !rests.current && x.get() < 32) {x.jump(0); rests.current = true} if (rests.current) hand.start(e)}
 return <motion.div ref={page} role="region" aria-label={label} tabIndex={-1} drag="x" dragListener={false} dragControls={hand} onPointerDown={touch} dragDirectionLock dragConstraints={{left: 0, right: 0}} dragElastic={{left: 0, right: 1}} dragMomentum={false} dragTransition={{bounceStiffness: 500, bounceDamping: 45}} style={{x}} onDragEnd={(_, i) => {if (i.offset.x > innerWidth * .33 || i.velocity.x > 500) back()}} className="absolute inset-0 touch-pan-y shadow-[-1px_0_var(--hair)] outline-none">{children}</motion.div>
}
const PageOf = ({page}: {page: Page}) => page.kind === 'settings' ? <Settings /> : <ChatPage id={page.id} />
function App() {
 const {tab, pages, sheets, base, offline} = useApp('tab', 'pages', 'sheets', 'base', 'offline'), stuck = base?.tasks.filter((t: Any) => t.status === 'failed').length, calm = !sheets.length
 const place = (pages.length ? 'page' : tab) as Place, busy = offline ? 0 : base?.agents.filter((a: Any) => a.busy).length ?? 0
 useEffect(() => sky.look(place, busy), [place, busy])
 return <MotionConfig reducedMotion="user"><div className="relative h-full overflow-hidden font-sans text-[16px] leading-normal text-foreground">
  <div inert={!calm} className="contents"><Under level={0}>
   {TABS.map(({id}) => {const Body = SCREEN[id]; return <div key={id} id={`panel-${id}`} role="tabpanel" tabIndex={-1} aria-labelledby={`tab-${id}`} hidden={tab !== id} className="tab absolute inset-0 outline-none"><Awake value={calm && tab === id && !pages.length}><Body /></Awake></div>})}
   <div className="fade pointer-events-none absolute inset-x-0 bottom-0 h-24" />
   <nav className="absolute inset-x-0 bottom-3 mx-auto w-[calc(100%-40px)] max-w-[380px] rounded-full border border-hair glass bg-bar p-[5px]"><TabBar label="Screens" items={TABS.map(t => t.id === 'tasks' && stuck ? {...t, note: `${stuck} failed`} : t)} value={tab} onChange={t => goTab(t as Tab)} /></nav>
  </Under>
  <AnimatePresence>{pages.map((p, k) => <Layer key={k} level={k + 1} label={p.kind === 'settings' ? 'Settings' : p.id === 'Chat' ? 'Team chat' : p.id}><Under level={k + 1}><Awake value={calm && k === pages.length - 1}><PageOf page={p} /></Awake></Under></Layer>)}</AnimatePresence></div>
  <Sheets /></div></MotionConfig>
}

// How much larger than usual the phone draws text. Lengths do not follow it by themselves.
const probe = document.body.appendChild(Object.assign(document.createElement('div'), {textContent: 'M'}))
probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px;line-height:1'
document.documentElement.style.setProperty('--text', String(probe.offsetHeight / 100)); probe.remove()

const root = createRoot(document.getElementById('app')), canvas = document.getElementById('sky') as HTMLCanvasElement, stars = night(canvas), sky = space(canvas)
// Below the buttons at the top, or above a sheet, so it never covers what someone wants to press next.
function Messages() {
 const {sheets} = useApp('sheets'), top = sheets.length ? 6 : 'calc(16px + 44px*var(--text,1))'
 return <Toaster position="top-center" mobileOffset={top} offset={top} className="transition-[top] duration-300 ease-[cubic-bezier(.22,1,.36,1)]" maxVisible={2} hotkey={[]} classNames={{surface: 'h-auto min-h-9 rounded-[20px]! border-[#3a3a3a] bg-[#1c1c1c] px-4 py-2 shadow-lg shadow-black/60', title: 'text-[14px] leading-[19px] [&_.truncate]:whitespace-normal'}} icons={{error: <CircleAlert className="size-[17px]" />, loading: orb('connecting')}} />
}
createRoot(document.getElementById('toasts')).render(<Messages />)
;(window as Any).BuffetUI = {
 open(about: Any, bridge: Any) {const first = !document.getElementById('app').childElementCount; open(about, bridge); if (first) root.render(<App />); stars.run(false); sky.run(true)},
 close() {close(); root.render(null); X.forEach(x => x.set(9999)); sky.run(false); stars.run(true)},
 back, wake: () => {poll(); look()}, toast, go,
 orb: (e: Element, state: string) => createRoot(e).render(orb(state)),
}
