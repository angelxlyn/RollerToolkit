/**
 * The phone home screen's grid: every item sits at a cell (column `c`, row `r`) and covers `w` × `h` cells, so items
 * can be anywhere, with empty cells between them, like a phone. The cells are fine (half an icon each way); an item
 * can be held to a coarser `step` (icons move a whole icon at a time, so they stay lined up). Plain functions over
 * a page's items.
 */
export interface Placed { it: string; c: number; r: number }
/** `step`: columns it moves by; `stepR`: rows it moves by (defaults to `step`) */
export interface Size { w: number; h: number; step?: number; stepR?: number }
export type SizeOf = (it: string) => Size

/**
 * Puts every item on the page without overlaps: the items in `first` keep their spot (they're placed first), then
 * each other item, top to bottom, keeps its spot if it's free, else moves to the nearest free spot (above, beside
 * or below: so one pushed aside can take an empty space higher up). An item with `r < 0` takes the first free spot
 * from the top. Items too wide for the columns are narrowed to fit.
 */
export function settle(items: Placed[], sizeOf: SizeOf, cols: number, first: string[] = []): Placed[] {
  const taken = new Set<string>()
  const sizeFit = (it: string) => {
    const s = sizeOf(it)
    return { w: Math.max(1, Math.min(cols, s.w)), h: Math.max(1, s.h), step: Math.max(1, s.step ?? 1), stepR: Math.max(1, s.stepR ?? s.step ?? 1) }
  }
  const fits = (c: number, r: number, s: Size) => {
    if (c < 0 || r < 0 || c + s.w > cols) return false
    for (let dy = 0; dy < s.h; dy++) for (let dx = 0; dx < s.w; dx++) if (taken.has(`${c + dx},${r + dy}`)) return false
    return true
  }
  const take = (c: number, r: number, s: Size) => {
    for (let dy = 0; dy < s.h; dy++) for (let dx = 0; dx < s.w; dx++) taken.add(`${c + dx},${r + dy}`)
  }
  const rank = (p: Placed) => (first.includes(p.it) ? 0 : p.r < 0 ? 2 : 1)
  const order = [...items].sort((a, b) => rank(a) - rank(b) || a.r - b.r || a.c - b.c)
  const out: Placed[] = []
  const lowest = items.reduce((m, p) => Math.max(m, Math.max(0, p.r) + sizeFit(p.it).h), 0)
  for (const p of order) {
    const s = sizeFit(p.it)
    const st = s.step!, sr = s.stepR!
    const maxC = Math.floor((cols - s.w) / st) * st
    let c = Math.min(Math.max(0, Math.round(p.c / st) * st), maxC)
    let r = p.r < 0 ? 0 : Math.round(p.r / sr) * sr
    if (p.r < 0) {
      // the first free spot from the top, reading row by row
      search: for (let rr = 0; rr < 4000; rr += sr) {
        for (let cc = 0; cc <= maxC; cc += st) if (fits(cc, rr, s)) { c = cc; r = rr; break search }
      }
    } else if (!fits(c, r, s)) {
      // the nearest free spot (higher up first when two are as near)
      let best: [number, number, number] | null = null
      for (let rr = 0; rr <= lowest + s.h + sr; rr += sr) {
        for (let cc = 0; cc <= maxC; cc += st) {
          if (!fits(cc, rr, s)) continue
          const d = (cc - c) ** 2 + (rr - r) ** 2
          if (!best || d < best[0] || (d === best[0] && rr < best[2])) best = [d, cc, rr]
        }
      }
      if (best) { c = best[1]; r = best[2] }
      else { r = Math.ceil(lowest / sr) * sr; c = 0 }       // nothing free: below everything
    }
    take(c, r, s)
    out.push({ it: p.it, c, r })
  }
  return out
}

/** items in this order, each in the first free spot from the top */
export const flow = (list: string[], sizeOf: SizeOf, cols: number): Placed[] =>
  settle(list.map(it => ({ it, c: 0, r: -1 })), sizeOf, cols)

/** the rows a page's items reach down to */
export const rowsUsed = (items: Placed[], sizeOf: SizeOf) => items.reduce((m, p) => Math.max(m, p.r + sizeOf(p.it).h), 0)

/** reading order (top to bottom, left to right), for re-laying a page out with a different number of columns */
export const inReadingOrder = (items: Placed[]) => [...items].sort((a, b) => a.r - b.r || a.c - b.c).map(p => p.it)
