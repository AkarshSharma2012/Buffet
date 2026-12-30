// Tab bar from ui-lab by xevrion (https://21st.dev/@xevrion/components/xevrion-tab-bar), MIT, see LICENSE-xevrion.
// Changed for Buffet: a tab can have its own drawing for when it is chosen, and a dot when something needs you.
"use client"

import { useId, useRef, useSyncExternalStore, type ReactNode } from "react"
import { AnimatePresence, LayoutGroup, motion } from "motion/react"
import { cn } from "@/lib/utils"

const query = "(prefers-reduced-motion: reduce)"

function subscribe(onChange: () => void) {
  const media = window.matchMedia(query)
  media.addEventListener("change", onChange)
  return () => media.removeEventListener("change", onChange)
}

function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}

export type TabBarItem = {
  id: string
  label: string
  /** Drawn as an outline while the tab is idle. */
  icon: ReactNode
  /** Drawn filled while it is active. Defaults to `icon`. */
  solid?: ReactNode
  /** A dot for something that needs a look, with words for screen readers. */
  note?: string
}

const EASE_OUT = [0.23, 1, 0.32, 1] as const
const SLIDE = { type: "spring", visualDuration: 0.3, bounce: 0 } as const
const INSTANT = { duration: 0 } as const
const LABEL_IN = { duration: 0.2, delay: 0.05, ease: EASE_OUT }
const LABEL_OUT = { duration: 0.1, ease: EASE_OUT }

export function TabBar({
  items,
  value,
  onChange,
  label,
  className,
}: {
  items: readonly TabBarItem[]
  value: string
  onChange: (id: string) => void
  label: string
  className?: string
}) {
  const reduce = useReducedMotion()
  const idBase = useId()
  const refs = useRef(new Map<string, HTMLButtonElement>())
  const index = Math.max(
    items.findIndex((t) => t.id === value),
    0,
  )
  const layout = reduce ? INSTANT : SLIDE

  return (
    <LayoutGroup id={idBase}>
      <div
        role="tablist"
        aria-label={label}
        className={cn("flex items-center justify-between", className)}
        onKeyDown={(e) => {
          const target = {
            ArrowRight: index + 1,
            ArrowLeft: index - 1,
            Home: 0,
            End: items.length - 1,
          }[e.key]
          if (target === undefined) return
          e.preventDefault()
          const next = items[(target + items.length) % items.length].id
          onChange(next)
          refs.current.get(next)?.focus()
        }}
      >
        {items.map((item) => {
          const active = item.id === items[index].id
          return (
            <motion.button
              key={item.id}
              ref={(el) => {
                if (el) refs.current.set(item.id, el)
                else refs.current.delete(item.id)
              }}
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-selected={active}
              aria-controls={`panel-${item.id}`}
              aria-label={item.note ? `${item.label}, ${item.note}` : item.label}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(item.id)}
              layout
              layoutDependency={value}
              transition={{ layout }}
              style={{ borderRadius: 24 }}
              className={cn(
                "group relative flex h-12 min-w-12 touch-manipulation items-center justify-center overflow-hidden px-3.5 outline-hidden select-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-foreground",
                active ? "text-foreground" : "text-muted-foreground",
                "transition-[color] duration-150 ease-out",
              )}
            >
              {active && (
                <motion.span
                  layoutId="pill"
                  aria-hidden
                  className="absolute inset-0 bg-foreground/[0.11]"
                  style={{ borderRadius: 24 }}
                  transition={{ layout }}
                />
              )}
              <motion.span layout="position" layoutDependency={value} transition={{ layout }} className="relative flex">
                <span className="relative flex items-center gap-2 transition-[scale] duration-150 ease-out group-active:scale-[0.94] motion-reduce:transition-none">
                  <Icon active={active} solid={item.solid}>
                    {item.icon}
                  </Icon>
                  <AnimatePresence initial={false} mode="popLayout">
                    {active && (
                      <motion.span
                        key="label"
                        aria-hidden
                        initial={{ opacity: 0, filter: reduce ? "blur(0px)" : "blur(4px)" }}
                        animate={{ opacity: 1, filter: "blur(0px)", transition: LABEL_IN }}
                        exit={{ opacity: 0, filter: "blur(0px)", transition: LABEL_OUT }}
                        className="pr-1 text-[15px] font-medium whitespace-nowrap"
                      >
                        {item.label}
                      </motion.span>
                    )}
                  </AnimatePresence>
                </span>
                {item.note && !active && (
                  <span aria-hidden className="absolute -top-0.5 -right-1 size-2 rounded-full bg-foreground" />
                )}
              </motion.span>
            </motion.button>
          )
        })}
      </div>
    </LayoutGroup>
  )
}

function Icon({ active, solid, children }: { active: boolean; solid?: ReactNode; children: ReactNode }) {
  return (
    <span className="grid size-6 shrink-0" aria-hidden>
      <svg
        viewBox="0 0 24 24"
        className={cn(
          "col-start-1 row-start-1 size-6 transition-opacity duration-150",
          active && solid && "opacity-0",
        )}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
      <svg
        viewBox="0 0 24 24"
        className={cn(
          "col-start-1 row-start-1 size-6 transition-[clip-path,opacity] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:[clip-path:none]",
          active
            ? "[clip-path:circle(75%_at_50%_55%)] opacity-100 duration-200"
            : "[clip-path:circle(0%_at_50%_55%)] opacity-0 duration-150",
        )}
        fill="currentColor"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {solid ?? children}
      </svg>
    </span>
  )
}
