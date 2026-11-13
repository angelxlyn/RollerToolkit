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
