import { useSyncExternalStore } from 'react'
import type { AppId } from '../apps/registry'

/**
 * The desktop's icon grid, shared by the shortcuts (DesktopIcons) and the widgets (useWidgetDrag), so a widget
 * sits in grid cells like an icon: shortcuts keep out of the cells a widget covers, and a widget icon and a
 * shortcut swap places when one is dropped on the other.
 */
export const DESK_PAD = 10
export type GridCell = { c: number; r: number }
export type GridRect = GridCell & { w: number; h: number }

const rects = new Map<string, GridRect>()
let snapshot: ReadonlyMap<string, GridRect> = new Map()
const listeners = new Set<() => void>()
const emit = () => { snapshot = new Map(rects); listeners.forEach(l => l()) }

/** a widget's cells on the desktop (null when it's hidden or gone) */
export function setWidgetRect(id: string, rect: GridRect | null) {
  const cur = rects.get(id)
  if (!rect) { if (cur) { rects.delete(id); emit() } return }
  if (cur && cur.c === rect.c && cur.r === rect.r && cur.w === rect.w && cur.h === rect.h) return
  rects.set(id, rect); emit()
}
export function useWidgetRects(): ReadonlyMap<string, GridRect> {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => snapshot)
}
export const inRect = (cell: GridCell, r: GridRect) => cell.c >= r.c && cell.c < r.c + r.w && cell.r >= r.r && cell.r < r.r + r.h
const overlap = (a: GridRect, b: GridRect) => a.c < b.c + b.w && b.c < a.c + a.w && a.r < b.r + b.h && b.r < a.r + a.h
/** the widget covering a cell (other than `except`) */
export function widgetAt(cell: GridCell, except?: string): { id: string; rect: GridRect } | null {
  for (const [id, rect] of rects) if (id !== except && inRect(cell, rect)) return { id, rect }
  return null
}
/** would this rect overlap another widget */
export const hitsWidget = (rect: GridRect, except: string) => [...rects].some(([id, r]) => id !== except && overlap(rect, r))

// moving each other: a widget asks the shortcuts to move one (and the other way round)
const widgetMovers = new Map<string, (cell: GridCell) => void>()
export function onWidgetMove(id: string, fn: (cell: GridCell) => void) {
  widgetMovers.set(id, fn)
  return () => { if (widgetMovers.get(id) === fn) widgetMovers.delete(id) }
}
export const moveWidget = (id: string, cell: GridCell) => widgetMovers.get(id)?.(cell)

let appCells: Partial<Record<AppId, GridCell>> = {}
let appMover: ((id: AppId, cell: GridCell) => void) | null = null
/** the shortcuts' cells and how to move one (set by DesktopIcons) */
export function setApps(cells: Partial<Record<AppId, GridCell>>, mover: ((id: AppId, cell: GridCell) => void) | null) { appCells = cells; appMover = mover }
export function appAt(cell: GridCell): AppId | null {
  for (const [id, c] of Object.entries(appCells)) if (c && c.c === cell.c && c.r === cell.r) return id as AppId
  return null
}
export const moveApp = (id: AppId, cell: GridCell) => appMover?.(id, cell)

// ── while testing: the grid's cells are drawn on the desktop while an icon or widget is being dragged ──
const DRAG_EVENT = 'rt-desk-drag'
let dragging = false
/** an icon or widget started (true) or stopped (false) being dragged */
export function setDeskDragging(on: boolean) {
  if (dragging === on) return
  dragging = on
  window.dispatchEvent(new CustomEvent(DRAG_EVENT, { detail: on }))
}
export function onDeskDragging(fn: (on: boolean) => void) {
  const h = (e: Event) => fn((e as CustomEvent<boolean>).detail)
  window.addEventListener(DRAG_EVENT, h)
  return () => window.removeEventListener(DRAG_EVENT, h)
}

// ── where each widget is drawn, in pixels: cards sit on half cells, so two can share a whole cell without touching;
// a drop is refused only when the cards really overlap ──
export type PxRect = { x: number; y: number; w: number; h: number }
const pxRects = new Map<string, PxRect>()
export function setWidgetPx(id: string, r: PxRect | null) { if (r) pxRects.set(id, r); else pxRects.delete(id) }
/** whether a widget drawn here would overlap another one (a pixel of slack, so neighbours can touch) */
export const overlapsWidget = (r: PxRect, except: string) => [...pxRects].some(([id, o]) =>
  id !== except && r.x < o.x + o.w - 1 && o.x < r.x + r.w - 1 && r.y < o.y + o.h - 1 && o.y < r.y + r.h - 1)
