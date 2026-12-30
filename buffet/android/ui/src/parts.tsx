// The pieces every screen is made of.
import {createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode} from 'react'
import {motion, useReducedMotion, useScroll, useTransform} from 'motion/react'
import {Check, ChevronLeft, ChevronRight, CircleAlert, Pause} from 'lucide-react'
import {MODE_FRAMES, paintFrame, resolvePreset} from 'thinking-orbs/engine'
import {Button} from '@/components/motion/button/base'
import {Tabs, TabsList, TabsTrigger} from '@/components/motion/tabs'
import {TextShimmer} from '@/components/motion/text-shimmer'
import {cn} from '@/lib/utils'
import {buzz, useApp, type Any} from './store'

export const EASE = [.32, .72, 0, 1] as const
export const cap = (text: string) => text ? text[0].toUpperCase() + text.slice(1) : ''
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
// Names of choices as a person would write them.
export const nice = (text: string) => text === 'xhigh' ? 'Extra high' : cap(text)
// What moves on a screen rests while something else covers it, so the phone stays cool.
export const Awake = createContext(true)
// The shapes come from thinking-orbs. Its own component draws each orb 60 times a second, and four of them kept a phone busy all
// the time. Here one clock turns them all, 15 times a second, and only those that can be seen.
const turning = new Set<() => void>()
let clock = 0
function turn(draw: () => void) {
 turning.add(draw)
 clock ||= window.setInterval(() => {if (!document.hidden) turning.forEach(d => d())}, 1000 / 15)
 return () => {turning.delete(draw); if (!turning.size) {clearInterval(clock); clock = 0}}
}
function Orb({state, size}: {state: Any, size: 20 | 32 | 64}) {
 const awake = useContext(Awake), calm = useReducedMotion(), canvas = useRef<HTMLCanvasElement>(null)
 useEffect(() => {
  const c = canvas.current, sharp = Math.min(2, devicePixelRatio), pen = c.getContext('2d'), {mode, speed, opts} = resolvePreset(state, size)
  c.width = c.height = Math.round(size * sharp); pen.scale(sharp, sharp)
  const draw = (t = performance.now() / 1000 * speed) => {pen.clearRect(0, 0, size, size); paintFrame(pen, MODE_FRAMES[mode](size, t, opts), true)}
  draw(calm ? .6 : undefined)
  if (!awake || calm) return
  let rest: (() => void) | undefined
  const seen = new IntersectionObserver(all => {rest?.(); rest = all.at(-1).isIntersecting ? turn(() => draw()) : undefined})
  seen.observe(c)
  return () => {seen.disconnect(); rest?.()}
 }, [state, size, awake, calm])
 return <canvas ref={canvas} aria-hidden className="block" style={{width: size, height: size}} />
}
export const orb = (state: Any, size: 20 | 32 | 64 = 20) => <Orb state={state} size={size} />
export const Shimmer = ({children}: {children: ReactNode}) => useContext(Awake) ? <TextShimmer className="block min-w-0 truncate">{children}</TextShimmer> : <span className="block min-w-0 truncate">{children}</span>

/* What an agent does, in words and as an orb. Buffet sends the tool's name and what it works on. */
const DOING: Record<string, [string, string]> = {
 read: ['Reading', 'searching'], view: ['Reading', 'searching'], ls: ['Looking in', 'searching'], glob: ['Looking for', 'searching'], grep: ['Searching for', 'searching'], agentgrep: ['Searching for', 'searching'], codesearch: ['Searching for', 'searching'], websearch: ['Searching for', 'searching'], webfetch: ['Opening', 'searching'], browser: ['Browsing', 'searching'],
 write: ['Writing', 'composing'], edit: ['Editing', 'composing'], multiedit: ['Editing', 'composing'], patch: ['Editing', 'composing'], applypatch: ['Editing', 'composing'],
 bash: ['Running', 'solving'], shell: ['Running', 'solving'], exec: ['Running', 'solving'], todo: ['Planning', 'shaping'], todowrite: ['Planning', 'shaping'], subagent: ['Handing out', 'connecting'], task: ['Handing out', 'connecting']
}
const tool = (name: string) => DOING[name.toLowerCase().replace(/[^a-z]/g, '')]
export function doing(text = 'working'): {text: string, orb: string} {
 if (/^(thinking|working)$/.test(text)) return {text: cap(text), orb: 'working'}
 if (text === 'writing') return {text: 'Writing', orb: 'composing'}
 if (/^waiting/.test(text)) return {text: cap(text), orb: 'connecting'}
 if (/is writing$|^talking$|^in team chat$/.test(text)) return {text: text === 'in team chat' ? 'In the team chat' : cap(text), orb: 'listening'}
 const [word, ...rest] = text.split(' '), known = tool(word), what = rest.join(' ')
 return known ? {text: what ? `${known[0]} ${what}` : known[0].replace(/ (for|in|out)$/, ''), orb: known[1]} : {text: cap(text), orb: 'solving'}
}
// "Read 3 files, ran 2 commands" instead of a list of tool names.
const DID: Record<string, [string, string, string]> = {Reading: ['read', 'file', ''], Writing: ['wrote', 'file', ''], Editing: ['edited', 'file', ''], Running: ['ran', 'command', ''], Opening: ['opened', 'page', ''], Browsing: ['opened', 'page', ''], 'Looking in': ['searched', '', ''], 'Looking for': ['searched', '', ''], 'Searching for': ['searched', '', ''], Planning: ['updated the plan', '', ''], 'Handing out': ['handed out', 'task', '']}
export function did(steps: {text: string}[]) {
 const count = new Map<string, number>(), words: Record<string, string> = {}
 for (const {text} of steps) {
  // The Chief works with Buffet's own commands.
  const [verb, thing] = text[0] === '/' ? ['used', 'command'] : DID[tool(text.split(' ')[0])?.[0] ?? ''] ?? ['took', 'step']
  words[verb] = thing; count.set(verb, (count.get(verb) ?? 0) + 1)
 }
 return cap([...count].map(([verb, n]) => words[verb] ? `${verb} ${plural(n, words[verb])}` : n > 1 && verb === 'searched' ? `searched ${n} times` : verb).join(', '))
}

/* Marks */
export const Diamond = ({className}: Any) => <i className={cn('block size-[11px] rotate-45 rounded-[2px] border-2 border-current', className)} />
// Circles with text in them grow with the phone's text size. main.tsx measures it.
export const grown = (size: number) => `calc(${size}px*var(--text,1))`
// The name is always written beside it.
export function Face({a, busy, state, size = 40}: Any) {
 return <span aria-hidden className="grid shrink-0 place-items-center rounded-full bg-raised font-mono font-semibold tracking-tight whitespace-nowrap" style={{width: grown(size), height: grown(size), fontSize: Math.round(size * (a?.id.length > 3 ? .29 : .33))}}>
  {busy ? orb(state, size > 34 ? 32 : 20) : a?.chief ? <Diamond /> : a?.id}
 </span>
}
export function Ring({pct = 0, size = 22, width = 2.5, label, children}: Any) {
 const calm = useReducedMotion(), r = (size - width) / 2, round = 2 * Math.PI * r, full = Math.max(0, Math.min(100, pct)) / 100, side = children ? `min(100%,${grown(size)})` : size
 return <span className="relative grid shrink-0 place-items-center" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} style={{width: side, aspectRatio: 1}}>
  <svg viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90" fill="none" strokeWidth={width}>
   <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" />
   {full > 0 && <motion.circle cx={size / 2} cy={size / 2} r={r} stroke="#fff" strokeLinecap="round" strokeDasharray={round} initial={{strokeDashoffset: round}} animate={{strokeDashoffset: round * (1 - full)}} transition={{duration: calm ? 0 : .9, ease: EASE}} />}
  </svg>
  {children && <span className="absolute">{children}</span>}
 </span>
}
export const Bar = ({pct, label, className}: Any) => <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)} className={cn('h-1 overflow-hidden rounded-full bg-track', className)}>
 <motion.div className="h-full rounded-full bg-white" initial={{width: 0}} animate={{width: `${Math.max(0, Math.min(100, pct))}%`}} transition={{duration: useReducedMotion() ? 0 : .8, ease: EASE}} /></div>
export function Mark({t}: {t: Any}) {
 if (t.status === 'running') return <span aria-hidden className="shrink-0"><Ring pct={Math.max(4, t.pct || 0)} /></span>
 return <span role="img" aria-label={t.status} className={cn('grid size-[22px] shrink-0 place-items-center rounded-full', t.status === 'failed' ? 'bg-white text-black' : t.status === 'done' ? 'bg-track text-foreground' : 'border-[1.5px] border-[#5a5a5a] text-muted-foreground')}>
  {t.status === 'failed' ? <b className="text-[13px] leading-none">!</b> : t.status === 'done' ? <Check className="size-3.5" strokeWidth={3} /> : t.status === 'paused' ? <Pause className="size-2.5" fill="currentColor" /> : null}</span>
}

/* Buttons */
export const Round = ({label, children, onClick, solid, className}: Any) => <button type="button" aria-label={label} onClick={onClick} className={cn('group grid size-11 shrink-0 place-items-center', className)}>
 <span className={cn('grid size-9 place-items-center rounded-full transition-transform duration-200 group-active:scale-90 [&_svg]:size-[19px]', solid ? 'bg-white text-black' : 'bg-card')}>{children}</span></button>
export const Big = ({children, className, ...more}: Any) => <Button ripple className={cn('h-12 w-full rounded-[14px] text-[16px] font-semibold', className)} {...more}>{children}</Button>
export function Segments({options, value, onChange, label, className}: Any) {
 return <Tabs value={value} onValueChange={onChange} variant="segment" className={className}><TabsList aria-label={label} wrapperClassName="w-full" className="grid w-full auto-cols-[minmax(0,1fr)] grid-flow-col rounded-xl bg-card p-1">
  {options.map((o: Any) => <TabsTrigger key={o.id ?? o} value={o.id ?? o} className="h-9 w-full rounded-[8px] px-2 py-0 text-[14px] font-medium after:absolute after:inset-x-0 after:-inset-y-1" indicatorClassName="rounded-[8px]! bg-track!" labelClassName="text-foreground"><span className="min-w-0 truncate">{o.name ?? o}</span></TabsTrigger>)}
 </TabsList></Tabs>
}

/* Lists: rows on a card, a hairline between them */
export const Group = ({title, side, note, children, className}: Any) => <section className={cn('mt-(--gap) first:mt-0', className)}>
 {(title || side) && <div className="flex min-h-5 items-end justify-between gap-3 px-4 pb-2 text-[13.5px] text-muted-foreground"><h2 className="min-w-0 truncate font-medium">{title}</h2>{side}</div>}
 <div className="rows overflow-hidden rounded-2xl bg-card">{children}</div>
 {note && <p className="px-4 pt-2 text-[12.5px] leading-[17px] text-faint">{note}</p>}
</section>
// With `toggle` the whole row works the switch in it.
export function Row({icon, title, sub, side, go, checked, lines, inset, toggle, onClick, onHold, className, children, ...more}: Any) {
 const body = <>{icon}
  <span className="min-w-0 flex-1"><span dir="auto" className={cn('block text-left text-[16px] leading-[21px]', lines ? 'line-clamp-2' : 'truncate')}>{title}</span>{sub && <span dir="auto" className={cn('mt-0.5 block text-left text-[13.5px] leading-[18px] text-muted-foreground', lines ? 'line-clamp-2' : 'truncate')}>{sub}</span>}</span>
  {side != null && side !== '' && <span className={cn('max-w-[55%] shrink-0 truncate text-[15px] text-muted-foreground tabular-nums', lines && sub && 'self-start leading-[21px]')}>{side}</span>}
  {checked && <Check aria-label="Chosen" className="size-5 shrink-0" strokeWidth={2.25} />}
  {go && <ChevronRight aria-hidden className="-mr-1.5 -ml-1 size-[18px] shrink-0 text-[#6a6a6a]" />}{children}</>
 const look = cn('relative flex min-h-[50px] w-full items-center gap-3 px-4 py-2.5 text-left', (onClick || toggle) && 'press', className), style = {'--inset': inset ?? (icon ? '50px' : undefined)} as CSSProperties
 if (toggle) return <label className={look} style={style} {...more}>{body}</label>
 return onClick ? <button type="button" onClick={onClick} onContextMenu={onHold && (e => {e.preventDefault(); buzz('key'); onHold()})} className={look} style={style} {...more}>{body}</button> : <div className={look} style={style} {...more}>{body}</div>
}
// A row that does something at once, and shows that it is on it. `sure` asks for a second tap first.
export function Act({title, sure, run, icon, sub}: Any) {
 const [now, setNow] = useState(''), here = useRef(true), timer = useRef<Any>(null), asked = useRef(0), ended = useRef(0)
 useEffect(() => {here.current = true; return () => {here.current = false; clearTimeout(timer.current)}}, [])
 return <Row icon={icon} lines={now === 'ask'} title={now === 'ask' ? sure : title} sub={sub} disabled={now === 'wait'} aria-live="polite" side={now === 'wait' ? orb('working') : now === 'ask' ? 'Tap again' : null} className={cn(now === 'ask' && 'bg-white text-black [&_*]:text-black!')} onClick={async () => {
  // The second tap of a quick double one is not a yes.
  if (now === 'ask' && performance.now() - asked.current < 700 || performance.now() - ended.current < 500) return
  clearTimeout(timer.current)
  if (sure && now !== 'ask') {setNow('ask'); asked.current = performance.now(); buzz('key'); timer.current = setTimeout(() => setNow(''), 4000); return}
  setNow('wait'); await run(); ended.current = performance.now(); if (here.current) setNow('')
 }} />
}
// Without the marks of Markdown, for one line of an answer.
export const strip = (text: string) => text.replace(/\*\*|`/g, '').replace(/(^|\s)(#{1,6}|[-*>]) (?=\S)/g, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
export const Empty = ({title, children}: Any) => <div className="px-8 pt-24 text-center"><p className="text-[17px] font-semibold">{title}</p>{children && <div className="mt-1.5 text-[15px] text-muted-foreground">{children}</div>}</div>
export const Wait = ({rows = 4}: {rows?: number}) => <div aria-label="Loading" className="rows overflow-hidden rounded-2xl bg-card">{Array.from({length: rows}, (_, k) => <div key={k} className="flex h-[66px] items-center gap-3 px-4" style={{'--inset': '68px'} as CSSProperties}><i className="size-10 rounded-full bg-raised" /><span className="grid flex-1 gap-2"><i className="h-3 w-1/3 animate-pulse rounded-full bg-raised" /><i className="h-2.5 w-2/3 animate-pulse rounded-full bg-raised" /></span></div>)}</div>

// Takes the place of the line under a title for as long as the computer is out of reach.
export const Reconnecting = () => <Shimmer>Reconnecting</Shimmer>

/* A screen with a big title that moves into the bar when you scroll. `behind` is drawn between the title and the page. */
export function Screen({title, sub, actions, behind, onBack, children}: Any) {
 const {offline} = useApp('offline'), box = useRef<HTMLElement>(null), {scrollY} = useScroll({container: box}), small = useTransform(scrollY, [34, 54], [0, 1]), big = useTransform(scrollY, [0, 46], [1, 0])
 return <div className="absolute inset-0 bg-black">
  <header className="pointer-events-none absolute inset-x-0 top-0 z-10 h-12">
   <motion.div style={{opacity: small}} className="absolute inset-0 grid place-items-center border-b border-hair bg-black px-24"><b aria-hidden className="max-w-full truncate text-[16px] font-semibold">{offline ? <Reconnecting /> : title}</b></motion.div>
   {onBack && <Back onClick={onBack} />}
   <div className="pointer-events-auto absolute top-0.5 right-1.5 flex">{actions}</div>
  </header>
  <main ref={box} className="absolute inset-0 touch-pan-y overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-28">
   <div className="relative">
    {behind}
    <motion.div style={{opacity: big}} className="relative pt-[52px] pb-5">
     <h1 dir="auto" className="truncate text-left text-[32px] leading-[38px] font-bold tracking-[-.03em]" style={behind && {maxWidth: 'min(100%, 62% * var(--text))'}}>{title}</h1>
     {(sub != null || offline) && <p role="status" className="mt-1 min-h-[21px] truncate text-[15px] leading-[21px] text-muted-foreground">{offline ? <Reconnecting /> : sub}</p>}
    </motion.div>
   </div>
   <div className={cn('transition-opacity duration-500', offline && !onBack && 'opacity-50')}>{children}</div>
  </main>
 </div>
}
export const Back = ({onClick, className}: Any) => <button type="button" aria-label="Back" onClick={onClick} className={cn('pointer-events-auto absolute top-0.5 left-1 grid size-11 place-items-center transition-transform active:scale-90', className)}><ChevronLeft className="size-7" strokeWidth={2} /></button>
export const Failed = ({children}: Any) => <span className="flex items-center gap-1.5 text-foreground"><CircleAlert className="size-4 shrink-0" /><span className="truncate">{children}</span></span>

// Follows the height of what is inside, so a sheet grows and shrinks smoothly.
export function Grow({children}: {children: ReactNode}) {
 const inner = useRef<HTMLDivElement>(null), [height, setHeight] = useState<number | 'auto'>('auto')
 useLayoutEffect(() => {const o = new ResizeObserver(() => {if (inner.current) setHeight(inner.current.offsetHeight)}); o.observe(inner.current); return () => o.disconnect()}, [])
 return <motion.div animate={{height}} transition={{duration: .38, ease: EASE}} className="relative"><div ref={inner} className="relative">{children}</div></motion.div>
}
export function Field({value, onChange, area, label, className, ...more}: Any) {
 const look = cn('w-full rounded-[14px] bg-card px-4 text-[16px] text-foreground outline-none placeholder:text-faint', className)
 return area ? <textarea aria-label={label} value={value} onChange={e => onChange(e.target.value)} rows={4} className={cn(look, 'resize-none py-3 leading-[22px]')} {...more} />
  : <input aria-label={label} value={value} onChange={e => onChange(e.target.value)} autoComplete="off" className={cn(look, 'h-12')} {...more} />
}
