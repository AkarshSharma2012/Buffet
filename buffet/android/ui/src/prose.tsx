// What agents write, as text only and never as HTML: a small Markdown for headings, lists, tables and code.
import {memo, type ReactNode} from 'react'
import {CopyButton} from '@/components/motion/copy-button'

const inline = (text: string): ReactNode[] => text.split(/(```[^`\n]+```|`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s]+\))/).map((p, k) =>
 /^`.+`$/.test(p) ? <code key={k} className="rounded-[5px] bg-raised px-[5px] py-px font-mono text-[.86em]">{p.replace(/^`+|`+$/g, '')}</code>
  : /^\*\*.+\*\*$/.test(p) ? <strong key={k} className="font-semibold">{p.slice(2, -2)}</strong>
  : /^\[.+\)$/.test(p) ? <span key={k} className="underline decoration-[#6a6a6a] underline-offset-4">{p.slice(1, p.indexOf(']('))}</span> : p)
// A finger that scrolls a wide block sideways must not move the page. On a block that fits it may.
function still(e: HTMLElement) {
 const wide = () => e.scrollWidth > e.clientWidth, size = new ResizeObserver(() => {e.style.touchAction = wide() ? '' : 'pan-y'}), down = (x: Event) => {if (wide()) x.stopPropagation()}
 e.addEventListener('pointerdown', down); size.observe(e)
 return () => {e.removeEventListener('pointerdown', down); size.disconnect()}
}
const Code = ({name, text}: {name: string, text: string}) => <figure className="my-1 overflow-hidden rounded-xl bg-card">
 <figcaption className="flex h-11 items-center justify-between pl-3.5 text-[12.5px] text-faint">{name || 'code'}<CopyButton value={text} className="size-11 min-h-0 border-0 bg-transparent p-0 text-muted-foreground [&_svg]:size-4" /></figcaption>
 <pre ref={still} className="overflow-x-auto overscroll-x-contain px-3.5 pb-3.5 font-mono text-[12.5px] leading-[1.6]">{text}</pre></figure>
// The line under a table's head. One simple pattern, because a cleverer one can take seconds on a long line.
const ruled = (l = '') => /^[\s:|-]+$/.test(l) && l.includes('|') && l.includes('-')
const cells = (row: string) => row.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())

function blocks(text: string) {
 const out: ReactNode[] = [], lines = text.split('\n')
 let para: string[] = [], key = 0
 const flush = () => {if (para.length) out.push(<p key={key++} dir="auto">{inline(para.join('\n'))}</p>); para = []}
 for (let k = 0; k < lines.length; k++) {
  const l = lines[k], head = /^#{1,6} +(.+)$/.exec(l), item = /^(\s*)([-*•]|\d+[.)]) +(.*)$/.exec(l)
  if (!l.trim()) flush()
  else if (head) {flush(); out.push(<h3 key={key++} dir="auto" className="mt-2.5 text-[17px] font-semibold tracking-[-.01em]">{inline(head[1].replace(/ #+$/, ''))}</h3>)}
  else if (/^\s*([-*_])\1{2,}\s*$/.test(l)) {flush(); out.push(<hr key={key++} className="my-4 border-hair" />)}
  else if (item) {
   flush()
   const list: {deep: number, mark: string, text: string}[] = []
   for (; k < lines.length; k++) {
    const m = /^(\s*)([-*•]|\d+[.)]) +(.*)$/.exec(lines[k])
    if (m) list.push({deep: Math.min(3, Math.floor(m[1].replace(/\t/g, '  ').length / 2)), mark: /\d/.test(m[2]) ? m[2].replace(')', '.') : '', text: m[3]})
    else if (/^\s+\S/.test(lines[k]) && list.length) list.at(-1).text += `\n${lines[k].trim()}`
    else break
   }
   k--
   out.push(<ul key={key++} className="grid grid-cols-1 gap-1.5">{list.map((i, n) => <li key={n} dir="auto" className="flex gap-2.5" style={{marginInlineStart: i.deep * 18}}><span aria-hidden className="shrink-0 text-muted-foreground tabular-nums">{i.mark || '•'}</span><span className="min-w-0 flex-1">{inline(i.text.replace(/^\[ \] /, '☐ ').replace(/^\[x\] /i, '☑ '))}</span></li>)}</ul>)
  }
  else if (l.trim().startsWith('|') && ruled(lines[k + 1])) {
   flush()
   const rows: string[][] = [cells(l)]
   for (k += 2; k < lines.length && lines[k].trim().startsWith('|'); k++) rows.push(cells(lines[k]))
   k--
   out.push(<div key={key++} ref={still} className="my-1 overflow-x-auto overscroll-x-contain rounded-xl bg-card"><table className="min-w-full text-left text-[14px]"><thead><tr>{rows[0].map((c, n) => <th key={n} className="px-3.5 py-2.5 font-medium whitespace-nowrap text-muted-foreground">{inline(c)}</th>)}</tr></thead>
    <tbody>{rows.slice(1).map((r, n) => <tr key={n} className="border-t border-hair">{r.map((c, m) => <td key={m} dir="auto" className="max-w-64 break-words px-3.5 py-2.5 align-top">{inline(c)}</td>)}</tr>)}</tbody></table></div>)
  }
  else if (/^\s*> ?/.test(l)) {flush(); const q = []; for (; k < lines.length && /^\s*> ?/.test(lines[k]); k++) q.push(lines[k].replace(/^\s*> ?/, '')); k--; out.push(<blockquote key={key++} dir="auto" className="border-s-2 border-[#4a4a4a] ps-3 text-muted-foreground">{inline(q.join('\n'))}</blockquote>)}
  else para.push(l)
 }
 flush()
 return out
}
export const Prose = memo(({text}: {text: string}) => {
 // An answer that is still being written may have a block without its end.
 const parts = text.split(/^[ \t]*```([^\n`]*)(?:\n|$)/m)
 return <div className="grid grid-cols-1 min-w-0 gap-3 text-[16px] [&>:first-child>h3]:mt-0 leading-[1.5] whitespace-pre-wrap [&>*]:min-w-0">{parts.map((p, k) => k % 2 ? null : k % 4 === 2 ? <Code key={k} name={parts[k - 1].trim()} text={p.replace(/\n$/, '')} /> : p.trim() ? blocks(p.replace(/^\n+|\n+$/g, '')).map((b, n) => <div key={`${k}.${n}`} className="contents">{b}</div>) : null)}</div>
})
