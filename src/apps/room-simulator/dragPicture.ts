import type { DragEvent } from 'react'
import { touchGhost } from './touchDrag'

/**
 * The picture that follows the pointer while dragging in the Room Simulator: only the thing being dragged (a rack
 * with its miners, a miner, a card's picture), drawn from the pictures on screen. Without it the browser takes a
 * snapshot of the dragged element's whole box, which in the scaled room caught a neighbouring rack, and for an
 * inventory card the whole card.
 *
 * `area` is what the picture covers; each picture is drawn where it is on screen, cut to `clip` when given (a rack
 * picture holds two frames side by side and shows only the first).
 */
/** where a picture is really drawn in its box (one shown "contain" fills only part of it) */
export function shownRect(img: HTMLImageElement): DOMRect {
  const r = img.getBoundingClientRect()
  if (!img.naturalWidth || getComputedStyle(img).objectFit !== 'contain') return r
  const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight)
  const w = img.naturalWidth * k, h = img.naturalHeight * k
  return new DOMRect(r.left + (r.width - w) / 2, r.top + (r.height - h) / 2, w, h)
}

/**
 * How wide an inventory card's picture should be drawn to match the room on screen now. Both market pictures are
 * 126×100. A miner's is the same one the room draws at 52/101 (a 2-cell miner 52 px wide). In a rack's, a 4-shelf
 * rack stands about 92 px tall (a 3-shelf one shorter, in proportion), and the room draws a 4-shelf rack 120 px tall.
 */
export function roomWidthOf(kind: 'miner' | 'rack', area: DOMRect): number | undefined {
  const k = Number((document.querySelector('[data-room-scale]') as HTMLElement | null)?.dataset.roomScale)
  if (!(k > 0) || !area.height) return undefined
  if (kind === 'miner') return 126 * (52 / 101) * k
  return area.width * ((120 * k) / (0.92 * area.height))
}

export function setDragPicture(e: DragEvent, area: DOMRect, parts: { img: HTMLImageElement | null | undefined; clip?: DOMRect }[], badge?: HTMLImageElement | null, roomWidth?: number) {
  if (!area.width || !area.height) return
  const ratio = window.devicePixelRatio || 1
  const c = document.createElement('canvas')
  c.width = Math.ceil(area.width * ratio); c.height = Math.ceil(area.height * ratio)
  Object.assign(c.style, { position: 'fixed', left: '-10000px', top: '0', width: `${area.width}px`, height: `${area.height}px`, pointerEvents: 'none' })
  document.body.appendChild(c)
  const g = c.getContext('2d')
  if (!g) { c.remove(); return }
  g.scale(ratio, ratio)
  g.imageSmoothingEnabled = false   // pixel art stays sharp
  for (const { img, clip } of parts) {
    if (!img || !img.complete || !img.naturalWidth) continue
    const r = shownRect(img)   // where it really is (a "contain" picture fills only part of its box)
    g.save()
    if (clip) { g.beginPath(); g.rect(clip.left - area.left, clip.top - area.top, clip.width, clip.height); g.clip() }
    try { g.drawImage(img, r.left - area.left, r.top - area.top, r.width, r.height) } catch { /* a picture that can't be drawn: left out */ }
    g.restore()
  }
  // a rarity badge drawn on the picture's top-left corner (an inventory card shows it apart, at the card's corner)
  if (badge?.complete && badge.naturalWidth) {
    const b = badge.getBoundingClientRect()
    try { g.drawImage(badge, 0, 0, b.width, b.height) } catch { /* left out */ }
  }
  // at the size it has in the room: a card's picture is shrunk to it (from the room it already is). Phones that drag
  // by themselves (Android's Chrome) show this picture too, so it's sized for both
  const k = roomWidth ? roomWidth / area.width : 1
  const w = area.width * k, h = area.height * k
  Object.assign(c.style, { width: `${w}px`, height: `${h}px` })
  const dx = Math.max(0, (e.clientX - area.left) * k), dy = Math.max(0, (e.clientY - area.top) * k)
  if (touchGhost.keep) {
    // a drag by finger (touchDrag.ts): the picture stays on the page and follows the finger, just above the
    // fingertip, so the spot under the finger stays in sight
    const gx = w / 2, gy = h + 28
    Object.assign(c.style, { left: `${e.clientX - gx}px`, top: `${e.clientY - gy}px`, zIndex: '3000', opacity: '0.85' })
    touchGhost.el?.remove()
    Object.assign(touchGhost, { el: c, dx: gx, dy: gy })
    return
  }
  e.dataTransfer.setDragImage(c, dx, dy)
  // the browser copies the picture when the drag starts: the canvas can go right after
  window.setTimeout(() => c.remove(), 0)
}

/** the area several boxes cover together */
export function unionRect(rects: DOMRect[]): DOMRect {
  const l = Math.min(...rects.map(r => r.left)), t = Math.min(...rects.map(r => r.top))
  const rr = Math.max(...rects.map(r => r.right)), b = Math.max(...rects.map(r => r.bottom))
  return new DOMRect(l, t, rr - l, b - t)
}
