import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * One row of cards. As many as fit (each at least `minWidth` wide) show side by side; when there are more, the
 * row slides one card at a time with the arrows beside the dots underneath (like the About page's carousels).
 */
export function Carousel<T>({ items, minWidth, keyOf, render, gap = 8, label = 'item' }: {
  items: T[]; minWidth: number; keyOf: (t: T) => string | number; render: (t: T) => ReactNode; gap?: number; label?: string
}) {
  const box = useRef<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el); setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const fit = Math.max(1, Math.floor((width + gap) / (minWidth + gap)))
  // the slots keep their size even with fewer cards than fit (cards don't stretch to fill the row)
  const count = fit
  const last = Math.max(0, items.length - count)
  const [index, setIndex] = useState(0)
  useEffect(() => { setIndex(i => Math.min(i, last)) }, [last])
  const next = () => setIndex(i => (i >= last ? 0 : i + 1))
  const prev = () => setIndex(i => (i <= 0 ? last : i - 1))
  // each card's share of the row, and how far one step moves it
  const cardW = `calc((100% - ${(count - 1) * gap}px) / ${count})`
  const step = `calc(${index} * ((100% - ${(count - 1) * gap}px) / ${count} + ${gap}px))`
  return (
    <div>
      <div ref={box} className="overflow-hidden">
        <div className="flex transition-transform duration-500 ease-in-out" style={{ gap, transform: `translateX(calc(-1 * ${step}))` }}>
          {/* no dark drop shadow on the cards: the row cuts it off at its edges and neighbours' shadows darken the gaps
              (the cards looked like they sat on a darker panel); hover glows still show */}
          {items.map(t => <div key={keyOf(t)} className="shrink-0 [&>*]:shadow-none" style={{ width: cardW }}>{render(t)}</div>)}
        </div>
      </div>
      {last > 0 && (
        <div className="mt-2 flex items-center justify-center gap-3">
          <button type="button" onClick={prev} aria-label={`Previous ${label}`} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white"><ChevronLeft className="h-4 w-4" /></button>
          <div className="flex items-center gap-1.5">
            {Array.from({ length: last + 1 }, (_, i) => (
              <button key={i} type="button" onClick={() => setIndex(i)} aria-label={`Go to ${label} ${i + 1}`} aria-current={index === i ? 'true' : undefined}
                className={`h-2 rounded-full transition-all duration-300 ${index === i ? 'w-6 bg-purple-500' : 'w-2 bg-slate-700 hover:bg-slate-600'}`} />
            ))}
          </div>
          <button type="button" onClick={next} aria-label={`Next ${label}`} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white"><ChevronRight className="h-4 w-4" /></button>
        </div>
      )}
    </div>
  )
}
