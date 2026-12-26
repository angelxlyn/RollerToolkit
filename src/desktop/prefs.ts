import { useCallback, useEffect, useState } from 'react'

/** Small helper: a piece of state kept in localStorage (and shared between components via an event). */
const EVENT = 'rt-pref-change'

export function readPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch { return fallback }
}

export function usePref<T>(key: string, fallback: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => readPref(key, fallback))
  useEffect(() => {
    const onChange = (e: Event) => {
      if ((e as CustomEvent<string>).detail === key) setValue(readPref(key, fallback))
    }
    window.addEventListener(EVENT, onChange)
    return () => window.removeEventListener(EVENT, onChange)
    // fallback is a constant for each key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const set = useCallback((v: T) => {
    setValue(v)
    try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* storage unavailable */ }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }))
  }, [key])
  return [value, set]
}

export const PREF_WALLPAPER = 'rt_desktop_wallpaper'
export const PREF_SHOW_WELCOME = 'rt_desktop_show_welcome'
/** The app that opens with RollerToolkit (an app id, or 'none'). Before this choice existed there was only an on/off
 *  for About (PREF_SHOW_WELCOME), so a visitor who had turned About off starts with 'none'. */
export const PREF_START_APP = 'rt_desktop_start_app'
export const START_NONE = 'none'
/** which layout: 'auto' follows the device (touch → tablet, mouse or trackpad → desktop); 'desktop' / 'tablet' keep
 *  one whatever the device says (a Surface, a touchscreen laptop, an iPad with a keyboard) */
export const PREF_LAYOUT = 'rt_layout'
export type LayoutPref = 'auto' | 'desktop' | 'tablet'
/** the one-time note about that choice was closed (About's note and the desktop's share it) */
export const PREF_TIP_START_APP = 'rt_tip_start_app_seen'
const startFallback = () => (readPref(PREF_SHOW_WELCOME, true) ? 'welcome' : START_NONE)
export function readStartApp(): string {
  return readPref<string | null>(PREF_START_APP, null) || startFallback()
}
export function useStartApp(): [string, (v: string) => void] {
  const [v, set] = usePref<string | null>(PREF_START_APP, null)
  return [v || startFallback(), set]
}
export const PREF_ICON_CELLS = 'rt_desktop_icon_cells'
/** 'fit' = whole picture visible (sides blurred if the screen shape differs), 'fill' = cover the screen */
export const PREF_WALLPAPER_FIT = 'rt_desktop_wallpaper_fit'
export type WallpaperFit = 'fit' | 'fill'

/** Desktop "View": icon size and whether icons are shown (apps and widget icons; pinned widget cards stay) */
export const PREF_ICON_SIZE = 'rt_desktop_icon_size'
export const PREF_SHOW_ICONS = 'rt_desktop_show_icons'
export type IconSize = 'small' | 'medium' | 'large'
export const ICON_SIZES: Record<IconSize, { icon: number; cellW: number; cellH: number; label: number }> = {
  small:  { icon: 40, cellW: 84,  cellH: 92,  label: 11 },
  medium: { icon: 56, cellW: 100, cellH: 112, label: 12 },
  large:  { icon: 72, cellW: 120, cellH: 134, label: 13 },
}
/** the desktop's edge padding and taskbar height (as in deskGrid and windowStore; repeated here so this file needs
 *  no imports from them) */
const DESK_EDGE = 10, BAR_H = 52
function useWindowSize() {
  const [size, setSize] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setSize(s => (s.w === window.innerWidth && s.h === window.innerHeight ? s : { w: window.innerWidth, h: window.innerHeight }))
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return size
}
/** the side of a desktop grid cell: square (at least as big as the icon size's cell), stretched a little so a whole
 *  number of cells fills the screen's width exactly; what's left at the bottom (less than a cell) stays empty */
/** the smallest square each icon size needs (the icon and a label line or two) */
const SQUARE: Record<IconSize, number> = { small: 84, medium: 100, large: 108 }
export function deskCellSide(size: IconSize, winW = window.innerWidth) {
  const base = SQUARE[size] ?? SQUARE.medium
  const availW = Math.max(base, winW - DESK_EDGE * 2)
  return availW / Math.max(1, Math.floor(availW / base))
}
/** how many rows of cells fit above the taskbar */
export const deskRows = (side: number, winH = window.innerHeight) => Math.max(1, Math.floor((winH - BAR_H - DESK_EDGE * 2) / side))
/** how many rows of fine (half) cells fit above the taskbar (one more than twice the rows when half a cell is left) */
export const deskHalfRows = (side: number, winH = window.innerHeight) => Math.max(2, Math.floor((winH - BAR_H - DESK_EDGE * 2) / (side / 2)))
/** the current desktop icon size, and the grid's square cells (`cellW` = `cellH`); `half` is the fine cell widget
 *  cards snap to and are sized in, like the phone home screen */
export function useIconSize() {
  const [size] = usePref<IconSize>(PREF_ICON_SIZE, 'medium')
  const s = ICON_SIZES[size] ?? ICON_SIZES.medium
  const win = useWindowSize()
  const side = deskCellSide(size, win.w)
  return { ...s, cellW: side, cellH: side, half: { w: side / 2, h: side / 2 }, rows: deskRows(side, win.h), halfRows: deskHalfRows(side, win.h), btnW: side - 8, btnH: s.cellH - 20 }
}
/** a widget card's size on the desktop: about the size asked (in px), rounded to whole fine (half) cells (the width to
 *  the nearest, the height up, so the content always fits), a little smaller than its cells so a gap shows. So a card
 *  is about the same size whatever the icon size, and still sits exactly on the grid */
export const CARD_INSET = 4
export const cardPx = (half: { w: number; h: number }, wantW: number, wantH: number) => {
  const w = Math.max(2, Math.round((wantW + CARD_INSET * 2) / half.w))
  const h = Math.max(1, Math.ceil((wantH + CARD_INSET * 2) / half.h))
  return { width: w * half.w - CARD_INSET * 2, height: h * half.h - CARD_INSET * 2 }
}
export function useShowIcons() { return usePref<boolean>(PREF_SHOW_ICONS, true)[0] }

/** how many seconds each app has been used: its window in front, not minimized, with the tab showing
 *  (for "Sort by › Most used"); kept in this browser */
export const PREF_APP_TIME = 'rt_desktop_app_time'
export function addAppTime(id: string, seconds: number) {
  const t = readPref<Record<string, number>>(PREF_APP_TIME, {})
  t[id] = (t[id] ?? 0) + seconds
  try { localStorage.setItem(PREF_APP_TIME, JSON.stringify(t)) } catch { /* ignore */ }
}

/** how many times each app was opened (now only a tie-breaker for "Most used"); kept in this browser */
export const PREF_APP_OPENS = 'rt_desktop_app_opens'
export function countAppOpen(id: string) {
  const counts = readPref<Record<string, number>>(PREF_APP_OPENS, {})
  counts[id] = (counts[id] ?? 0) + 1
  try { localStorage.setItem(PREF_APP_OPENS, JSON.stringify(counts)) } catch { /* ignore */ }
}

/** Fill-screen wallpaper: which part of each picture shows (CSS object-position, in %), by wallpaper id */
export const PREF_WALLPAPER_POS = 'rt_desktop_wallpaper_pos'
/** the phone / tablet home screen's own choice of which part shows (its wallpaper spans the pages), by wallpaper id */
export const PREF_WALLPAPER_POS_PHONE = 'rt_phone_wallpaper_pos'
/** x, y: which part shows (CSS object-position, %); zoom: 1 = just covers the screen, 2 = twice as big */
export type FocusPoint = { x: number; y: number; zoom?: number }

/** style for a filled wallpaper picture: the chosen part, zoomed in around that same point (never leaves gaps) */
export const focusStyle = (f?: FocusPoint) => {
  const x = f?.x ?? 50, y = f?.y ?? 50, z = Math.max(1, f?.zoom ?? 1)
  return { objectPosition: `${x}% ${y}%`, transform: z > 1 ? `scale(${z})` : undefined, transformOrigin: `${x}% ${y}%` }
}

/** the order of the app lists (Start menu, the phone's app switcher): A–Z or most used; one choice for both */
export const PREF_APP_ORDER = 'rollertoolkit_app_order'
export type AppOrder = 'az' | 'used'
export function useAppOrder() { return usePref<AppOrder>(PREF_APP_ORDER, 'az') }
/** apps in that order: A–Z, or most used first (time in front, then times opened; ties A–Z) */
export function sortApps<T extends { id: string; title: string; label?: string }>(list: T[], order: AppOrder): T[] {
  const name = (a: T) => a.label ?? a.title
  if (order !== 'used') return [...list].sort((a, b) => name(a).localeCompare(name(b)))
  const time = readPref<Record<string, number>>(PREF_APP_TIME, {})
  const opens = readPref<Record<string, number>>(PREF_APP_OPENS, {})
  return [...list].sort((a, b) => (time[b.id] ?? 0) - (time[a.id] ?? 0) || (opens[b.id] ?? 0) - (opens[a.id] ?? 0) || name(a).localeCompare(name(b)))
}
