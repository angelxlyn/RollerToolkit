import { memo, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { cn } from '../lib/utils'
import { APPS, type AppId } from '../apps/registry'
import { AppIcon } from './AppIcon'
import { PREF_ICON_CELLS, PREF_ICON_SIZE, PREF_APP_OPENS, PREF_APP_TIME, readPref, usePref, useIconSize, useShowIcons, deskCellSide, deskRows, CARD_INSET, type IconSize } from './prefs'
import { TASKBAR_H } from './windowStore'
import { DESK_PAD, useWidgetRects, widgetAt, moveWidget, setApps, inRect, setDeskDragging, type GridRect } from './deskGrid'

/**
 * Desktop shortcuts on a snap grid. Drag (mouse/pen) to rearrange; positions are saved.
 * Double-click (or tap on touch screens, or Enter) opens the app.
 */
const PAD = DESK_PAD   // cell size comes from the desktop's icon size (View: small / medium / large)
type Cell = { c: number; r: number }

const DESKTOP_APPS = APPS.filter(a => a.onDesktop)

function useDeskRows(cellH: number) {
  const calc = () => Math.max(1, Math.floor((window.innerHeight - TASKBAR_H - PAD * 2) / cellH))
  const [rows, setRows] = useState(calc)
  useEffect(() => {
    setRows(calc())
    const on = () => setRows(calc())
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [cellH]) // eslint-disable-line react-hooks/exhaustive-deps
  return rows
}

/** Saved cells where valid and free; everything else flows into the next free cell, column by column.
 *  Cells a widget covers aren't free: a shortcut there moves aside (and comes back when the widget leaves). */
function layoutCells(saved: Partial<Record<AppId, Cell>>, rows: number, widgets: ReadonlyMap<string, GridRect> = new Map()): Record<AppId, Cell> {
  const taken = new Set<string>()
  for (const w of widgets.values()) for (let c = w.c; c < w.c + w.w; c++) for (let r = w.r; r < w.r + w.h; r++) taken.add(`${c},${r}`)
  const out = {} as Record<AppId, Cell>
  for (const a of DESKTOP_APPS) {
    const s = saved[a.id]
    if (s && s.r >= 0 && s.r < rows && s.c >= 0 && !taken.has(`${s.c},${s.r}`)) {
      out[a.id] = s; taken.add(`${s.c},${s.r}`)
    }
  }
  let i = 0
  for (const a of DESKTOP_APPS) {
    if (out[a.id]) continue
    while (taken.has(`${Math.floor(i / rows)},${i % rows}`)) i++
    out[a.id] = { c: Math.floor(i / rows), r: i % rows }
    taken.add(`${out[a.id].c},${out[a.id].r}`)
  }
  return out
}

/** shortcuts in this order, filling columns top to bottom */
function cellsInOrder(sorted: typeof DESKTOP_APPS): Partial<Record<AppId, Cell>> {
  const rows = deskRows(deskCellSide(readPref<IconSize>(PREF_ICON_SIZE, 'medium')))
  return Object.fromEntries(sorted.map((a, i) => [a.id, { c: Math.floor(i / rows), r: i % rows }]))
}
const byName = (a: typeof DESKTOP_APPS[number], b: typeof DESKTOP_APPS[number]) => (a.label ?? a.title).localeCompare(b.label ?? b.title)

/** Sort by › Name: A–Z */
export function cellsByName() { return cellsInOrder([...DESKTOP_APPS].sort(byName)) }

/** Sort by › Most used: the apps used longest first (time in front), then most opened, then A–Z */
export function cellsByUse() {
  const time = readPref<Record<string, number>>(PREF_APP_TIME, {})
  const opens = readPref<Record<string, number>>(PREF_APP_OPENS, {})
  return cellsInOrder([...DESKTOP_APPS].sort((a, b) =>
    (time[b.id] ?? 0) - (time[a.id] ?? 0) || (opens[b.id] ?? 0) - (opens[a.id] ?? 0) || byName(a, b)))
}

export const DesktopIcons = memo(function DesktopIcons({ onOpen }: { onOpen: (id: AppId) => void }) {
  const { icon: ICON, cellW: CELL_W, cellH: CELL_H, label: LABEL } = useIconSize()
  const show = useShowIcons()
  const rows = useDeskRows(CELL_H)
  const [saved, setSaved] = usePref<Partial<Record<AppId, Cell>>>(PREF_ICON_CELLS, {})
  const widgets = useWidgetRects()
  const cells = useMemo(() => layoutCells(saved, rows, widgets), [saved, rows, widgets])
  // let the widgets see the shortcuts and move one (a widget icon dropped on a shortcut swaps with it)
  const cellsRef = useRef(cells)
  cellsRef.current = cells
  useEffect(() => {
    setApps(cells, (id, cell) => setSaved({ ...cellsRef.current, [id]: cell }))
  }, [cells, setSaved])
  useEffect(() => () => setApps({}, null), [])
  const [selected, setSelected] = useState<AppId | null>(null)
  const [drag, setDrag] = useState<{ id: AppId; x: number; y: number } | null>(null)
  const press = useRef<{ id: AppId; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null)
  const lastClick = useRef<{ id: AppId; t: number } | null>(null)

  // click on the bare desktop clears the selection
  useEffect(() => {
    const clear = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('[data-desktop-icon]')) setSelected(null)
    }
    window.addEventListener('pointerdown', clear)
    return () => window.removeEventListener('pointerdown', clear)
  }, [])

  const onPointerDown = (e: RPointerEvent<HTMLButtonElement>, id: AppId) => {
    if (e.button !== 0) return
    setSelected(id)
    if (e.pointerType === 'touch') return // tap opens; no dragging on touch screens
    const cell = cells[id]
    press.current = { id, sx: e.clientX, sy: e.clientY, ox: PAD + cell.c * CELL_W + CARD_INSET, oy: PAD + cell.r * CELL_H + CARD_INSET, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: RPointerEvent) => {
    const p = press.current
    if (!p) return
    const dx = e.clientX - p.sx, dy = e.clientY - p.sy
    if (!p.moved && Math.hypot(dx, dy) < 5) return
    p.moved = true
    setDeskDragging(true)
    setDrag({ id: p.id, x: p.ox + dx, y: p.oy + dy })
  }
  const onPointerUp = (e: RPointerEvent, id: AppId) => {
    const p = press.current
    press.current = null
    setDeskDragging(false)
    if (e.pointerType === 'touch') { onOpen(id); return }
    if (p?.moved && drag) {
      const maxCol = Math.max(0, Math.floor((window.innerWidth - PAD * 2) / CELL_W) - 1)
      const c = Math.min(maxCol, Math.max(0, Math.round((drag.x - PAD) / CELL_W)))
      const r = Math.min(rows - 1, Math.max(0, Math.round((drag.y - PAD) / CELL_H)))
      const next: Partial<Record<AppId, Cell>> = { ...cells }
      // onto a widget: a widget icon swaps places with it; a pinned card (several cells) can't take it
      const w = widgetAt({ c, r })
      if (w && (w.rect.w > 1 || w.rect.h > 1 || inRect(cells[id], w.rect))) { setDrag(null); return }
      if (w) moveWidget(w.id, cells[id])
      const other = DESKTOP_APPS.find(a => a.id !== id && cells[a.id].c === c && cells[a.id].r === r)
      if (other) next[other.id] = cells[id] // swap places
      next[id] = { c, r }
      setSaved(next)
      setDrag(null)
      return
    }
    setDrag(null)
    // double-click detection (works with pointer capture)
    const now = Date.now()
    if (lastClick.current && lastClick.current.id === id && now - lastClick.current.t < 450) {
      lastClick.current = null
      onOpen(id)
    } else {
      lastClick.current = { id, t: now }
    }
  }

  if (!show) return null
  return (
    <div className="absolute inset-x-0 top-0 z-10 pointer-events-none" style={{ bottom: TASKBAR_H }} role="list" aria-label="Desktop">
      {DESKTOP_APPS.map(app => {
        const cell = cells[app.id]
        const isDrag = drag?.id === app.id
        // inside its cell, with the same small margin as the widget cards
        const left = isDrag ? drag.x : PAD + cell.c * CELL_W + CARD_INSET
        const top = isDrag ? drag.y : PAD + cell.r * CELL_H + CARD_INSET
        const isSel = selected === app.id
        return (
          <button
            key={app.id}
            type="button"
            role="listitem"
            data-desktop-icon
            title={`${app.title} (double-click to open)`}
            onPointerDown={e => onPointerDown(e, app.id)}
            onPointerMove={onPointerMove}
            onPointerUp={e => onPointerUp(e, app.id)}
            onPointerCancel={() => { press.current = null; setDrag(null) }}
            onKeyDown={e => { if (e.key === 'Enter') onOpen(app.id) }}
            onContextMenu={e => e.preventDefault()}
            className={cn(
              'pointer-events-auto absolute flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 select-none touch-manipulation',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300',
              isSel ? 'bg-fuchsia-300/20 ring-1 ring-fuchsia-200/50' : 'hover:bg-white/10',
              isDrag ? 'z-20 opacity-80 cursor-grabbing' : 'transition-[left,top] duration-150',
            )}
            style={{ left, top, width: CELL_W - 8 }}
          >
            <AppIcon id={app.id} size={ICON} />
            <span style={{ fontSize: LABEL }} className="leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)] line-clamp-2">
              {app.label ?? app.title}
            </span>
          </button>
        )
      })}
    </div>
  )
})
