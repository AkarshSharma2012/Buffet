// The pieces every screen is made of.
import type {ComponentProps, ReactNode} from 'react'
import {DropdownMenu, Tooltip} from 'radix-ui'
import {Check} from 'lucide-react'
import {clsx, type ClassValue} from 'clsx'
import {twMerge} from 'tailwind-merge'
import type {Agent} from './store'
export const cn = (...c: ClassValue[]) => twMerge(clsx(c))
export const cap = (t: string) => t ? t[0].toUpperCase() + t.slice(1) : ''
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
export const nice = (t: string) => t === 'xhigh' ? 'Extra high' : cap(t)
export const Mark = ({className}: {className?: string}) => <svg viewBox="0 0 26 26" className={className} aria-hidden><path fill="#fff" d="m13 0 13 13-13 13L0 13Z" /><path fill="#000" d="m13 8 5 5-5 5-5-5Z" /></svg>
export const Tip = ({text, keys, children, side = 'bottom'}: {text: string, keys?: string, children: ReactNode, side?: 'top' | 'bottom' | 'left' | 'right'}) => <Tooltip.Root>
 <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
 <Tooltip.Portal><Tooltip.Content side={side} sideOffset={6} className="z-50 flex items-center gap-2 rounded-lg border border-line bg-pop px-2.5 py-1.5 text-[12.5px]">{text}{keys && <Keys>{keys}</Keys>}</Tooltip.Content></Tooltip.Portal></Tooltip.Root>
export const Keys = ({children}: {children: string}) => <kbd className="font-sans text-[11.5px] text-faint">{children}</kbd>
export const Icon = ({label, keys, className, side, ...rest}: ComponentProps<'button'> & {label: string, keys?: string, side?: 'top' | 'bottom' | 'left' | 'right'}) => <Tip text={label} keys={keys} side={side}>
 <button type="button" aria-label={label} className={cn('nodrag grid size-7 shrink-0 place-items-center rounded-lg text-soft transition-colors hover:bg-raised hover:text-ink disabled:pointer-events-none disabled:opacity-35 data-[on=true]:bg-raised data-[on=true]:text-white [&_svg]:size-4', className)} {...rest} /></Tip>
export const Button = ({strong, className, ...rest}: ComponentProps<'button'> & {strong?: boolean}) => <button type="button" className={cn('inline-flex h-8 shrink-0 items-center justify-center gap-2 rounded-lg px-3 font-medium transition-[background-color,transform,opacity] active:scale-[.97] disabled:pointer-events-none disabled:opacity-35 [&_svg]:size-4', strong ? 'bg-white text-black hover:bg-white/85' : 'bg-raised hover:bg-track', className)} {...rest} />
export const Field = ({className, ...rest}: ComponentProps<'input'>) => <input spellCheck={false} className={cn('h-8 w-full min-w-0 rounded-lg border border-transparent bg-card px-2.5 outline-none transition-colors placeholder:text-faint focus:border-track', className)} {...rest} />
export const Bar = ({pct, className}: {pct: number, className?: string}) => <div className={cn('h-1 overflow-hidden rounded-full bg-raised', className)}><div className="h-full rounded-full bg-white transition-[width] duration-700 ease-out" style={{width: `${Math.max(0, Math.min(100, pct))}%`}} /></div>
export const Empty = ({icon, title, text, children}: {icon?: ReactNode, title: string, text?: string, children?: ReactNode}) => <div className="ink m-auto flex max-w-80 flex-col items-center gap-2 p-8 text-center [&>svg]:mb-1 [&>svg]:size-6 [&>svg]:text-faint">{icon}<p className="text-[15px] font-medium">{title}</p>{text && <p className="text-soft">{text}</p>}{children && <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div>}</div>
// White and beating while an agent works, a ring while it rests, crossed out when something is wrong.
export const Dot = ({a}: {a?: Pick<Agent, 'busy' | 'failed' | 'waiting' | 'quota'>}) => <span aria-hidden className={cn('size-2 shrink-0 rounded-full', a?.busy ? 'animate-[beat_1.6s_ease-in-out_infinite] bg-white' : a?.failed || a?.quota === 0 ? 'rotate-45 rounded-none border-[1.5px] border-white' : a?.waiting ? 'bg-soft' : 'border-[1.5px] border-[#5c5c5c]')} />

/* Menus */
const panel = 'pop-in z-50 max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] min-w-48 overflow-y-auto rounded-xl border border-line bg-pop p-1'
const item = 'flex min-h-8 items-center gap-2.5 rounded-lg px-2.5 py-1 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-raised [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-soft'
export const Menu = ({button, children, align = 'start', side}: {button: ReactNode, children: ReactNode, align?: 'start' | 'end' | 'center', side?: 'top' | 'bottom'}) => <DropdownMenu.Root modal={false}><DropdownMenu.Trigger asChild>{button}</DropdownMenu.Trigger>
 <DropdownMenu.Portal><DropdownMenu.Content align={align} side={side} sideOffset={6} collisionPadding={8} className={panel}>{children}</DropdownMenu.Content></DropdownMenu.Portal></DropdownMenu.Root>
export const Item = ({icon, children, note, keys, on, ...rest}: {icon?: ReactNode, children: ReactNode, note?: string, keys?: string, on?: boolean, onSelect?: (e: Event) => void, disabled?: boolean}) => <DropdownMenu.Item className={item} {...rest}>{icon}<span className="min-w-0 flex-1"><span className="block truncate">{children}</span>{note && <span className="block truncate text-[12px] text-faint">{note}</span>}</span>{keys && <Keys>{keys}</Keys>}{on && <Check className="text-white!" />}</DropdownMenu.Item>
export const Line = () => <DropdownMenu.Separator className="mx-2.5 my-1 h-px bg-line" />
export const Head = ({children}: {children: ReactNode}) => <DropdownMenu.Label className="px-2.5 pt-2 pb-1 text-[12px] text-faint">{children}</DropdownMenu.Label>
