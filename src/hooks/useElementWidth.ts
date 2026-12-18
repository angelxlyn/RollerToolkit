import { useEffect, useRef, useState } from 'react'

/**
 * The width of an element, kept up to date as it's resized. Windows on the desktop can be narrow on a wide
 * screen, so layouts that must fit their window use this instead of the screen-size breakpoints (sm:, md:…).
 */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el); setWidth(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}
