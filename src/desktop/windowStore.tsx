import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react'
import { APP_BY_ID, isAppId, type AppId } from '../apps/registry'
import { addAppTime as addLocalTime, countAppOpen as countLocalOpen } from './prefs'
import { recordAppOpen, recordAppTime } from '../lib/appUsage'

/** a use counts here (this browser's "Most used") and in everyone's totals (the admin's "Most used tools") */
const countAppOpen = (id: AppId) => { countLocalOpen(id); recordAppOpen(id) }
const addAppTime = (id: AppId, seconds: number) => { addLocalTime(id, seconds); recordAppTime(id, seconds) }

/**
 * Window manager: which apps are open, where their windows are, which one
 * is in front. Pure state; the desktop components only read it and send actions.
 */

export const TASKBAR_H = 52

export interface Rect { x: number; y: number; w: number; h: number }
export interface WinState {
  id: AppId
  rect: Rect
  minimized: boolean
  maximized: boolean
  z: number
}
interface State { windows: WinState[]; activeId: AppId | null; zTop: number }

type Action =
  | { type: 'open'; id: AppId }
  | { type: 'focus'; id: AppId }
  | { type: 'close'; id: AppId }
  | { type: 'minimize'; id: AppId }
  | { type: 'toggleMax'; id: AppId }
  | { type: 'setRect'; id: AppId; rect: Rect }
  | { type: 'clampAll' }

const LS_WINDOWS = 'rt_desktop_windows'
// the smallest a window can be resized to: room for every app's narrowest layout (the Earnings Calculator's
// switch, chart and collapse buttons on one row, for example)
export const MIN_W = 420
export const MIN_H = 400

export function deskSize() {
  return { w: window.innerWidth, h: Math.max(200, window.innerHeight - TASKBAR_H) }
}

/** Keep a window on screen: at least its title bar stays reachable. */
export function clampRect(r: Rect): Rect {
  const d = deskSize()
  const w = Math.min(Math.max(MIN_W, r.w), d.w)
  const h = Math.min(Math.max(MIN_H, r.h), d.h)
  const x = Math.min(Math.max(r.x, 120 - w), d.w - 120)
  const y = Math.min(Math.max(r.y, 0), d.h - 40)
  return { x, y, w, h }
}

/**
 * Fully on screen: moved in from whichever edge it hangs over, and only made smaller if it's bigger than the screen.
 * Used whenever a window is shown again (the site reopening, a restore from the taskbar, the browser window resized):
 * a window dragged half off the edge, or saved on a bigger screen, comes back whole instead of stuck at the edge.
 */
function onScreen(r: Rect): Rect {
  const d = deskSize()
  const w = Math.min(Math.max(MIN_W, r.w), d.w), h = Math.min(Math.max(MIN_H, r.h), d.h)
  return { w, h, x: Math.max(0, Math.min(r.x, d.w - w)), y: Math.max(0, Math.min(r.y, d.h - h)) }
}

function defaultRect(id: AppId, openCount: number): Rect {
  const d = deskSize()
  const { w: pw, h: ph } = APP_BY_ID[id].size
  const w = Math.min(pw, d.w - 24), h = Math.min(ph, d.h - 24)
  const step = (openCount % 6) * 28
  const x = Math.max(8, Math.min(Math.round((d.w - w) / 2) + step - 70, d.w - w - 8))
  // a new window opens fully above the taskbar (the cascade step never pushes its bottom under it)
  const y = Math.max(8, Math.min(Math.round((d.h - h) / 2) + step - 40, d.h - h - 8))
  return clampRect({ x, y, w, h })
}

function topVisible(windows: WinState[], except?: AppId): AppId | null {
  const vis = windows.filter(w => !w.minimized && w.id !== except).sort((a, b) => b.z - a.z)
  return vis[0]?.id ?? null
}

function reducer(s: State, a: Action): State {
  const find = (id: AppId) => s.windows.find(w => w.id === id)
  switch (a.type) {
    case 'open': {
      const z = s.zTop + 1
      if (find(a.id)) {
        return { ...s, zTop: z, activeId: a.id, windows: s.windows.map(w => (w.id === a.id ? { ...w, minimized: false, z, rect: w.minimized ? onScreen(w.rect) : w.rect } : w)) }
      }
      const win: WinState = { id: a.id, rect: defaultRect(a.id, s.windows.length), minimized: false, maximized: false, z }
      return { windows: [...s.windows, win], activeId: a.id, zTop: z }
    }
    case 'focus': {
      const w0 = find(a.id)
      if (!w0 || (s.activeId === a.id && !w0.minimized)) return s
      const z = s.zTop + 1
      return { ...s, zTop: z, activeId: a.id, windows: s.windows.map(w => (w.id === a.id ? { ...w, minimized: false, z, rect: w.minimized ? onScreen(w.rect) : w.rect } : w)) }
    }
    case 'close': {
      const windows = s.windows.filter(w => w.id !== a.id)
      return { ...s, windows, activeId: s.activeId === a.id ? topVisible(windows) : s.activeId }
    }
    case 'minimize': {
      const windows = s.windows.map(w => (w.id === a.id ? { ...w, minimized: true } : w))
      return { ...s, windows, activeId: s.activeId === a.id ? topVisible(windows, a.id) : s.activeId }
    }
    case 'toggleMax': {
      const z = s.zTop + 1
      return { ...s, zTop: z, activeId: a.id, windows: s.windows.map(w => (w.id === a.id ? { ...w, maximized: !w.maximized, minimized: false, z } : w)) }
    }
    case 'setRect':
      return { ...s, windows: s.windows.map(w => (w.id === a.id ? { ...w, rect: clampRect(a.rect) } : w)) }
    case 'clampAll':
      return { ...s, windows: s.windows.map(w => ({ ...w, rect: onScreen(w.rect) })) }
  }
}

function loadState(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_WINDOWS) || 'null')
    if (Array.isArray(raw?.windows)) {
      const windows: WinState[] = raw.windows
        .filter((w: WinState) => isAppId(w?.id) && w.rect && Number.isFinite(w.rect.x))
        .map((w: WinState, i: number) => ({ id: w.id, rect: onScreen(w.rect), minimized: !!w.minimized, maximized: !!w.maximized, z: i + 1 }))
      return { windows, activeId: topVisible(windows), zTop: windows.length }
    }
  } catch { /* first visit or storage unavailable */ }
  return { windows: [], activeId: null, zTop: 0 }
}

interface WindowManager {
  windows: WinState[]
  activeId: AppId | null
  /** `silent`: opened by the site itself (e.g. Welcome at startup), so it doesn't count as a use */
  open: (id: AppId, opts?: { silent?: boolean }) => void
  focus: (id: AppId) => void
  close: (id: AppId) => void
  minimize: (id: AppId) => void
  toggleMax: (id: AppId) => void
  setRect: (id: AppId, rect: Rect) => void
  /** Taskbar click: restore if minimized, minimize if already in front, else bring to front */
  toggleFromTaskbar: (id: AppId) => void
}

const Ctx = createContext<WindowManager | null>(null)

export function WindowManagerProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, () => {
    // keep windows in the order they were stacked
    const s = loadState()
    return s
  })

  // remember open windows and where they are (z order kept by array order)
  useEffect(() => {
    try {
      const ordered = [...state.windows].sort((a, b) => a.z - b.z)
      localStorage.setItem(LS_WINDOWS, JSON.stringify({ windows: ordered }))
    } catch { /* storage unavailable */ }
  }, [state.windows])

  useEffect(() => {
    const onResize = () => dispatch({ type: 'clampAll' })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // time used per app ("Most used"): the window in front, not minimized, while the tab is showing
  const inFront = useRef<AppId | null>(null)
  inFront.current = state.activeId && state.windows.some(w => w.id === state.activeId && !w.minimized) ? state.activeId : null
  useEffect(() => {
    const STEP = 15
    const t = setInterval(() => {
      if (inFront.current && document.visibilityState === 'visible' && document.hasFocus()) addAppTime(inFront.current, STEP)
    }, STEP * 1000)
    return () => clearInterval(t)
  }, [])

  const toggleFromTaskbar = useCallback((id: AppId) => {
    const w = state.windows.find(x => x.id === id)
    if (!w) { countAppOpen(id); return dispatch({ type: 'open', id }) }
    if (!w.minimized && state.activeId === id) dispatch({ type: 'minimize', id })
    else dispatch({ type: 'focus', id })
  }, [state.windows, state.activeId])

  const api = useMemo<WindowManager>(() => ({
    windows: state.windows,
    activeId: state.activeId,
    open: (id, opts) => { if (!opts?.silent) countAppOpen(id); dispatch({ type: 'open', id }) },
    focus: id => dispatch({ type: 'focus', id }),
    close: id => dispatch({ type: 'close', id }),
    minimize: id => dispatch({ type: 'minimize', id }),
    toggleMax: id => dispatch({ type: 'toggleMax', id }),
    setRect: (id, rect) => dispatch({ type: 'setRect', id, rect }),
    toggleFromTaskbar,
  }), [state.windows, state.activeId, toggleFromTaskbar])

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useWindowManager() {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useWindowManager must be used inside <WindowManagerProvider>')
  return ctx
}

/** For app code that can also run outside the desktop (returns null there). */
export function useOptionalWindowManager() {
  return useContext(Ctx)
}
