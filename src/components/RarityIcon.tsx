import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../lib/utils'
import common from '../assets/rarities/common.png'
import uncommon from '../assets/rarities/uncommon.png'
import rare from '../assets/rarities/rare.png'
import epic from '../assets/rarities/epic.png'
import legendary from '../assets/rarities/legendary.png'
import unreal from '../assets/rarities/unreal.png'
import legacy from '../assets/rarities/legacy.png'

/**
 * RollerCoin's own rarity icons, saved once in src/assets/rarities so the site doesn't load
 * them from rollercoin.com. All are the same shape (33×24; legacy 22×16).
 */
const ICONS: Record<string, string> = { common, uncommon, rare, epic, legendary, unreal, legacy }

export const RARITY_LABEL: Record<string, string> = {
  common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', unreal: 'Unreal', legacy: 'Legacy',
}

export function RarityIcon({ rarity, size = 16, className }: { rarity: string; size?: number; className?: string }) {
  const key = rarity.toLowerCase()
  const src = ICONS[key]
  const [failed, setFailed] = useState(false)
  const label = RARITY_LABEL[key] ?? rarity
  // if the icon can't be shown on someone's device, show the rarity's name instead
  if (!src || failed) return <span className={cn('inline-block shrink-0 text-[11px] leading-none text-slate-300', className)}>{label}</span>
  return (
    <img src={src} alt={label} title={label} onError={() => setFailed(true)}
      className={cn('inline-block shrink-0', className)}
      style={{ height: size, width: Math.round(size * 33 / 24), imageRendering: 'pixelated' }} />
  )
}

/** where a picture's art starts (its first non-transparent column and row), per picture; only for pictures
 *  from this site (our image proxy), since others can't be read. Returns undefined while the picture is still
 *  loading (a GIF knows its size before its pixels arrive), so it's measured again once it has loaded. */
const ART = new Map<string, { x: number; y: number } | null>()
function artBox(img: HTMLImageElement): { x: number; y: number } | null | undefined {
  const src = img.currentSrc || img.src
  if (ART.has(src)) return ART.get(src)!
  if (!img.complete || !img.naturalWidth) return undefined
  let box: { x: number; y: number } | null = null
  try {
    if (new URL(src, location.href).origin !== location.origin) { ART.set(src, null); return null }
    const w = img.naturalWidth, h = img.naturalHeight
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) return undefined
    g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, w, h).data
    // count clearly solid pixels per column and row; a column or row only counts as art with a few of them,
    // so stray pixels (Brave adds faint noise to canvas reads against fingerprinting) don't move the corner
    const cols = new Uint32Array(w), rows = new Uint32Array(h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 96) { cols[x]++; rows[y]++ }
    const needX = Math.max(2, Math.round(h * 0.02)), needY = Math.max(2, Math.round(w * 0.02))
    const minX = cols.findIndex(n => n >= needX), minY = rows.findIndex(n => n >= needY)
    if (minX < 0 || minY < 0) return undefined   // nothing drawn yet: try again later, don't keep it
    box = { x: minX, y: minY }
  } catch { box = null /* a picture we can't read: use its box */ }
  ART.set(src, box)
  return box
}

/**
 * The rarity badge on a miner picture, like RollerCoin's: on the picture's own top-left corner, overlapping it a
 * little, the same way everywhere on the site. Put it right after the miner's <img>, inside a positioned box.
 * Pictures are often letterboxed (object-contain in a wider or taller box), so the badge finds where the picture is
 * actually drawn and sits on that corner, not on the box's.
 */
export function RarityCorner({ rarity, size = 12, extra }: { rarity: string; size?: number; extra?: ReactNode }) {
  // common is the default: no badge for it on rewards (only the higher rarities stand out); `extra` (such as the
  // sellable mark) sits beside it, and shows on its own for a common one
  const common = rarity.toLowerCase() === 'common'
  if (common && !extra) return null
  return <RarityCornerBadge rarity={common ? null : rarity} size={size} extra={extra} />
}

function RarityCornerBadge({ rarity, size, extra }: { rarity: string | null; size: number; extra?: ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [at, setAt] = useState<{ left: number; top: number } | null>(null)
  useEffect(() => {
    const badge = ref.current
    const img = badge?.previousElementSibling
    if (!(img instanceof HTMLImageElement)) return
    let retry = 0, tries = 0
    const place = () => {
      const cw = img.clientWidth, ch = img.clientHeight, nw = img.naturalWidth, nh = img.naturalHeight
      if (!cw || !ch) return
      let w = cw, h = ch
      if (nw && nh && getComputedStyle(img).objectFit === 'contain') { const k = Math.min(cw / nw, ch / nh); w = nw * k; h = nh * k }
      // where the miner itself starts: pictures often have empty space around the art
      const art = nw && nh ? artBox(img) : null
      // still loading: wait for the load event (or a later frame) before placing it on the art
      if (art === undefined) { if (!retry && ++tries <= 40) retry = window.setTimeout(() => { retry = 0; place() }, 300); }
      const kx = nw ? w / nw : 1, ky = nh ? h / nh : 1
      // on the art's top-left corner, mostly outside it: only the badge's bottom-right overlaps the miner
      // (as on RollerCoin)
      const bw = badge?.offsetWidth || size * 1.4, bh = badge?.offsetHeight || size
      let left = img.offsetLeft + (cw - w) / 2 + (art ? art.x * kx : 0) - Math.min(bw, size * 1.6) * 0.6   // (with a mark beside it, only the rarity hangs out)
      let top = img.offsetTop + (ch - h) / 2 + (art ? art.y * ky : 0) - bh * 0.6
      // but never past the edge of the box the reward sits in (a wide miner filling its box would push it out)
      const parent = badge?.offsetParent as HTMLElement | null
      let box: HTMLElement | null = parent
      for (let i = 0; box && i < 4 && getComputedStyle(box).borderTopWidth === '0px'; i++) box = box.parentElement
      if (parent && box && getComputedStyle(box).borderTopWidth !== '0px') {
        const p = parent.getBoundingClientRect(), b = box.getBoundingClientRect()
        const minL = b.left + 2 - p.left, minT = b.top + 2 - p.top
        left = Math.max(left, minL); top = Math.max(top, minT)
      }
      setAt({ left, top })
    }
    place()
    img.addEventListener('load', place)
    const ro = new ResizeObserver(place); ro.observe(img)
    return () => { img.removeEventListener('load', place); ro.disconnect(); clearTimeout(retry) }
  }, [])
  return (
    <span ref={ref} className={cn('pointer-events-none absolute z-10 flex items-center gap-0.5 leading-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]', !at && 'left-0 top-0', extra && '[&>*]:pointer-events-auto')}
      style={at ?? undefined}>
      {rarity && <RarityIcon rarity={rarity} size={size} />}{extra}
    </span>
  )
}
