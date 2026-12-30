// The first tab: who is on the team, what everyone does and what they said last.
import {useContext, useEffect, useRef, type ReactNode} from 'react'
import {Plus, Settings2, UsersRound} from 'lucide-react'
import {cn} from '@/lib/utils'
import {Awake, Empty, Face, Failed, Group, Round, Row, Screen, Wait, cap, doing, grown} from './parts'
import {openChat, openSettings, sheet, useApp, type Any} from './store'
import {sun} from './sky'

// The sun sets behind the first card. It flares while agents work and rests when nobody does.
function Sun({busy}: {busy: number}) {
 const active = useContext(Awake), canvas = useRef<HTMLCanvasElement>(null), drawn = useRef<Any>(null)
 useEffect(() => {drawn.current = sun(canvas.current); return () => drawn.current.stop()}, [])
 // Where the title and the line under it end, seen from the left edge of the sky.
 const end = () => {
  const r = document.createRange(), ends = [...canvas.current.parentElement.querySelectorAll('h1, [role=status]')].map(e => {const words = document.createTreeWalker(e, NodeFilter.SHOW_TEXT).nextNode(); if (!words) return 0; r.selectNode(words); return Math.min(r.getBoundingClientRect().right, e.getBoundingClientRect().right)})
  return Math.max(0, ...ends) - canvas.current.getBoundingClientRect().left
 }
 useEffect(() => {drawn.current.run(active, busy, end())})
 return <canvas ref={canvas} aria-hidden className="pointer-events-none absolute -right-4 bottom-0 [image-rendering:pixelated]" />
}
// One line of what was said last, without the marks of Markdown.
export function preview(last = '') {
 const mine = last[0] === '❯', text = last.replace(/^[❯✗■]\s*/, '').replace(/\*\*|__|`/g, '').replace(/^#+ |^[-*] |^> /, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
 return mine && !/^E\d+: /.test(text) ? `You: ${text}` : text
}
function Agent({a, i, deep, unread}: Any) {
 const d = a.busy && doing(i?.text), calm = i?.last ? preview(i.last) : a.model, size = deep ? 32 : 40
 return <Row onClick={() => openChat(a.id)} onHold={() => sheet({kind: 'agent', id: a.id})} className={cn('py-3', a.chief && 'py-4')} inset={`calc(${deep ? 56 : 28}px + ${grown(size)})`}
  icon={<span className={cn(deep && 'ml-7')}><Face a={a} busy={a.busy} state={d?.orb} size={size} /></span>}
  title={<><b className="font-semibold">{a.id}</b>{a.job && <> <span dir="auto" className="text-muted-foreground">{a.job}</span></>}</>}
  sub={d ? d.text : i?.warn ? <Failed>{cap(i.text)}</Failed> : i?.last?.[0] === '✗' ? <Failed>{preview(i.last)}</Failed> : <span className={cn(unread && 'text-foreground')}>{calm}</span>}
  side={a.busy ? <span className="text-[13.5px]">{i?.time?.split(' ')[0]}</span> : unread ? <i aria-label="New" role="img" className="block size-2.5 rounded-full bg-white" /> : null} />
}
export function Agents() {
 const {base, views, read, offline} = useApp('base', 'views', 'read', 'offline'), info = new Map<string, Any>((views.Map?.agents ?? []).map((a: Any) => [a.id, a])), all: Any[] = base?.agents ?? [], chief = all.find(a => a.chief), p = base?.progress, room = base?.room
 const working = all.filter(a => a.busy).length, tops = all.filter(a => !a.chief && !all.some(x => x.id === a.parent))
 const row = (a: Any, deep?: boolean) => {const i = info.get(a.id); return <Agent key={a.id} a={a} i={i} deep={deep} unread={!!i?.last && read[a.id] !== undefined && read[a.id] !== i.last && i.last[0] !== '❯'} />}
 const tree = (list: Any[], deep?: boolean): ReactNode[] => list.flatMap(a => [row(a, deep), ...tree(all.filter(x => x.parent === a.id && x !== a), true)])
 return <Screen title={base?.project ?? 'Buffet'} behind={<Sun busy={offline ? 0 : working} />}
  sub={base && [working ? `${working} working` : 'All quiet', p && p.done < p.total && `${p.done} of ${p.total} done`].filter(Boolean).join(', ')}
  actions={<><Round label="New" onClick={() => sheet({kind: 'new'})}><Plus /></Round><Round label="Settings" onClick={openSettings}><Settings2 /></Round></>}>
  {!base ? <Wait /> : <>
   {(chief || room) && <Group>{chief && row(chief)}
    {room && <Row onClick={() => openChat('Chat')} className="py-4" inset={`calc(28px + ${grown(40)})`} title={<b className="font-semibold">Team chat</b>} icon={<span className="grid shrink-0 place-items-center rounded-full bg-raised" style={{width: grown(40), height: grown(40)}}><UsersRound className="size-5" strokeWidth={1.75} /></span>}
    sub={room.talking ? room.speaker ? `${room.speaker} is writing` : 'Talking' : preview(room.last)} side={read.Chat !== String(room.count) ? <i aria-label="New" role="img" className="block size-2.5 rounded-full bg-white" /> : null} />}</Group>}
   {!!tops.length && <Group title="Team">{tree(tops)}</Group>}
   {!all.length && <Empty title="Every agent is closed"><button type="button" className="min-h-11 text-foreground underline underline-offset-4" onClick={() => sheet({kind: 'pick', title: 'Reopen', cmd: '/open '})}>Reopen one</button></Empty>}
  </>}
 </Screen>
}
