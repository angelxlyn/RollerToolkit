import { useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react'
import { TASKBAR_H } from './windowStore'

type Rect = { x: number; y: number; w: number; h: number }
const GAP = 6, EDGE = 8

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/**
 * Where a widget's popup card should open: next to its icon, on the side where it covers the least
 * of the other desktop widgets and icons (below first, then above, left, right), and never off screen.
 */
function choose(anchor: Rect, size: { w: number; h: number }, self: Element): { left: number; top: number } {
  const maxX = window.innerWidth - size.w - EDGE
  const maxY = window.innerHeight - TASKBAR_H - size.h - EDGE
  const clamp = (p: { left: number; top: number }) => ({ left: Math.min(Math.max(EDGE, p.left), maxX), top: Math.min(Math.max(EDGE, p.top), maxY) })
  const rightAligned = anchor.x + anchor.w - size.w
  const candidates = [
    { left: rightAligned, top: anchor.y + anchor.h + GAP },             // below
    { left: anchor.x, top: anchor.y + anchor.h + GAP },                  // below, the other way
    { left: rightAligned, top: anchor.y - size.h - GAP },                // above
    { left: anchor.x, top: anchor.y - size.h - GAP },
    { left: anchor.x - size.w - GAP, top: anchor.y },                    // left
    { left: anchor.x + anchor.w + GAP, top: anchor.y },                  // right
  ].map(clamp)

  // everything else on the desktop the card shouldn't cover
  const others: Rect[] = [...document.querySelectorAll('[data-desktop-widget], [data-desktop-icon]')]
    .filter(el => el !== self && !self.contains(el) && !el.contains(self))
    .map(el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } })
    .filter(r => r.w > 0 && r.h > 0)

  let best = candidates[0], bestScore = Infinity
  for (const c of candidates) {
    const box = { x: c.left, y: c.top, w: size.w, h: size.h }
    const score = others.reduce((sum, o) => sum + overlap(box, o), 0)
    if (score < bestScore) { best = c; bestScore = score }
    if (score === 0) break
  }
  return best
}

/** Style for a widget popup: measured once it's drawn (and again when its size changes), then placed. */
export function usePopupPlace(open: boolean, anchor: Rect, width: number, ref: RefObject<HTMLElement | null>): CSSProperties {
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return }
    const el = ref.current
    if (!el) return
    const run = () => setPlace(choose(anchor, { w: width, h: el.offsetHeight }, el))
    run()
    const ro = new ResizeObserver(run); ro.observe(el)
    window.addEventListener('resize', run)
    return () => { ro.disconnect(); window.removeEventListener('resize', run) }
  }, [open, anchor.x, anchor.y, anchor.w, anchor.h, width]) // eslint-disable-line react-hooks/exhaustive-deps
  return place
    ? { left: place.left, top: place.top, width }
    : { left: anchor.x, top: anchor.y + anchor.h + GAP, width, visibility: 'hidden' }
}
