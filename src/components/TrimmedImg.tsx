import { useEffect, useState, type CSSProperties } from 'react'

type Box = { x: number; y: number; w: number; h: number; nw: number; nh: number }
const BOXES = new Map<string, Box | null>()

/** where the drawing is in a picture (its first frame): pictures often have empty, see-through space around it */
function measure(img: HTMLImageElement): Box | null {
  const nw = img.naturalWidth, nh = img.naturalHeight
  if (!nw || !nh) return null
  try {
    const c = document.createElement('canvas'); c.width = nw; c.height = nh
    const g = c.getContext('2d', { willReadFrequently: true }); if (!g) return null
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, nw, nh).data
    let x0 = nw, y0 = nh, x1 = -1, y1 = -1
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      if (d[(y * nw + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
    if (x1 < 0) return null
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, nw, nh }
  } catch { return null }   // a picture from another site we can't read: shown as it is
}

/**
 * A picture with its empty border cut away, the drawing itself `height` px tall (narrower if it would be wider than
 * `maxWidth`), so pictures with a lot of empty space (tickets, some miners) show as big as their box allows.
 */
export function TrimmedImg({ src, alt = '', height, maxWidth = Infinity, className, style }: {
  src: string; alt?: string; height: number; maxWidth?: number; className?: string; style?: CSSProperties
}) {
  const [box, setBox] = useState<Box | null | undefined>(() => BOXES.get(src))
  useEffect(() => { setBox(BOXES.get(src)) }, [src])
  const onLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (BOXES.has(src)) return setBox(BOXES.get(src))
    const b = measure(e.currentTarget); BOXES.set(src, b); setBox(b)
  }
  if (!box) {
    return <img src={src} alt={alt} onLoad={box === undefined ? onLoad : undefined} className={className}
      style={{ maxHeight: height, maxWidth: Number.isFinite(maxWidth) ? maxWidth : undefined, objectFit: 'contain', ...style }} />
  }
  const k = Math.min(height / box.h, maxWidth / box.w)
  return (
    <span role={alt ? 'img' : undefined} aria-label={alt || undefined} className={className}
      style={{ position: 'relative', display: 'inline-block', overflow: 'hidden', width: box.w * k, height: box.h * k, flexShrink: 0 }}>
      <img src={src} alt="" draggable={false}
        style={{ position: 'absolute', left: -box.x * k, top: -box.y * k, width: box.nw * k, height: box.nh * k, maxWidth: 'none', ...style }} />
    </span>
  )
}
