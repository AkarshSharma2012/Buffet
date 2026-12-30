// What agents write: Markdown, never HTML. Names of project files open in the editor.
import {memo, useState, type ReactNode} from 'react'
import Markdown from 'react-markdown'
import gfm from 'remark-gfm'
import {Check, Copy} from 'lucide-react'
import {call, now, openTab} from './store'
const textOf = (n: ReactNode): string => typeof n === 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : (n as any)?.props ? textOf((n as any).props.children) : ''
export function fileIn(text: string): [string, number?] | null {
 if (text.length > 300 || !/[./\\]/.test(text)) return null
 const [, name, line] = /^(.+?)(?::(\d+)(?:[-:]\d+)?)?$/.exec(text.trim()) ?? [], {files, state} = now()
 if (!name) return null
 let path = name.replaceAll('\\', '/').replace(/^\.\//, '')
 const root = state?.project.replaceAll('\\', '/')
 if (root && path.toLowerCase().startsWith(root.toLowerCase() + '/')) path = path.slice(root.length + 1)
 return files.includes(path) ? [path, line ? +line : undefined] : null
}
const Code = ({children}: {children?: ReactNode}) => {
 const text = textOf(children), at = fileIn(text)
 return at ? <button type="button" onClick={() => openTab('file', ...at)} className="inline text-left"><code className="transition-colors hover:bg-track! hover:underline">{text}</code></button> : <code>{children}</code>
}
export function CopyIt({text, className = ''}: {text: string, className?: string}) {
 const [done, setDone] = useState(false)
 return <button type="button" aria-label="Copy" onClick={() => {call('copy', text); setDone(true); setTimeout(() => setDone(false), 1200)}} className={`grid size-7 place-items-center rounded-lg text-faint hover:bg-raised hover:text-ink [&_svg]:size-3.5 ${className}`}>{done ? <Check /> : <Copy />}</button>
}
const Block = ({children}: {children?: ReactNode}) => {
 const name = /language-(\S+)/.exec((children as any)?.props?.className ?? '')?.[1] ?? '', text = textOf(children).replace(/\n$/, '')
 return <figure className="overflow-hidden rounded-xl bg-card"><figcaption className="flex h-8 items-center justify-between pr-1 pl-3.5 text-[12px] text-faint">{name || 'code'}<CopyIt text={text} /></figcaption><pre className="overflow-x-auto px-3.5 pb-3 text-pick"><code>{text}</code></pre></figure>
}
const parts = {code: Code, pre: Block, a: ({href, children}: any) => <a href={href} onClick={e => {e.preventDefault(); const at = fileIn(decodeURI(href ?? '')); at ? openTab('file', ...at) : call('link', href)}}>{children}</a>, img: ({alt}: any) => <span className="text-soft">{alt}</span>}
export const Prose = memo(({text}: {text: string}) => <div className="prose text-pick"><Markdown remarkPlugins={[gfm]} components={parts}>{text}</Markdown></div>)
