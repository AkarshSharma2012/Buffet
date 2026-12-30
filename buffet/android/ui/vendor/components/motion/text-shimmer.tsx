import { cn } from "@/lib/utils";
import type { CSSProperties, ReactNode } from "react";

export interface TextShimmerProps {
  children: ReactNode;
  /** Length of one shimmer sweep (s). Default: 2.5 */
  duration?: number;
  /** Classes merged onto the text element. */
  className?: string;
}

/**
 * A light that sweeps over a line of text.
 *
 * Buffet: the original moves a gradient behind the letters, which the phone has to paint again 60 times a second. Here a
 * second, brighter copy of the text sits in a soft window. The window moves one way and the copy in it just as far the
 * other way, so the letters stay where they are. Both only move, and the graphics chip does that by itself.
 * The keyframes are in src/ui.css.
 */
export function TextShimmer({ children, duration = 2.5, className }: TextShimmerProps) {
  return (
    <span className={cn("relative block text-muted-foreground", className)} style={{ "--sweep": `${duration}s` } as CSSProperties}>
      {children}
      <span aria-hidden className="shimmer pointer-events-none absolute inset-0 overflow-hidden text-foreground">
        <span className="absolute inset-0 truncate">{children}</span>
      </span>
    </span>
  );
}
