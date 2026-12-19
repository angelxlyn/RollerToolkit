import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Info } from 'lucide-react'

const W = 288      // the popup's width (w-72)
const EDGE = 8     // room kept from the screen's edges

/**
 * ⓘ icon beside a label; click it for the steps. The popup is drawn on the page itself and kept on screen:
 * it opens below the icon (or above, if there's no room), shifted left or right so it never gets cut off.
 */
export function InfoTip({ title, children, align = 'left' }: { title: string; children: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLSpanElement>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) { setAt(null); return }
    const place = () => {
      const b = btn.current?.getBoundingClientRect()
      if (!b) return
      const h = pop.current?.offsetHeight ?? 0
      const wanted = align === 'right' ? b.right - W : b.left
      const left = Math.max(EDGE, Math.min(wanted, window.innerWidth - W - EDGE))
      const below = b.bottom + 4
      const top = below + h > window.innerHeight - EDGE && b.top - 4 - h > EDGE ? b.top - 4 - h : below
      setAt({ left, top })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, align])

  return (
    <span className="relative inline-flex align-middle">
      <button
        ref={btn} type="button" onClick={() => setOpen(o => !o)} onBlur={() => setOpen(false)}
        title={title} aria-label={title} aria-expanded={open}
        className="p-0.5 rounded text-slate-500 hover:text-purple-300"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && createPortal(
        <span ref={pop} role="tooltip" onMouseDown={e => e.preventDefault()}
          style={{ left: at?.left ?? -9999, top: at?.top ?? -9999, width: W }}
          className="fixed z-[1100] rounded-xl border border-slate-700 bg-tint-1a1328 p-3 shadow-2xl text-left">
          <span className="block text-xs font-semibold text-slate-200 mb-1.5">{title}</span>
          <ol className="ml-4 list-decimal space-y-1 text-xs font-normal text-slate-400">{children}</ol>
        </span>,
        document.body,
      )}
    </span>
  )
}
