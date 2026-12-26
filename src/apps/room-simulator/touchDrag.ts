import { useEffect } from 'react'

/**
 * Dragging on touch screens, for the Room Simulator. Phone and tablet browsers mostly don't drag `draggable`
 * elements, so a long press (a moment without moving) on one marked `data-touch-drag` starts the same drag the
 * mouse does: the site sends the page's own drag events (dragstart, dragover, drop, dragend) as the finger moves,
 * so the drop spots work unchanged. A picture of the item follows the finger. Moving before the long press scrolls
 * as usual; a short tap is still a click.
 */
export const touchGhost: { keep: boolean; el: HTMLCanvasElement | null; dx: number; dy: number } = { keep: false, el: null, dx: 0, dy: 0 }

const HOLD_MS = 350        // how long to press before it picks the item up
const MOVE_PX = 10         // moving further than this first means scrolling

export function useTouchDrag(enabled: boolean) {
  useEffect(() => {
    if (!enabled || typeof DragEvent === 'undefined' || typeof DataTransfer === 'undefined') return
    let timer = 0
    let src: HTMLElement | null = null
    let start = { x: 0, y: 0 }
    let dt: DataTransfer | null = null
    let over: Element | null = null
    let dragging = false

    const fire = (target: Element, type: string, x: number, y: number, related?: Element | null) =>
      target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, dataTransfer: dt, relatedTarget: related ?? null }))
    const moveGhost = (x: number, y: number) => {
      const g = touchGhost.el
      if (g) { g.style.left = `${x - touchGhost.dx}px`; g.style.top = `${y - touchGhost.dy}px` }
    }
    const reset = () => {
      window.clearTimeout(timer)
      touchGhost.el?.remove(); touchGhost.el = null
      src = null; dt = null; over = null; dragging = false
    }
    const begin = (x: number, y: number) => {
      if (!src) return
      dragging = true
      dt = new DataTransfer()
      touchGhost.keep = true           // the drag picture stays on the page, as the finger's picture
      fire(src, 'dragstart', x, y)
      touchGhost.keep = false
      moveGhost(x, y)
      try { navigator.vibrate?.(15) } catch { /* not on this device */ }
    }

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) { reset(); return }
      const el = (e.target as Element | null)?.closest<HTMLElement>('[draggable="true"][data-touch-drag]')
      if (!el) return
      const t = e.touches[0]
      src = el; start = { x: t.clientX, y: t.clientY }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => begin(start.x, start.y), HOLD_MS)
    }
    const onMove = (e: TouchEvent) => {
      if (!src) return
      const t = e.touches[0]
      if (!dragging) {
        // moved first: it's a scroll, not a drag
        if (Math.hypot(t.clientX - start.x, t.clientY - start.y) > MOVE_PX) { window.clearTimeout(timer); src = null }
        return
      }
      e.preventDefault()              // the page doesn't scroll while something is being dragged
      moveGhost(t.clientX, t.clientY)
      const at = document.elementFromPoint(t.clientX, t.clientY)
      if (at !== over) {
        if (over) fire(over, 'dragleave', t.clientX, t.clientY, at)
        over = at
      }
      if (over) fire(over, 'dragover', t.clientX, t.clientY)
    }
    const onEnd = (e: TouchEvent) => {
      if (!src) return
      if (!dragging) { window.clearTimeout(timer); src = null; return }
      e.preventDefault()
      const t = e.changedTouches[0]
      const at = document.elementFromPoint(t.clientX, t.clientY)
      if (at) fire(at, 'drop', t.clientX, t.clientY)
      fire(src, 'dragend', t.clientX, t.clientY)
      // the tap the browser may still send after lifting the finger isn't a click (it would add or take off)
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault() }
      window.addEventListener('click', swallow, { capture: true, once: true })
      window.setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 500)
      reset()
    }
    const onCancel = () => { if (dragging && src) fire(src, 'dragend', start.x, start.y); reset() }
    // a long press on a picture shouldn't open the phone's own menu while it's being picked up
    const onMenu = (e: Event) => { if (src) e.preventDefault() }

    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchmove', onMove, { passive: false })
    document.addEventListener('touchend', onEnd, { passive: false })
    document.addEventListener('touchcancel', onCancel)
    document.addEventListener('contextmenu', onMenu)
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchmove', onMove)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onCancel)
      document.removeEventListener('contextmenu', onMenu)
      reset()
    }
  }, [enabled])
}
