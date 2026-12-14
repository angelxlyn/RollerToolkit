import { useCallback, useEffect, useRef, useState } from 'react'
import { TASKBAR_H } from './windowStore'

export type Pos = { x: number; y: number }

/** Where a widget icon goes when its pinned card is unpinned: just above the card (the card opened
 *  below the icon as a popup), or at the card's top when there's no room above. */
export const iconAbove = (cardY: number, iconH = 92) => (cardY - iconH - 6 >= 8 ? cardY - iconH - 6 : cardY)

const read = (key: string, fallback: Pos): Pos => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as Pos : fallback } catch { return fallback }
}

/**
 * Position + dragging for a desktop widget. Moving more than 4px is a drag (saved to
 * localStorage under `storageKey`); a press without moving calls `onClick`.
 */
export function useWidgetDrag(storageKey: string, size: { w: number; h: number }, fallback: () => Pos, onClick?: () => void) {
  const keepOnScreen = useCallback((p: Pos): Pos => ({
    x: Math.min(Math.max(8, p.x), window.innerWidth - size.w - 8),
    y: Math.min(Math.max(8, p.y), window.innerHeight - TASKBAR_H - size.h - 8),
  }), [size.w, size.h])
  const [pos, setPos] = useState<Pos>(() => keepOnScreen(read(storageKey, fallback())))
  const drag = useRef<{ dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null)

  // keep it visible when the window (or the widget) changes size
  useEffect(() => {
    setPos(p => keepOnScreen(p))
    const onResize = () => setPos(p => keepOnScreen(p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [keepOnScreen])

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return
      if ((e.target as HTMLElement).closest('[data-no-drag]')) return
      e.currentTarget.setPointerCapture(e.pointerId)
      drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, sx: e.clientX, sy: e.clientY, moved: false }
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
      if (d.moved) setPos(p => { try { localStorage.setItem(storageKey, JSON.stringify(p)) } catch { /* ignore */ } return p })
      else onClick?.()
    },
    onPointerCancel: () => { drag.current = null },
  }
  /** put it somewhere (kept on screen) and remember that spot */
  const moveTo = (p: Pos) => {
    const next = keepOnScreen(p)
    setPos(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* ignore */ }
  }
  return { pos, handlers, moveTo }
}
