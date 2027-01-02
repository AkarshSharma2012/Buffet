// Terminals at the bottom. They keep running while the panel is hidden.
import {useEffect, useRef} from 'react'
import {Terminal} from '@xterm/xterm'
import {FitAddon} from '@xterm/addon-fit'
import {WebLinksAddon} from '@xterm/addon-web-links'
import {ChevronDown, Plus, X} from 'lucide-react'
import {cn, Icon, Item, Menu} from './parts'
import {call, early, newTerminal, onTerminal, put, useApp} from './store'
import '@xterm/xterm/css/xterm.css'
const open = new Map<number, {t: Terminal, fit: FitAddon, box: HTMLDivElement}>()
function screen(id: number) {
 let s = open.get(id)
 if (s) return s
 const t = new Terminal({fontFamily: 'Mono, Consolas, monospace', fontSize: 12.5, lineHeight: 1.25, cursorBlink: true, scrollback: 8000, theme: {background: '#000000', foreground: '#e4e4e4', cursor: '#ffffff', selectionBackground: '#4a4a4a', black: '#1a1a1a', brightBlack: '#7a7a7a'}}), fit = new FitAddon(), box = document.createElement('div')
 box.style.height = '100%'; t.loadAddon(fit); t.loadAddon(new WebLinksAddon((_, url) => call('link', url)))
 t.onData(data => call('terminal', 'write', id, data)); t.onResize(({cols, rows}) => call('terminal', 'size', id, cols, rows))
 t.attachCustomKeyEventHandler(e => {
  if (!e.ctrlKey || e.altKey) return true
  // Ctrl C copies when something is selected, and otherwise stops the program as always.
  if (e.code === 'KeyC' && (e.shiftKey || t.hasSelection())) {if (e.type === 'keydown') {call('copy', t.getSelection()); t.clearSelection(); e.preventDefault()} return false}
  if (e.code === 'KeyV') return false
  return !(e.code === 'Backquote' || e.shiftKey && e.code === 'KeyP')
 })
 const had = early.get(id); if (had) t.write(had); early.delete(id)
 const off = onTerminal(id, data => {if (data === null) {off(); t.dispose(); open.delete(id)} else t.write(data)})
 s = {t, fit, box}; open.set(id, s); return s
}
export const TerminalPanel = () => {
 const {terms, term, begin} = useApp(), box = useRef<HTMLDivElement>(null)
 useEffect(() => {
  if (!term || !box.current) return
  const s = screen(term); box.current.replaceChildren(s.box); if (!s.t.element) s.t.open(s.box)
  const size = () => {if (box.current?.clientHeight) try {s.fit.fit()} catch {}}
  size(); s.t.focus(); const o = new ResizeObserver(size); o.observe(box.current); return () => o.disconnect()
 }, [term])
 return <div className="pane flex h-full flex-col bg-black!"><div className="flex h-9 shrink-0 items-center gap-1 px-2">{terms.map(t => <div key={t.id} className={cn('group flex h-7 items-center rounded-lg pr-1 pl-2.5 text-soft', t.id === term && 'bg-raised text-white')}><button type="button" onClick={() => put({term: t.id})}>{t.name}</button><button type="button" aria-label={`Close ${t.name}`} onClick={() => {call('terminal', 'close', t.id)}} className="ml-1 grid size-5 place-items-center rounded-md opacity-0 group-hover:opacity-100 hover:bg-track focus-visible:opacity-100"><X className="size-3" /></button></div>)}
   <Menu button={<button type="button" aria-label="New terminal" className="grid size-7 place-items-center rounded-lg text-soft hover:bg-raised hover:text-ink"><Plus className="size-4" /></button>}><Item onSelect={() => newTerminal()}>Terminal</Item>{begin.tools.map((t: any) => <Item key={t.id} onSelect={() => newTerminal(t.id)}>{t.name}</Item>)}</Menu>
   <span className="flex-1" /><Icon label="Hide" keys="Ctrl `" side="top" onClick={() => put({termOpen: false})}><ChevronDown /></Icon></div>
  <div ref={box} className="min-h-0 flex-1 overflow-hidden" /></div>
}
