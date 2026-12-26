import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/**
 * A dropdown's list drawn on the page itself, over everything, instead of inside the box that holds its button:
 * a card, a window or a table box with its edges cut off (or that scrolls) can't hide it. It sits under the button,
 * or above it when there's no room below, and follows the button when the page scrolls or the window resizes.
 * A press outside the button and the list closes it (onClose); a press in the list stays in the list, so the menu,
 * widget or window the button is in doesn't take it for a press outside.
 */
export function Floating({ anchor, open, onClose, children, className = '', align = 'start', matchWidth = false, maxHeight = 320, gap = 4 }: {
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  children: ReactNode
  className?: string
  /** which edge of the button the list lines up with */
  align?: 'start' | 'center' | 'end'
  /** as wide as the button (at least) */
  matchWidth?: boolean
  /** the most it may be tall before it scrolls (less when the screen has less room) */
  maxHeight?: number
  gap?: number
}) {
  const list = useRef<HTMLDivElement>(null)
  const [style, setStyle] = useState<CSSProperties | null>(null)
  const close = useRef(onClose)
  close.current = onClose

  useLayoutEffect(() => {
    if (!open) { setStyle(null); return }
    const place = () => {
      const r = anchor.current?.getBoundingClientRect()
      if (!r) return
      const below = window.innerHeight - r.bottom - gap - 8, above = r.top - gap - 8
      const down = below >= Math.min(maxHeight, 160) || below >= above
      const w = list.current?.offsetWidth ?? r.width
      let left = align === 'end' ? r.right - w : align === 'center' ? r.left + r.width / 2 - w / 2 : r.left
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
      setStyle({
        position: 'fixed', left, zIndex: 1200,
        ...(matchWidth ? { minWidth: r.width } : {}),
        ...(down ? { top: r.bottom + gap, maxHeight: Math.min(maxHeight, below) } : { bottom: window.innerHeight - r.top + gap, maxHeight: Math.min(maxHeight, above) }),
      })
    }
    place()
    // once more after it's drawn, now that its own width is known (to line it up on the right or the centre)
    const raf = requestAnimationFrame(place)
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [open, anchor, align, matchWidth, maxHeight, gap])

  useEffect(() => {
    if (!open) return
    const down = (e: Event) => {
      const t = e.target as Node
      if (!anchor.current?.contains(t) && !list.current?.contains(t)) close.current()
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    document.addEventListener('mousedown', down)
    document.addEventListener('touchstart', down)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); document.removeEventListener('keydown', key) }
  }, [open, anchor])

  if (!open) return null
  return createPortal(
    <div ref={list} style={style ?? { position: 'fixed', left: -9999, top: 0 }}
      onPointerDown={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
      className={className}>
      {children}
    </div>,
    document.body,
  )
}
