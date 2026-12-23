import { useCallback, useEffect, useRef, useState } from 'react'
import { TASKBAR_H } from './windowStore'
import { useIconSize } from './prefs'
import { DESK_PAD, setWidgetRect, onWidgetMove, hitsWidget, appAt, moveApp, type GridCell, type GridRect } from './deskGrid'

export type Pos = { x: number; y: number }

/** Where a widget icon goes when its pinned card is unpinned: just above the card (the card opened
 *  below the icon as a popup), or at the card's top when there's no room above. */
export const iconAbove = (cardY: number, iconH = 92) => (cardY - iconH - 6 >= 8 ? cardY - iconH - 6 : cardY)

/** Pinning: the card takes the icon's place — the icon's top-right corner when it's on the right half of the
 *  screen (the card grows leftward from there), else its top-left. Unpinning puts the icon back the same way. */
export const cardAt = (icon: Pos, iconW: number, cardW: number): Pos =>
  (icon.x + iconW / 2 > window.innerWidth / 2 ? { x: icon.x + iconW - cardW, y: icon.y } : icon)
export const iconAt = (card: Pos, cardW: number, iconW: number): Pos =>
  (card.x + cardW / 2 > window.innerWidth / 2 ? { x: card.x + cardW - iconW, y: card.y } : card)

/** where the user put a widget: `r` (distance from the screen's right edge) when it was on the right half,
 *  so it stays at the right when the screen gets wider or narrower */
type Home = Pos & { r?: number }

const read = (key: string, fallback: Pos): Home => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as Home : fallback } catch { return fallback }
}

/**
 * Position + dragging for a desktop widget. Moving more than 4px is a drag (saved to
 * localStorage under `storageKey`); a press without moving calls `onClick`.
 * With `grid`, the widget lives in the desktop's icon grid like a shortcut: it snaps to the cells, shortcuts
 * keep out of the cells it covers, a 1-cell widget and a shortcut swap places when dropped on each other,
 * and it can't be dropped on another widget (it goes back). `active`: it's the one shown (icon or pinned card).
 */
export function useWidgetDrag(storageKey: string, size: { w: number; h: number }, fallback: () => Pos, onClick?: () => void, grid?: { id: string; active: boolean }) {
  const { cellW, cellH } = useIconSize()
  // its real size as drawn (the size passed in is only a guess until then): a card shorter than a row takes one row
  const [drawn, setDrawn] = useState<{ w: number; h: number } | null>(null)
  const w = drawn?.w ?? size.w, h = drawn?.h ?? size.h
  const keepOnScreen = useCallback((p: Pos): Pos => ({
    x: Math.min(Math.max(8, p.x), window.innerWidth - w - 8),
    y: Math.min(Math.max(8, p.y), window.innerHeight - TASKBAR_H - h - 8),
  }), [w, h])
  // `home` is where the user put it; `pos` is where it's drawn: home, moved only as much as needed to stay on
  // screen. A smaller screen (devtools, a resized window) moves it in, and it goes back home when there's room again.
  const home = useRef<Home>(read(storageKey, fallback()))
  const homePos = useCallback((): Pos => {
    const hm = home.current
    return { x: hm.r != null ? window.innerWidth - w - hm.r : hm.x, y: hm.y }
  }, [w])
  const [pos, setPos] = useState<Pos>(() => keepOnScreen(homePos()))
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean; from: Pos } | null>(null)

  // ── the grid ──
  const observer = useRef<ResizeObserver | null>(null)
  const measure = useCallback((el: HTMLElement | null) => {
    observer.current?.disconnect(); observer.current = null
    if (!el) return
    const read = () => { const r = el.getBoundingClientRect(); setDrawn(d => (d && Math.abs(d.w - r.width) < 1 && Math.abs(d.h - r.height) < 1 ? d : { w: r.width, h: r.height })) }
    read()
    observer.current = new ResizeObserver(read)
    observer.current.observe(el)
  }, [])
  useEffect(() => () => observer.current?.disconnect(), [])
  /** snap to a grid column and row — or to the right edge of the screen when that's closer (the screen isn't a
   *  whole number of columns wide, so a widget could never sit flush right otherwise) */
  const snap = useCallback((p: Pos): Pos => {
    const q = keepOnScreen(p)
    const gx = DESK_PAD + Math.round((q.x - DESK_PAD) / cellW) * cellW
    const rx = window.innerWidth - w - 8
    const x = gx > rx || Math.abs(q.x - rx) < Math.abs(q.x - gx) ? rx : gx
    return keepOnScreen({ x, y: DESK_PAD + Math.round((q.y - DESK_PAD) / cellH) * cellH })
  }, [keepOnScreen, cellW, cellH, w])
  /** the cells it covers where it is (a little slack, so one that just fits a cell takes one) */
  const rectOf = useCallback((p: Pos): GridRect => {
    const c = Math.max(0, Math.floor((p.x - DESK_PAD + 6) / cellW)), r = Math.max(0, Math.floor((p.y - DESK_PAD + 6) / cellH))
    const c2 = Math.ceil((p.x + w - DESK_PAD - 6) / cellW), r2 = Math.ceil((p.y + h - DESK_PAD - 6) / cellH)
    return { c, r, w: Math.max(1, c2 - c), h: Math.max(1, r2 - r) }
  }, [cellW, cellH, w, h])
  const posOf = useCallback((c: GridCell): Pos => keepOnScreen({ x: DESK_PAD + c.c * cellW, y: DESK_PAD + c.r * cellH }), [cellW, cellH, keepOnScreen])
  const save = (p: Pos) => {
    const onRight = p.x + w / 2 > window.innerWidth / 2
    home.current = onRight ? { x: p.x, y: p.y, r: Math.max(0, Math.round(window.innerWidth - w - p.x)) } : { x: p.x, y: p.y }
    try { localStorage.setItem(storageKey, JSON.stringify(home.current)) } catch { /* ignore */ }
  }
  const gridId = grid?.id, gridOn = !!grid?.active
  // snap (also when the icon size or the widget's size changes)
  useEffect(() => { if (gridOn) setPos(snap(homePos())) }, [gridOn, snap, homePos])
  // tell the shortcuts which cells it covers
  useEffect(() => {
    if (!gridId) return
    setWidgetRect(gridId, gridOn ? rectOf(pos) : null)
  }, [gridId, gridOn, pos, rectOf])
  useEffect(() => () => { if (gridId) setWidgetRect(gridId, null) }, [gridId])
  // a shortcut dropped on it: it takes the shortcut's old cell
  useEffect(() => {
    if (!gridId || !gridOn) return
    return onWidgetMove(gridId, cell => { const p = posOf(cell); setPos(p); save(p) })
  }, [gridId, gridOn, posOf]) // eslint-disable-line react-hooks/exhaustive-deps

  // keep it visible when the window (or the widget) changes size, always worked out from its home (not from
  // where it was pushed to), so it returns when the screen is big enough again
  useEffect(() => {
    const place = () => setPos(gridOn ? snap(homePos()) : keepOnScreen(homePos()))
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [keepOnScreen, snap, homePos, gridOn])

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      if ((e.target as HTMLElement).closest('[data-no-drag]')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false, from: pos }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const d = drag.current
      if (!d) return
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return
      d.moved = true
      setPos(keepOnScreen({ x: e.clientX - d.dx, y: e.clientY - d.dy }))
    },
    onPointerUp: () => {
      const d = drag.current
      drag.current = null
      if (!d) return
      if (!d.moved) { onClick?.(); return }
      if (!gridId || !gridOn) { setPos(p => { save(p); return p }); return }
      // drop into the grid: onto another widget goes back; a 1-cell widget swaps with a shortcut there
      const next = snap(pos)
      const rect = rectOf(next)
      if (hitsWidget(rect, gridId)) { setPos(d.from); return }
      if (rect.w === 1 && rect.h === 1) {
        const app = appAt(rect), from = rectOf(d.from)
        if (app && (rect.c !== from.c || rect.r !== from.r)) moveApp(app, { c: from.c, r: from.r })
      }
      setPos(next); save(next)
    },
    onPointerCancel: () => { drag.current = null },
  }
  /** put it somewhere (kept on screen) and remember that spot */
  const moveTo = (p: Pos) => {
    const next = gridId ? snap(p) : keepOnScreen(p)
    setPos(next)
    save(next)
  }
  /** give it the widget's element (ref={…}), so the cells it covers follow its real size */
  return { pos, handlers, moveTo, measure }
}
