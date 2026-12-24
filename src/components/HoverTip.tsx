import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '../lib/utils'

const EDGE = 8   // room kept from the screen's edges

export type TipRow = [label: ReactNode, value: ReactNode]

/**
 * A small styled hover box (instead of the browser's plain title): rows of label · value, e.g. USD $5.51 / PHP ₱353.49.
 * Shown beside the text (left, else right; above only if neither fits), kept on screen; on touch screens a tap shows it.
 */
export function HoverTip({ rows, children, className }: { rows: TipRow[] | null; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) { setAt(null); return }
    const a = anchor.current?.getBoundingClientRect(), p = pop.current
    if (!a || !p) return
    const w = p.offsetWidth, h = p.offsetHeight, GAP = 8
    // beside the amount (left first: amounts sit on the right of their cell), so the coin amount above stays visible;
    // above it only when neither side has room
    const top = Math.max(EDGE, Math.min(a.top + a.height / 2 - h / 2, window.innerHeight - h - EDGE))
    if (a.left - GAP - w >= EDGE) setAt({ left: a.left - GAP - w, top })
    else if (a.right + GAP + w <= window.innerWidth - EDGE) setAt({ left: a.right + GAP, top })
    else setAt({
      left: Math.max(EDGE, Math.min(a.left + a.width / 2 - w / 2, window.innerWidth - w - EDGE)),
      top: a.top - h - 6 >= EDGE ? a.top - h - 6 : a.bottom + 6,
    })
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [open])

  if (!rows?.length) return <span className={className}>{children}</span>
  return (
    <span ref={anchor} className={cn('outline-none', className)} tabIndex={0}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      onTouchStart={() => setOpen(o => !o)}>
      {children}
      {open && createPortal(
        <span ref={pop} role="tooltip" style={{ left: at?.left ?? -9999, top: at?.top ?? -9999 }}
          className="pointer-events-none fixed z-[1200] grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5 rounded-lg border border-slate-700 bg-tint-1a1328/95 px-2.5 py-1.5 text-xs shadow-xl shadow-black/50 backdrop-blur">
          {rows.map(([label, value], i) => (
            <span key={i} className="contents">
              <span className="font-semibold text-slate-400">{label}</span>
              <span className="text-right font-medium tabular-nums text-white">{value}</span>
            </span>
          ))}
        </span>,
        document.body,
      )}
    </span>
  )
}
