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
/** the current desktop icon size (and a widget icon's button box, which matches a desktop icon cell) */
export function useIconSize() {
  const [size] = usePref<IconSize>(PREF_ICON_SIZE, 'medium')
  const s = ICON_SIZES[size] ?? ICON_SIZES.medium
  return { ...s, btnW: s.cellW - 8, btnH: s.cellH - 20 }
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
/** x, y: which part shows (CSS object-position, %); zoom: 1 = just covers the screen, 2 = twice as big */
export type FocusPoint = { x: number; y: number; zoom?: number }

/** style for a filled wallpaper picture: the chosen part, zoomed in around that same point (never leaves gaps) */
export const focusStyle = (f?: FocusPoint) => {
  const x = f?.x ?? 50, y = f?.y ?? 50, z = Math.max(1, f?.zoom ?? 1)
  return { objectPosition: `${x}% ${y}%`, transform: z > 1 ? `scale(${z})` : undefined, transformOrigin: `${x}% ${y}%` }
}
