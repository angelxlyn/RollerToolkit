import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, ChevronLeft, LayoutGrid, Minus, Plus, X } from 'lucide-react'
import { APPS, APP_BY_ID, isAppId, type AppId } from '../apps/registry'
import { AppIcon } from '../desktop/AppIcon'
import { GuideButton } from '../components/Tutorial'
import { LazyAppBody } from '../desktop/WindowFrame'
import { WallpaperLayer } from '../desktop/Wallpaper'
import { useWindowManager } from '../desktop/windowStore'
import { BonusQuestWidget } from '../desktop/BonusQuestWidget'
import { PromoCodeWidget } from '../desktop/PromoCodeWidget'
import { GoalWidget } from '../desktop/GoalWidget'
import { sortApps, useAppOrder, readStartApp } from '../desktop/prefs'
import { InPhoneShell } from './shellContext'
import { pathForApp } from '../lib/appRoutes'
import { setPageMeta } from '../lib/seo'
import { flow, inReadingOrder, rowsUsed, settle, type Placed, type Size } from './homeGrid'

/**
 * The phone and tablet version (any touch screen without a mouse): a home screen of pages you swipe between, and
 * each app full screen with a back button and an app switcher (instead of the desktop's windows and taskbar). It
 * uses the same window manager as the desktop, so the address, the "most used" counts and the page views work the
 * same; an app you leave stays open (as if minimized), so it comes back as you left it.
 *
 * The home pages are grids, like a phone: app icons take one cell, widgets half a row on tablets (a whole row on
 * phones) and a set number of rows, the clock 4 cells wide; empty cells are fine. Press and hold anything to
 * rearrange: drag it to any cell (what's there moves aside; hold it at the screen's edge to take it to the next or
 * previous page), ⇄ sends it to another page, − takes the clock or a widget off (Add puts it back). A page can be
 * added with the + by the dots; pages left empty go away when you tap Done. A page holds one screen: what no longer
 * fits after a change moves on to the next page.
 */
const HOME_APPS = APPS.filter(a => a.onDesktop || a.id === 'personalize')
const MAX_PAGES = 6
/** while testing: show the grid's cells while rearranging (turn off before release) */
const SHOW_GRID = true
const WIDGET_IDS = ['bonus_quest', 'promocode', 'goal'] as const
type WidgetId = typeof WIDGET_IDS[number]
const WIDGET_NAME: Record<WidgetId, string> = { bonus_quest: 'Bonus Quest', promocode: 'Promocode', goal: 'Goal' }
const WIDGET_EL: Record<WidgetId, () => JSX.Element> = {
  bonus_quest: () => <BonusQuestWidget inline />,
  promocode: () => <PromoCodeWidget inline />,
  goal: () => <GoalWidget inline />,
}
/** how many of the fine cells (half an icon) each one takes: the cards are laid out to fit these exactly */
const ROWS: Record<string, number> = { clock: 2, 'widget:bonus_quest': 2, 'widget:promocode': 2, 'widget:goal': 4 }
const CLOCK_W = 4

/** an item on a home page: an app ('app:earnings'), a widget ('widget:goal') or the clock */
type Item = string
const appItem = (id: AppId): Item => `app:${id}`
const widgetItem = (id: WidgetId): Item => `widget:${id}`
const CLOCK: Item = 'clock'
// (the time and date sit in the header now, beside the name, so they're no longer an item on the pages)
const ALL_ITEMS: Item[] = [...HOME_APPS.map(a => appItem(a.id)), ...WIDGET_IDS.map(widgetItem)]
const isApp = (it: Item) => it.startsWith('app:')
const removable = (it: Item) => !isApp(it)   // apps always stay on a page (moved, never taken off)
const itemName = (it: Item) => it === CLOCK ? 'Time and date'
  : it.startsWith('widget:') ? WIDGET_NAME[it.slice(7) as WidgetId] : APP_BY_ID[it.slice(4) as AppId]?.title ?? it

/** the saved home screen: where each item is on each page, for this many columns */
/** `rv`: rows per icon the layout was saved with (older layouts: 2) */
interface Layout { cols: number; rv?: number; pages: Placed[][]; hidden: Item[] }
/** rows per icon: fine rows, so a widget can be just as tall as its card (icons move half an icon at a time, the squares of the guide) */
const V = 8
const LS_LAYOUT = 'rollertoolkit_mobile_grid2'

/** the jiggle while rearranging (icons a bit more than the wide cards) */
const WIGGLE_CSS = '@keyframes rt-wiggle{from{transform:rotate(-2deg)}to{transform:rotate(2deg)}}@keyframes rt-wiggle-soft{from{transform:rotate(-.5deg)}to{transform:rotate(.5deg)}}'

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t) }, [])
  return now
}

type Begin = (e: { pointerId: number; clientX: number; clientY: number; currentTarget: EventTarget | null }) => void

export default function MobileShell({ initialApp }: { initialApp?: AppId }) {
  const wm = useWindowManager()
  const now = useClock()
  const started = useRef(false)

  // startup: the app chosen to open at start (About unless changed in Personalize; or none), then the app from the address on top of it
  useEffect(() => {
    if (started.current) return
    started.current = true
    const start = readStartApp()
    if (isAppId(start) && start !== initialApp) wm.open(start, { silent: true })
    if (initialApp) wm.open(initialApp)
  }, [initialApp, wm])

  const front: AppId | null = wm.activeId && wm.windows.some(w => w.id === wm.activeId && !w.minimized) ? wm.activeId : null
  const openApps = wm.windows.filter(w => w.id !== front)
  // the switcher's order, the user's choice (shared with the desktop's Start menu): A–Z or most used
  const [appOrder, setAppOrder] = useAppOrder()

  // the address follows the app on screen; opening an app from the home screen adds a step to the browser's
  // history, so the phone's Back button (or swipe) returns to the home screen instead of leaving the site
  const firstSync = useRef(true)
  useEffect(() => {
    setPageMeta(front)   // what search engines show for this page
    const path = pathForApp(front)
    const st = window.history.state as { rtApp?: AppId; rtPushed?: boolean } | null
    if (front) {
      if (st?.rtApp) window.history.replaceState({ ...st, rtApp: front }, '', path)
      else if (firstSync.current) window.history.replaceState({ rtApp: front, rtPushed: false }, '', path)
      else window.history.pushState({ rtApp: front, rtPushed: true }, '', path)
    } else if (st?.rtApp) {
      if (st.rtPushed) window.history.back()
      else window.history.replaceState(null, '', path)
    }
    if (!firstSync.current && performance.now() > 3000) window.va?.('pageview', { path })
    firstSync.current = false
  }, [front])
  const frontRef = useRef(front)
  frontRef.current = front
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if ((e.state as { rtApp?: AppId } | null)?.rtApp) return
      if (frontRef.current) wm.minimize(frontRef.current)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [wm])

  // ── the grid's measures: tablets get more columns (6 upright, 8 sideways) and widgets two to a row ──
  const [screenW, setScreenW] = useState(() => window.innerWidth)
  useEffect(() => { const on = () => setScreenW(window.innerWidth); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on) }, [])
  const tablet = screenW >= 600
  const cols = screenW >= 1000 ? 8 : tablet ? 6 : 4
  const widgetSpan = tablet ? cols / 2 : cols
  // tablets are held further away and have bigger screens, so their icons are bigger (like an iPad's home screen)
  const ICON = tablet ? 76 : 56
  const ROW_H = tablet ? 132 : 96
  const GAP_X = tablet ? 16 : 8
  const GAP_Y = tablet ? 24 : 16
  // the grid itself is twice as fine (half an icon each way), so widgets and the clock can sit in between, e.g. in
  // the middle of the screen; icons cover 2 × 2 of these and move 2 at a time, so they stay lined up
  const TRACKS = cols * 2
  const GX = GAP_X / 2, GY = GAP_Y / 2
  /** one fine row: the row gap is part of the rows (a widget's cell keeps it free at its bottom) */
  const RU = ROW_H / V

  // each widget is as tall as it needs: its card is measured at its natural height and given the fewest rows that
  // hold it, so there's no big empty space under it (and it grows if its content does)
  const [fit, setFit] = useState<Record<string, number>>({})
  const sizeOf = useCallback((it: Item): Size =>
    isApp(it) ? { w: 2, h: V, step: 2, stepR: V / 2 } : { w: it === CLOCK ? CLOCK_W : widgetSpan * 2, h: fit[it] ?? (ROWS[it] ?? 2) * V / 2 }, [widgetSpan, fit])

  // ── the layout ──
  /** a saved layout, made right for these columns: unknown items dropped, missing ones added (apps and the clock
   *  on page 1, widgets on page 2), and laid out again in reading order if it was saved for other columns */
  const fixLayout = useCallback((saved: Partial<Layout> | null): Layout => {
    const seen = new Set<Item>()
    const rawPages = Array.isArray(saved?.pages) && saved!.pages!.length ? saved!.pages! : null
    const count = Math.min(MAX_PAGES, Math.max(1, rawPages ? rawPages.length : 2))
    let pages: Placed[][] = Array.from({ length: count }, (_, i) => (Array.isArray(rawPages?.[i]) ? rawPages![i] : [])
      .filter((p): p is Placed => !!p && typeof p.it === 'string' && ALL_ITEMS.includes(p.it) && !seen.has(p.it) && (seen.add(p.it), true))
      .map(p => ({ it: p.it, c: Number(p.c) || 0, r: Number(p.r) || 0 })))
    // saved with coarser rows: scale the rows to these
    const was = Number(saved?.rv) || 2
    if (was !== V) pages = pages.map(pg => pg.map(q => ({ ...q, r: Math.round(q.r * V / was) })))
    if (saved?.cols !== TRACKS) pages = pages.map(pg => flow(inReadingOrder(pg), sizeOf, TRACKS))
    const hidden = (Array.isArray(saved?.hidden) ? saved!.hidden! : []).filter((it): it is Item => ALL_ITEMS.includes(it) && removable(it) && !seen.has(it) && (seen.add(it), true))
    for (const it of ALL_ITEMS) {
      if (seen.has(it)) continue
      const p = isApp(it) || it === CLOCK || pages.length < 2 ? 0 : 1
      // the clock starts at the top, in the middle
      pages[p].push(it === CLOCK ? { it, c: Math.floor((TRACKS - CLOCK_W) / 2), r: 0 } : { it, c: 0, r: -1 })
    }
    return { cols: TRACKS, rv: V, pages: pages.map(pg => settle(pg, sizeOf, TRACKS, pg.some(p => p.it === CLOCK && p.r === 0) ? [CLOCK] : [])), hidden }
  }, [TRACKS, sizeOf])
  const [layout, setLayoutState] = useState<Layout>(() => {
    let saved: Partial<Layout> | null = null
    try { saved = JSON.parse(localStorage.getItem(LS_LAYOUT) ?? 'null') } catch { /* fresh */ }
    return fixLayout(saved)
  })
  const setLayout = useCallback((next: Layout) => {
    setLayoutState(next)
    try { localStorage.setItem(LS_LAYOUT, JSON.stringify(next)) } catch { /* ignore */ }
  }, [])
  // the columns changed (the tablet turned): lay the pages out again
  useEffect(() => { if (layout.cols !== TRACKS) setLayout(fixLayout(layout)) }, [TRACKS]) // eslint-disable-line react-hooks/exhaustive-deps
  // the widget sizes changed (a phone turned into a tablet layout): move what overlaps out of the way
  useEffect(() => {
    setLayout({ ...layout, pages: layout.pages.map(pg => settle(pg, sizeOf, TRACKS)) })
  }, [widgetSpan, fit]) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const next: Record<string, number> = {}
    for (const [it, cell] of itemEls.current) {
      if (isApp(it) || it === CLOCK) continue
      const wrap = cell.firstElementChild as HTMLElement | null
      const card = wrap?.firstElementChild as HTMLElement | null
      if (!wrap || !card) continue
      const was = [wrap.style.height, card.style.height]
      wrap.style.height = 'auto'; card.style.height = 'auto'
      const h = card.getBoundingClientRect().height
      wrap.style.height = was[0]; card.style.height = was[1]
      if (h > 0) next[it] = Math.max(1, Math.ceil((h + GY - 0.5) / RU))
    }
    if (Object.keys(next).some(k => next[k] !== fit[k])) setFit(f => ({ ...f, ...next }))
  })
  const pageCount = layout.pages.length
  const pageOf = (lay: Layout, it: Item) => lay.pages.findIndex(pg => pg.some(p => p.it === it))

  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [moving, setMoving] = useState<{ it: Item; from: number } | null>(null)   // the "move to page" sheet
  const [page, setPage] = useState(0)

  /** take an item off a page and put it in the first free cell of another (`to` = the page count makes a new page) */
  const placeOn = (lay: Layout, it: Item, to: number): Layout => {
    const pages = to >= lay.pages.length ? [...lay.pages, []] : [...lay.pages]
    return {
      ...lay,
      pages: pages.map((pg, j) => {
        const without = pg.filter(p => p.it !== it)
        return j === to ? settle([...without, { it, c: 0, r: -1 }], sizeOf, TRACKS) : without
      }),
    }
  }
  const moveTo = (it: Item, to: number) => {
    setLayout(placeOn(layout, it, to))
    setMoving(null)
    setPage(to)
    requestFit()
  }
  const addPage = () => {
    if (pageCount >= MAX_PAGES) return
    setLayout({ ...layout, pages: [...layout.pages, []] })
    setPage(pageCount)
  }
  const takeOff = (it: Item) =>
    setLayout({ ...layout, pages: layout.pages.map(pg => pg.filter(p => p.it !== it)), hidden: [...layout.hidden, it] })
  const putBack = (it: Item) => {
    setLayout({ ...placeOn({ ...layout, hidden: layout.hidden.filter(x => x !== it) }, it, page) })
    setAdding(false)
    requestFit()
  }

  useEffect(() => { if (front) { setEditing(false); setAdding(false) } }, [front])
  useEffect(() => {
    if (editing) return
    setAdding(false); setMoving(null); setDrag(null)
  }, [editing])
  useEffect(() => {
    if (editing) return
    // outside rearranging there are no empty pages (Done, or a page left empty some other way, such as an item that's
    // no longer on the home screen): they go away (one always stays)
    const kept = layout.pages.filter(pg => pg.length > 0)
    if (kept.length !== layout.pages.length) {
      setLayout({ ...layout, pages: kept.length ? kept : [[]] })
      setPage(pg => Math.min(pg, Math.max(0, kept.length - 1)))
    }
  }, [editing, layout]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── the pages: swipe sideways (finger, or dragging with a mouse); up and down still scrolls the page. A swipe of
  // a quarter of the screen, or a quick flick, turns the page; a click after a swipe is ignored ──
  const [dragX, setDragX] = useState(0)
  const gesture = useRef<{ id: number; x: number; y: number; t: number; horizontal: boolean | null } | null>(null)
  const swallowClick = useRef(false)
  const goToPage = (i: number) => setPage(Math.max(0, Math.min(pageCount - 1, i)))
  const swipe = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (liveRef.current.drag) return
      if ((e.target as HTMLElement).closest('input, textarea, select, [role="listbox"]')) return
      gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), horizontal: null }
      swallowClick.current = false
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = gesture.current
      if (!g || g.id !== e.pointerId) return
      if (liveRef.current.drag) { gesture.current = null; setDragX(0); return }
      const dx = e.clientX - g.x, dy = e.clientY - g.y
      if (g.horizontal === null) {
        if (Math.hypot(dx, dy) < 10) return
        g.horizontal = Math.abs(dx) > Math.abs(dy)
        if (!g.horizontal) { gesture.current = null; return }     // up/down: let the page scroll
        e.currentTarget.setPointerCapture(e.pointerId)
      }
      const atEdge = (page === 0 && dx > 0) || (page === pageCount - 1 && dx < 0)   // past the ends it only gives a little
      setDragX(atEdge ? dx / 4 : dx)
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = gesture.current
      gesture.current = null
      if (!g || !g.horizontal) return
      const dx = e.clientX - g.x
      const fast = Math.abs(dx) / Math.max(1, performance.now() - g.t) > 0.5
      if (Math.abs(dx) > window.innerWidth / 4 || (fast && Math.abs(dx) > 30)) goToPage(page + (dx < 0 ? 1 : -1))
      setDragX(0)
      swallowClick.current = true
    },
    onPointerCancel: () => { gesture.current = null; setDragX(0) },
    onClickCapture: (e: React.MouseEvent) => {
      if (swallowClick.current) { e.preventDefault(); e.stopPropagation(); swallowClick.current = false }
    },
  }

  // press and hold (half a second, without moving) starts rearranging and picks that item up
  const hold = useRef<{ timer: number; x: number; y: number; id: number } | null>(null)
  const cancelHold = () => { if (hold.current) { clearTimeout(hold.current.timer); hold.current = null } }
  const holdToEdit = (begin: Begin) => ({
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (editing || (e.pointerType === 'mouse' && e.button !== 0)) return
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      cancelHold()
      const el = e.currentTarget, pointerId = e.pointerId
      hold.current = {
        x: e.clientX, y: e.clientY, id: pointerId,
        timer: window.setTimeout(() => {
          const h = hold.current
          hold.current = null
          if (!h) return
          gesture.current = null; setDragX(0)             // stop the page swipe
          setEditing(true)
          navigator.vibrate?.(15)
          begin({ pointerId, clientX: h.x, clientY: h.y, currentTarget: el })
        }, 500),
      }
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const h = hold.current
      if (h && h.id === e.pointerId && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) cancelHold()
    },
    onPointerUp: cancelHold,
    onPointerCancel: cancelHold,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),   // no "copy / open in new tab" menu on a long press
  })

  // ── a page holds one screen ──
  const pageBoxes = useRef<(HTMLDivElement | null)[]>([])
  const gridEls = useRef<(HTMLDivElement | null)[]>([])
  /** how many rows fit on a page without scrolling (clear of the page dots) */
  const rowsFit = (p: number) => {
    const box = pageBoxes.current[p], grid = gridEls.current[p]
    if (!box || !grid) return 99
    const top = grid.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop
    return Math.max(V, Math.floor((box.clientHeight - top - 56 + GY) / RU))
  }
  // after a change: what reaches below the bottom moves to the next page (a new one if needed); with all pages
  // full the last page scrolls and a note says so
  const [fitTick, setFitTick] = useState(0)
  const requestFit = () => setFitTick(t => t + 1)
  const [note, setNote] = useState<string | null>(null)
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 2600); return () => clearTimeout(t) }, [note])
  useLayoutEffect(() => {
    if (!fitTick) return
    for (let p = 0; p < layout.pages.length; p++) {
      const max = rowsFit(p)
      const over = layout.pages[p].filter(q => q.r > 0 && q.r + sizeOf(q.it).h > max)
      if (!over.length) continue
      if (p === layout.pages.length - 1 && layout.pages.length >= MAX_PAGES) {
        setNote(`All ${MAX_PAGES} pages are full, so page ${MAX_PAGES} scrolls.`)
        return
      }
      const pages = p === layout.pages.length - 1 ? [...layout.pages, []] : [...layout.pages]
      pages[p] = pages[p].filter(q => !over.includes(q))
      pages[p + 1] = settle([...pages[p + 1], ...over.map(q => ({ ...q, c: 0, r: -1 }))], sizeOf, TRACKS)
      setLayout({ ...layout, pages })
      setFitTick(t => t + 1)                                  // check again (the next page may overflow now)
      return
    }
  }, [fitTick]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── dragging: the item floats under the finger and its cell follows (what's there moves aside, and goes back if
  // the item moves on); held at the left or right edge it goes to that page (past the last, a new one) ──
  const rootRef = useRef<HTMLDivElement | null>(null)
  const itemEls = useRef(new Map<Item, HTMLElement>())
  type Drag = { it: Item; pointer: number; offX: number; offY: number; x: number; y: number; w: number; h: number; base: Placed[]; cell: string }
  const [drag, setDrag] = useState<Drag | null>(null)
  const liveRef = useRef({ layout, page, drag })
  liveRef.current = { layout, page, drag }
  const edgeTimer = useRef<{ dir: number; t: number } | null>(null)
  const clearEdge = () => { if (edgeTimer.current) { clearTimeout(edgeTimer.current.t); edgeTimer.current = null } }
  const startDrag = (it: Item, e: { pointerId: number; clientX: number; clientY: number }) => {
    const el = itemEls.current.get(it)
    if (!el) return
    const r = el.getBoundingClientRect()
    const lay = liveRef.current.layout
    const p = pageOf(lay, it)
    const me = lay.pages[p]?.find(q => q.it === it)
    try { rootRef.current?.setPointerCapture(e.pointerId) } catch { /* fine without */ }
    setDrag({ it, pointer: e.pointerId, offX: e.clientX - r.left, offY: e.clientY - r.top, x: e.clientX, y: e.clientY, w: r.width, h: r.height,
      base: (lay.pages[p] ?? []).filter(q => q.it !== it), cell: me ? `${me.c},${me.r}` : '' })
  }
  useEffect(() => {
    if (!drag) return
    const turnPage = (dir: number) => {
      edgeTimer.current = null
      const { layout: lay, drag: d } = liveRef.current
      if (!d) return
      const from = pageOf(lay, d.it)
      const to = from + dir
      if (to < 0 || to >= MAX_PAGES) return
      const pages = to >= lay.pages.length ? [...lay.pages, []] : [...lay.pages]
      pages[from] = d.base                                      // the page it leaves goes back to how it was
      const base = pages[to].filter(q => q.it !== d.it)
      pages[to] = settle([...base, { it: d.it, c: 0, r: -1 }], sizeOf, TRACKS)
      setLayout({ ...lay, pages })
      setDrag({ ...d, base, cell: '' })
      setPage(to)
      navigator.vibrate?.(8)
    }
    const move = (e: PointerEvent) => {
      const { layout: lay, drag: d } = liveRef.current
      if (!d || e.pointerId !== d.pointer) return
      e.preventDefault()
      const next = { ...d, x: e.clientX, y: e.clientY }
      // at an edge: turn the page after a moment
      const dir = e.clientX < 28 ? -1 : e.clientX > window.innerWidth - 28 ? 1 : 0
      if (dir === 0) clearEdge()
      else if (!edgeTimer.current || edgeTimer.current.dir !== dir) { clearEdge(); edgeTimer.current = { dir, t: window.setTimeout(() => turnPage(dir), 550) } }
      // the cell under the item's top-left corner (rounded to the nearest)
      const p = pageOf(lay, d.it)
      const grid = gridEls.current[p]
      if (grid && dir === 0) {
        const g = grid.getBoundingClientRect()
        const colW = (g.width - GX * (TRACKS - 1)) / TRACKS
        const s = sizeOf(d.it)
        const st = s.step ?? 1
        const snap = (v: number) => Math.round(v / st) * st
        const sr = s.stepR ?? st
        const snapR = (v: number) => Math.round(v / sr) * sr
        const c = Math.max(0, Math.min(Math.floor((TRACKS - Math.min(TRACKS, s.w)) / st) * st, snap((e.clientX - d.offX - g.left) / (colW + GX))))
        const r = Math.max(0, Math.min(Math.floor(Math.max(0, rowsFit(p) - s.h) / sr) * sr, snapR((e.clientY - d.offY - g.top) / RU)))
        const cell = `${c},${r}`
        if (cell !== d.cell) {
          next.cell = cell
          setLayout({ ...lay, pages: lay.pages.map((pg, j) => (j === p ? settle([...d.base, { it: d.it, c, r }], sizeOf, TRACKS, [d.it]) : pg)) })
        }
      }
      setDrag(next)
    }
    const up = (e: PointerEvent) => {
      const d = liveRef.current.drag
      if (!d || e.pointerId !== d.pointer) return
      clearEdge()
      setDrag(null)
      requestFit()
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      clearEdge()
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
  }, [drag?.it, drag?.pointer, TRACKS, sizeOf]) // eslint-disable-line react-hooks/exhaustive-deps

  // how far the wallpaper reaches: half a screen more for each extra page (at most two and a half screens)
  const wallSpan = Math.min(2.5, 1 + 0.5 * (pageCount - 1))
  const wallStep = pageCount > 1 ? ((wallSpan - 1) * screenW) / (pageCount - 1) : 0
  const shellInfo = useMemo(() => ({ wallSpan, pageCount }), [wallSpan, pageCount])

  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  /** the small round buttons on an item while rearranging */
  const badge = (label: string, onClick: () => void, Icon: typeof X, cls: string) => (
    <button type="button" aria-label={label} title={label}
      onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onClick() }}
      className={`grid h-6 w-6 place-items-center rounded-full shadow-md ring-2 ring-black/30 active:scale-90 ${cls}`}>
      <Icon className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  )

  const itemRef = (it: Item) => (el: HTMLElement | null) => { if (el) itemEls.current.set(it, el); else itemEls.current.delete(it) }
  /** what an item looks like (also the copy that floats under the finger while it's dragged) */
  const itemFace = (it: Item, i: number, wiggle: boolean): JSX.Element | null => {
    if (isApp(it)) {
      const id = it.slice(4) as AppId
      if (!isAppId(id)) return null
      const a = APP_BY_ID[id]
      return (
        <span className="flex flex-col items-center gap-1.5"
          style={wiggle ? { animation: `rt-wiggle .14s ${(i % 3) * 0.05}s ease-in-out infinite alternate` } : undefined}>
          <AppIcon id={id} size={ICON} />
          <span className={`line-clamp-2 font-semibold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)] ${tablet ? 'text-[13px]' : 'text-[11px]'}`}>{a.label ?? a.title}</span>
          {/* open (you left it, it's as you left it) */}
          <span className={`h-1 w-1 rounded-full ${wm.windows.some(w => w.id === id) ? 'bg-white' : 'bg-transparent'}`} />
        </span>
      )
    }
    const content = it === CLOCK ? (
      <div className="flex h-full flex-col items-center justify-center overflow-hidden text-center">
        <p className={`whitespace-nowrap font-display font-bold leading-none tabular-nums drop-shadow ${tablet ? 'text-5xl' : 'text-4xl'}`}>{time}</p>
        <p className="mt-1.5 truncate text-xs text-purple-100/90 drop-shadow sm:text-sm">{date}</p>
      </div>
    ) : WIDGET_EL[it.slice(7) as WidgetId]()
    return (
      <div className="h-full" style={wiggle ? { animation: `rt-wiggle-soft .16s ${(i % 3) * 0.05}s ease-in-out infinite alternate` } : undefined}>
        {content}
      </div>
    )
  }

  const renderItem = (q: Placed, i: number, p: number) => {
    const { it } = q
    const s = sizeOf(it)
    const held = drag?.it === it                                   // its cell stays empty while it's dragged
    const wiggle = editing && !held
    const place = { gridColumn: `${q.c + 1} / span ${Math.min(TRACKS, s.w)}`, gridRow: `${q.r + 1} / span ${s.h}`, ...(isApp(it) ? {} : { paddingBottom: GY }) }
    const badges = editing && !held && (
      <div className="absolute -left-1 -top-1 z-20 flex gap-1">
        {removable(it) && badge(`Remove ${itemName(it)}`, () => takeOff(it), Minus, 'bg-slate-200 text-slate-900')}
        {badge(`Move ${itemName(it)} to another page`, () => setMoving({ it, from: p }), ArrowLeftRight, 'bg-fuchsia-400 text-white')}
      </div>
    )
    if (isApp(it)) {
      const id = it.slice(4) as AppId
      if (!isAppId(id)) return null
      return (
        <div key={it} ref={itemRef(it)} className={`relative ${held ? 'opacity-0' : ''}`} style={place} title={APP_BY_ID[id].title}>
          <button type="button"
            onClick={() => { if (!editing) wm.open(id) }}
            {...(editing
              ? { onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => { e.stopPropagation(); startDrag(it, e) }, onContextMenu: (e: React.MouseEvent) => e.preventDefault() }
              : holdToEdit(ev => startDrag(it, ev)))}
            className={`flex w-full select-none flex-col items-center gap-1.5 rounded-xl p-1 text-center [-webkit-touch-callout:none] ${editing ? 'touch-none' : 'active:scale-95 active:bg-white/10'}`}>
            {itemFace(it, i, wiggle)}
          </button>
          {badges}
        </div>
      )
    }
    // the clock and the widgets: fixed sizes in cells, the cards made to fit them
    return (
      <div key={it} ref={itemRef(it)} className={`relative ${held ? 'opacity-0' : ''}`} style={place} {...(editing ? {} : holdToEdit(ev => startDrag(it, ev)))}>
        {itemFace(it, i, wiggle)}
        {/* while rearranging, the whole card is a handle (its buttons and boxes don't react) */}
        {editing && (
          <div className="absolute inset-0 z-10 touch-none rounded-2xl" onContextMenu={e => e.preventDefault()}
            onPointerDown={e => { e.stopPropagation(); startDrag(it, e) }} />
        )}
        {badges}
      </div>
    )
  }

  /** while testing: the grid's cells behind the items when rearranging (half an icon each; icons cover 2 × 2), and a
   *  dashed line where the page ends */
  const gridGuide = (p: number, items: Placed[]) => {
    const fit = rowsFit(p)
    const rows = Math.max(fit, rowsUsed(items, sizeOf) + V)
    return (
      <>
        <div aria-hidden className="pointer-events-none absolute inset-0 grid" style={{ ...gridStyle, rowGap: GY, gridTemplateRows: `repeat(${Math.ceil(rows / (V / 2))}, ${RU * V / 2 - GY}px)` }}>
          {Array.from({ length: Math.ceil(rows / (V / 2)) * TRACKS }, (_, k) => (
            <div key={k} className="rounded-[3px] border border-white/15 bg-white/[0.03]" />
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-amber-300/80"
          style={{ top: fit * RU - GY / 2 }}>
          <span className="absolute right-0 -top-5 rounded bg-amber-300/90 px-1.5 text-[10px] font-bold text-black">page ends</span>
        </div>
      </>
    )
  }

  /** every app, for the app switcher */
  const [switcher, setSwitcher] = useState(false)
  useEffect(() => { setSwitcher(false) }, [front])
  const gridStyle = useMemo(() => ({ gridTemplateColumns: `repeat(${TRACKS}, minmax(0, 1fr))`, gridAutoRows: `${RU}px`, columnGap: GX, rowGap: 0 }), [TRACKS, RU, GX])

  return (
    <div ref={rootRef} className="fixed inset-0 overflow-hidden bg-tint-140a2e font-body text-white">
      <style>{WIGGLE_CSS}</style>

      {/* home screen: pages you swipe between, like a phone (dots at the bottom) */}
      <div className={`absolute inset-0 ${front ? 'invisible' : ''}`} aria-hidden={!!front}>
        {/* the wallpaper is wider than the screen and pans a little with each page (like a phone), so a wide picture
            shows across the pages instead of only its middle */}
        <div className="absolute inset-y-0 left-0" style={{
          width: `${wallSpan * 100}%`,
          transform: `translateX(${-page * wallStep + dragX * (wallStep / Math.max(1, screenW))}px)`,
          transition: dragX ? 'none' : 'transform 280ms cubic-bezier(.2,.8,.2,1)',
        }}>
          <WallpaperLayer cover />
        </div>
        <div className="absolute inset-0 overflow-hidden bg-black/25" {...swipe}>
          <div className="flex h-full" style={{ transform: `translateX(calc(${-page * 100}% + ${dragX}px))`, transition: dragX ? 'none' : 'transform 280ms cubic-bezier(.2,.8,.2,1)' }}>
            {layout.pages.map((items, p) => (
              <div key={p} ref={el => { pageBoxes.current[p] = el }} className="h-full w-full shrink-0 touch-pan-y overflow-y-auto overscroll-contain">
                <div className={`mx-auto flex min-h-full flex-col pb-16 ${tablet ? 'max-w-5xl px-8' : 'max-w-md px-4'}`} style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}>
                  {p === 0 && (
                    <header className="flex items-center gap-3 px-1">
                      <img src="/icons/favicon-96.png" alt="" className="h-11 w-11 object-contain" />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-lg font-bold leading-tight">RollerToolkit</p>
                        <p className="text-xs text-purple-200/80">Tools for RollerCoin</p>
                      </div>
                      {/* (Add / Done take this corner while rearranging) */}
                      <div className={`shrink-0 text-right ${editing ? 'invisible' : ''}`}>
                        <p className={`whitespace-nowrap font-display font-bold leading-tight tabular-nums drop-shadow ${tablet ? 'text-2xl' : 'text-xl'}`}>{time}</p>
                        <p className="whitespace-nowrap text-xs text-purple-100/90 drop-shadow">{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
                      </div>
                    </header>
                  )}
                  {editing && p !== 0 && <div className="h-10" />/* room for Add / Done */}
                  <div ref={el => { gridEls.current[p] = el }} className="relative mt-5 grid"
                    style={{ ...gridStyle, minHeight: editing ? (rowsUsed(items, sizeOf) + V) * RU : undefined }}>
                    {SHOW_GRID && editing && gridGuide(p, items)}
                    {items.map((q, i) => renderItem(q, i, p))}
                    {items.length === 0 && (
                      <p style={{ gridColumn: `1 / span ${TRACKS}` }} className="self-start rounded-2xl border border-dashed border-white/20 p-6 text-center text-sm text-purple-100/70">
                        {editing ? 'Drag an icon or widget to the edge of the screen to bring it here, or use ⇄. Empty pages go away when you tap Done.' : 'Nothing here yet: press and hold an icon to rearrange.'}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {editing && (
          <div className="absolute right-4 z-40 flex gap-2" style={{ top: 'max(1rem, env(safe-area-inset-top))' }}>
            {layout.hidden.length > 0 && (
              <div className="relative">
                <button type="button" onClick={() => setAdding(a => !a)}
                  className="flex items-center gap-1 rounded-full bg-white/20 px-3 py-1.5 text-sm font-bold text-white shadow-lg backdrop-blur active:scale-95">
                  <Plus className="h-4 w-4" />Add
                </button>
                {adding && (
                  <div className="absolute right-0 top-full mt-2 w-48 rounded-xl border border-fuchsia-400/40 bg-tint-1b1033/95 p-1 shadow-2xl backdrop-blur-xl">
                    {layout.hidden.map(it => (
                      <button key={it} type="button" onClick={() => putBack(it)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-white/10">
                        <Plus className="h-3.5 w-3.5 text-fuchsia-300" />{itemName(it)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <button type="button" onClick={() => setEditing(false)}
              className="rounded-full bg-white px-4 py-1.5 text-sm font-bold text-violet-900 shadow-lg active:scale-95">
              Done
            </button>
          </div>
        )}

        {/* the page dots (tap one to go there); while rearranging, + adds a page */}
        <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="pointer-events-auto flex items-center gap-1">
            {layout.pages.map((_, i) => (
              <button key={i} type="button" onClick={() => goToPage(i)} aria-label={`Page ${i + 1}`} aria-current={page === i}
                className="grid h-5 w-5 place-items-center">
                <span className={`block h-2 rounded-full shadow-[0_0_3px_rgba(0,0,0,0.6)] transition-all ${page === i ? 'w-5 bg-white' : 'w-2 bg-white/50'}`} />
              </button>
            ))}
            {editing && pageCount < MAX_PAGES && (
              <button type="button" onClick={addPage} aria-label="Add a page" title="Add a page"
                className="ml-1 grid h-6 w-6 place-items-center rounded-full bg-white/20 text-white active:scale-90">
                <Plus className="h-3.5 w-3.5" strokeWidth={3} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* the dragged item, under the finger */}
      {drag && (
        <div className="pointer-events-none fixed z-[60] scale-105 drop-shadow-2xl" style={{ left: drag.x - drag.offX, top: drag.y - drag.offY, width: drag.w, height: isApp(drag.it) ? undefined : drag.h }}>
          {isApp(drag.it)
            ? <div className="flex flex-col items-center gap-1.5 p-1 text-center">{itemFace(drag.it, 0, false)}</div>
            : itemFace(drag.it, 0, false)}
        </div>
      )}
      {note && (
        <div className="pointer-events-none fixed inset-x-0 z-[70] flex justify-center px-6" style={{ bottom: 'max(3rem, calc(env(safe-area-inset-bottom) + 2.5rem))' }}>
          <p className="rounded-xl bg-black/80 px-4 py-2 text-center text-sm text-white shadow-lg">{note}</p>
        </div>
      )}

      {/* "move to page": the pages there are, or a new one */}
      {moving && !front && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end bg-black/60" onClick={() => setMoving(null)}>
          <div className="rounded-t-3xl border-t border-fuchsia-400/30 bg-tint-1b1033 px-4 pt-3"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/25" />
            <p className="mb-3 text-sm font-semibold">Move <span className="text-fuchsia-200">{itemName(moving.it)}</span> to</p>
            <div className="grid grid-cols-3 gap-2 pb-2">
              {layout.pages.map((_, i) => (
                <button key={i} type="button" disabled={i === moving.from} onClick={() => moveTo(moving.it, i)}
                  className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5 text-sm font-semibold active:scale-95 disabled:opacity-35">
                  Page {i + 1}{i === moving.from ? ' (here)' : ''}
                </button>
              ))}
              {pageCount < MAX_PAGES && (
                <button type="button" onClick={() => moveTo(moving.it, pageCount)}
                  className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-fuchsia-400/50 px-3 py-2.5 text-sm font-semibold text-fuchsia-100 active:scale-95">
                  <Plus className="h-4 w-4" />New page
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* the apps: the one in front fills the screen; an app starts when it's first shown, then stays mounted (hidden)
          so it keeps its state */}
      {wm.windows.map(w => (
        <section key={w.id} className={`absolute inset-0 flex flex-col bg-tint-140a2e ${w.id === front ? '' : 'hidden'}`} aria-label={APP_BY_ID[w.id].title}>
          <header className="flex shrink-0 items-center gap-1 border-b border-fuchsia-300/20 bg-gradient-to-r from-violet-800 via-violet-600 to-fuchsia-700 pr-1"
            style={{ paddingTop: 'env(safe-area-inset-top)' }}>
            <button type="button" onClick={() => wm.minimize(w.id)} aria-label="Back to home"
              className="grid h-12 w-11 place-items-center text-white active:bg-white/15">
              <ChevronLeft className="h-6 w-6" />
            </button>
            <AppIcon id={w.id} size={22} />
            <h2 className="ml-1.5 flex-1 truncate font-display text-base font-bold">{APP_BY_ID[w.id].title}</h2>
            <GuideButton app={w.id} className="grid h-10 w-10 place-items-center rounded-lg text-white/90 active:bg-white/15 [&>svg]:h-5 [&>svg]:w-5" />
            <button type="button" onClick={() => setSwitcher(true)} aria-label="Other apps" title="Other apps"
              className="grid h-10 w-10 place-items-center rounded-lg text-white/90 active:bg-white/15">
              <LayoutGrid className="h-5 w-5" />
            </button>
            <button type="button" onClick={() => wm.close(w.id)} aria-label={`Close ${APP_BY_ID[w.id].title}`}
              className="grid h-10 w-10 place-items-center rounded-lg text-white/80 active:bg-white/15">
              <X className="h-5 w-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 select-text overflow-y-auto overflow-x-hidden overscroll-contain p-2.5" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
            <InPhoneShell.Provider value={shellInfo}><LazyAppBody id={w.id} show={w.id === front} /></InPhoneShell.Provider>
          </div>
        </section>
      ))}

      {/* the app switcher: jump to another app without going home (the one you leave stays open) */}
      {switcher && front && (
        <div className="absolute inset-0 z-50 flex flex-col justify-end bg-black/60" onClick={() => setSwitcher(false)}>
          <div className="max-h-[80%] overflow-y-auto rounded-t-3xl border-t border-fuchsia-400/30 bg-tint-1b1033 px-4 pt-3"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={e => e.stopPropagation()}>
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/25" />
            {openApps.length > 0 && (
              <>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-purple-200/80">Open</p>
                <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
                  {openApps.map(w => (
                    <div key={w.id} className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-black/25 py-1.5 pl-2 pr-1">
                      <button type="button" onClick={() => wm.focus(w.id)} className="flex items-center gap-2 text-sm font-semibold">
                        <AppIcon id={w.id} size={24} />{APP_BY_ID[w.id].title}
                      </button>
                      <button type="button" onClick={() => wm.close(w.id)} aria-label={`Close ${APP_BY_ID[w.id].title}`}
                        className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white">
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            <div className="mb-2 flex items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-purple-200/80">All apps</p>
              <div className="ml-auto flex rounded-full bg-white/10 p-0.5 text-[11px] font-semibold" role="group" aria-label="Order">
                {([['az', 'A–Z'], ['used', 'Most used']] as const).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setAppOrder(k)} aria-pressed={appOrder === k}
                    className={`rounded-full px-2.5 py-1 ${appOrder === k ? 'bg-white text-violet-900' : 'text-purple-100/80'}`}>{l}</button>
                ))}
              </div>
            </div>
            <div className="grid gap-x-2 gap-y-4 pb-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
              {/* A–Z, or most used first (the rest and ties A–Z) */}
              {sortApps(HOME_APPS.filter(a => a.id !== front), appOrder).map(a => (
                <button key={a.id} type="button" onClick={() => wm.open(a.id)}
                  className="flex flex-col items-center gap-1.5 rounded-xl p-1 text-center active:scale-95 active:bg-white/10">
                  <AppIcon id={a.id} size={48} />
                  <span className="line-clamp-2 text-[11px] font-semibold leading-tight">{a.label ?? a.title}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
