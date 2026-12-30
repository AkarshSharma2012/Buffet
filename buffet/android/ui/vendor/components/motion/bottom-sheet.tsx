"use client";

import {
  AnimatePresence,
  motion,
  type PanInfo,
  useDragControls,
  useReducedMotion,
} from "motion/react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EASE_DRAWER } from "@/lib/ease";
import { useFocusTrap } from "@/lib/hooks/use-focus-trap";
import { useOnOpen } from "@/lib/hooks/use-on-open";
import { useMessages } from "@/lib/i18n";
import { PresenceGate } from "@/lib/presence-gate";
import { useScrollLock } from "@/lib/scroll-lock";
import { TOUCH_GESTURE_CONTENT_CLASS } from "@/lib/touch";
import { cn } from "@/lib/utils";

// Vaul-style glide: a long, fully-damped tween reads smoother than a spring on
// open - no settle/overshoot, just one clean decel. Same curve drives the
// backdrop fade so the surface and scrim move as one.
const DRAWER = { duration: 0.5, ease: EASE_DRAWER } as const;

/** English defaults. Override per instance with `labels`, or app-wide with `LocaleProvider`. */
export const bottomSheetMessages = {
  label: "Bottom sheet",
  close: "Close bottom sheet",
};

export type BottomSheetMessages = typeof bottomSheetMessages;

export interface BottomSheetProps {
  /** Whether the sheet is open. */
  open: boolean;
  /** Called with false when the sheet is dismissed by drag, backdrop or Escape. */
  onOpenChange: (open: boolean) => void;
  /** Heights (0-1 = fraction of viewport, or "auto"). First entry is default. */
  snapPoints?: (number | "auto")[];
  /** Index into `snapPoints` the sheet opens at. Default: 0 */
  defaultSnap?: number;
  /** Heading at the top of the sheet, also its accessible name. */
  title?: string;
  /** Text under the title, also its accessible description. */
  description?: string;
  /** Drawn above the content. The sheet can be dragged by it, also when nothing is given. */
  header?: ReactNode;
  /** Accessible name when there is no `title`. */
  label?: string;
  children?: ReactNode;
  /** Classes merged onto the sheet panel. */
  className?: string;
  /** Min drag distance (px) past current snap to dismiss. */
  dismissThreshold?: number;
  /** Override any built-in string. */
  labels?: Partial<BottomSheetMessages>;
}

export function BottomSheet({
  open,
  onOpenChange,
  snapPoints = [0.5, 0.92],
  defaultSnap = 0,
  title,
  description,
  header,
  label,
  children,
  className,
  dismissThreshold = 90,
  labels,
}: BottomSheetProps) {
  const t = useMessages("bottomSheet", bottomSheetMessages, labels);
  const [snap, setSnap] = useState(defaultSnap);
  const [mounted, setMounted] = useState(false);
  const dragControls = useDragControls();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const uid = useId();
  const titleId = `${uid}-title`;
  const descriptionId = `${uid}-description`;

  useEffect(() => {
    setMounted(true);
  }, []);

  useOnOpen(open, () => setSnap(defaultSnap));

  // Focus moves into the sheet on open, Tab stays inside it, and focus returns
  // to the opener on close. `mounted` gates it because the sheet only exists
  // once the portal can render.
  useFocusTrap(open && mounted, sheetRef, {
    onEscape: () => onOpenChange(false),
    quiet: true,
  });

  // Lock background scroll while open. overflow:hidden alone is ignored by
  // iOS Safari - boundary scrolls inside the sheet chain to the page, which
  // scrolls underneath and ends up somewhere else on close. position:fixed
  // is the lock that actually holds; it restores the scroll position after.
  useScrollLock(open, { fixed: true });

  const onDragEnd = (_: unknown, info: PanInfo) => {
    const velocity = info.velocity.y;
    const offset = info.offset.y;

    // Strong downward fling or large drag → dismiss.
    if (velocity > 600 || offset > dismissThreshold) {
      const smaller = snapPoints.map((_, i) => i).filter((i) => i < snap);
      if (smaller.length && velocity < 800 && offset < dismissThreshold * 1.6) {
        setSnap(smaller[smaller.length - 1]);
      } else {
        onOpenChange(false);
      }
      return;
    }

    // Strong upward fling → next snap.
    if (velocity < -500) {
      setSnap((current) => Math.min(snapPoints.length - 1, current + 1));
      return;
    }

    // Otherwise snap to nearest by current offset.
    setSnap((current) => {
      if (offset > 80 && current > 0) return current - 1;
      if (offset < -80 && current < snapPoints.length - 1) return current + 1;
      return current;
    });
  };

  const snapValue = snapPoints[snap];
  const heightStyle =
    snapValue === "auto"
      ? // Buffet: leaves room for a message above it, also with large letters.
        { maxHeight: "min(92vh, calc(100vh - 62px*var(--text,1)))" }
      : { height: `${snapValue * 100}vh` };

  // Portal to <body>: an ancestor with backdrop-filter or transform becomes
  // the containing block for fixed descendants, which would position the
  // sheet against that ancestor instead of the viewport.
  if (!mounted) return null;

  // Two fixed siblings, no wrapper: the scrim spans the viewport edges but
  // carries a colour, and the sheet is pinned to the bottom, stops short of the
  // top edge at every snap point the component ships, and paints an opaque
  // surface either way. Both hang off `PresenceGate`, so interaction releases in
  // the same commit that starts the exit rather than when it ends.
  return createPortal(
    <AnimatePresence>
      {open ? (
        <PresenceGate key="backdrop">
          {({ gate }) => (
            <motion.button
              type="button"
              aria-label={t("close")}
              // Outside the sheet, so the focus trap never lands on it; it is
              // a pointer target, and Escape closes from the keyboard.
              tabIndex={-1}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={DRAWER}
              {...gate}
              onClick={() => onOpenChange(false)}
              // Buffet: no blur. It is expensive on a phone, and black needs none.
              className="pointer-events-auto fixed inset-0 z-50 bg-black/65"
            />
          )}
        </PresenceGate>
      ) : null}
      {open ? (
        <PresenceGate key="sheet">
          {({ gate }) => (
            <motion.div
              ref={sheetRef}
              drag="y"
              dragControls={dragControls}
              dragListener={false}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.02, bottom: 0.4 }}
              dragMomentum={false}
              onDragEnd={onDragEnd}
              initial={reduce ? { y: 0, opacity: 0 } : { y: "100%" }}
              animate={reduce ? { y: 0, opacity: 1 } : { y: 0 }}
              exit={reduce ? { y: 0, opacity: 0 } : { y: "100%" }}
              transition={reduce ? { duration: 0.18, ease: EASE_DRAWER } : DRAWER}
              {...gate}
              style={{ ...heightStyle, ...gate.style }}
              className={cn(
                "sheet pointer-events-auto fixed bottom-0 left-0 right-0 z-50 mx-auto flex max-w-2xl flex-col rounded-t-[22px] outline-none will-change-transform",
                // Buffet: the same colour goes on below, so a pull upwards shows no gap.
                "border-t border-hair bg-popover after:absolute after:inset-x-0 after:top-full after:h-40 after:bg-popover",
                className,
              )}
              role="dialog"
              aria-modal="true"
              tabIndex={-1}
              aria-labelledby={title ? titleId : undefined}
              aria-describedby={description ? descriptionId : undefined}
              aria-label={title ? undefined : (label ?? t("label"))}
            >
              {/* Buffet: the whole top drags, not only the handle, and it is wide enough for a thumb. */}
              <div
                onPointerDown={(event) => {if ((sheetRef.current?.getBoundingClientRect().bottom ?? 0) < innerHeight + 1) dragControls.start(event)}}
                className={cn("shrink-0 cursor-grab touch-none px-4 pt-2 active:cursor-grabbing", header ? "pb-3" : "pb-4", TOUCH_GESTURE_CONTENT_CLASS)}
              >
                <div className="mx-auto mb-2 h-[5px] w-9 rounded-full bg-track" />
                {title ? (
                  <h2 id={titleId} className="text-base font-medium text-foreground">
                    {title}
                  </h2>
                ) : null}
                {description ? (
                  <p id={descriptionId} className="mt-0.5 text-sm text-muted-foreground">
                    {description}
                  </p>
                ) : null}
                {header}
              </div>
              {/* overscroll-contain stops boundary scrolls from chaining to the page. */}
              <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-7">{children}</div>
            </motion.div>
          )}
        </PresenceGate>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}
