import { Component, Suspense, memo, useEffect, useRef, useState, type ErrorInfo, type PointerEvent as RPointerEvent, type ReactNode } from 'react'
import { Minus, Square, Copy, X, AlertTriangle, RefreshCw } from 'lucide-react'
import { cn } from '../lib/utils'
import { APP_BY_ID, type AppId } from '../apps/registry'
import { AppIcon } from './AppIcon'
import { GuideButton } from '../components/Tutorial'
import { deskSize, MIN_H, MIN_W, useWindowManager, type Rect, type WinState } from './windowStore'

type Dir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: { dir: Dir; cls: string }[] = [
  { dir: 'n', cls: 'top-0 inset-x-2 h-1.5 cursor-n-resize' },
  { dir: 's', cls: 'bottom-0 inset-x-2 h-1.5 cursor-s-resize' },
  { dir: 'e', cls: 'right-0 inset-y-2 w-1.5 cursor-e-resize' },
  { dir: 'w', cls: 'left-0 inset-y-2 w-1.5 cursor-w-resize' },
  { dir: 'ne', cls: 'top-0 right-0 h-4 w-4 cursor-ne-resize' },
  { dir: 'nw', cls: 'top-0 left-0 h-4 w-4 cursor-nw-resize' },
  { dir: 'se', cls: 'bottom-0 right-0 h-4 w-4 cursor-se-resize' },
  { dir: 'sw', cls: 'bottom-0 left-0 h-4 w-4 cursor-sw-resize' },
]

function resized(start: Rect, dir: Dir, dx: number, dy: number): Rect {
  let { x, y, w, h } = start
  if (dir.includes('e')) w = Math.max(MIN_W, start.w + dx)
  if (dir.includes('s')) h = Math.max(MIN_H, start.h + dy)
  if (dir.includes('w')) { w = Math.max(MIN_W, start.w - dx); x = start.x + start.w - w }
  if (dir.includes('n')) { h = Math.max(MIN_H, start.h - dy); y = Math.max(0, start.y + start.h - h); h = start.y + start.h - y }
  return { x, y, w, h }
}

/** the app's file couldn't be fetched: almost always because the site was updated since this tab loaded it (the
 *  old file is gone). Only a reload helps, since the browser keeps the failed attempt. Wording varies by browser. */
const isStaleFile = (e: Error) =>
  /dynamically imported module|importing a module script failed|error loading dynamically imported module|unable to preload|failed to load module script/i.test(e.message)

/** Keeps one app's crash inside its own window. */
class AppErrorBoundary extends Component<{ title: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(`[${this.props.title}]`, error, info) }
  render() {
    if (!this.state.error) return this.props.children
    if (isStaleFile(this.state.error)) return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-center p-6">
        <RefreshCw className="h-8 w-8 text-purple-300" />
        <p className="text-white font-semibold">RollerToolkit has been updated.</p>
        <p className="text-xs text-slate-400 max-w-sm">Reload the page to open {this.props.title}. Your settings and saved data stay as they are.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-1 px-3 py-1.5 rounded-lg bg-purple-500 text-white text-sm hover:bg-purple-600">
          Reload
        </button>
      </div>
    )
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-center p-6">
        <AlertTriangle className="h-8 w-8 text-amber-400" />
        <p className="text-white font-semibold">{this.props.title} ran into a problem.</p>
        <p className="text-xs text-slate-400 max-w-sm">{this.state.error.message}</p>
        <button type="button" onClick={() => this.setState({ error: null })} className="mt-1 px-3 py-1.5 rounded-lg bg-purple-500 text-white text-sm hover:bg-purple-600">
          Try again
        </button>
      </div>
    )
  }
}

function WindowLoading() {
  return (
    <div className="h-full min-h-[160px] flex items-center justify-center">
      <div className="h-8 w-8 rounded-full border-2 border-purple-400/30 border-t-purple-300 animate-spin" />
    </div>
  )
}

/** The app itself. Created once per window so dragging the window never re-renders the app. */
export const AppBody = memo(function AppBody({ id }: { id: AppId }) {
  const App = APP_BY_ID[id].component
  return (
    <AppErrorBoundary title={APP_BY_ID[id].title}>
      <Suspense fallback={<WindowLoading />}><App /></Suspense>
    </AppErrorBoundary>
  )
})

/**
 * An app that starts only once it's needed: at once when it's shown, `after` ms later when it's only partly in view (a
 * desktop window behind the one in front), never while it's hidden (minimized, or another phone app). Once started it
 * stays, keeping its state. So reopening the site with several windows left open loads the one in front first, and
 * not everything at once.
 */
export function LazyAppBody({ id, show, after }: { id: AppId; show: boolean; after?: number }) {
  const [started, setStarted] = useState(show)
  useEffect(() => {
    if (started) return
    if (show) { setStarted(true); return }
    if (after == null) return
    const t = setTimeout(() => setStarted(true), after)
    return () => clearTimeout(t)
  }, [show, after, started])
  return started ? <AppBody id={id} /> : <WindowLoading />
}

export const WindowFrame = memo(function WindowFrame({ win, active, compact, loadAfter }: {
  win: WinState; active: boolean; compact: boolean
  /** a window behind the one in front: start its app this many ms after the site opens (undefined: when shown) */
  loadAfter?: number
}) {
  const wm = useWindowManager()
  const app = APP_BY_ID[win.id]
  // live rect while dragging/resizing; committed to the store on release
  const [live, setLive] = useState<Rect | null>(null)
  // fromMax: dragging a maximized window's title bar; it shrinks back to its earlier size once the mouse moves
  const gesture = useRef<{ kind: 'move' | Dir; sx: number; sy: number; start: Rect; fromMax?: boolean } | null>(null)

  const full = win.maximized || compact
  const d = deskSize()
  const rect = compact || (win.maximized && !live) ? { x: 0, y: 0, w: d.w, h: d.h } : live ?? win.rect

  const begin = (e: RPointerEvent<HTMLElement>, kind: 'move' | Dir) => {
    if (e.button !== 0 || compact) return
    if (kind === 'move' && (e.target as HTMLElement).closest('button')) return
    if (win.maximized && kind !== 'move') return   // no resizing a maximized window
    e.preventDefault()
    gesture.current = { kind, sx: e.clientX, sy: e.clientY, start: win.rect, fromMax: win.maximized }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ignore */ }
  }
  const move = (e: RPointerEvent) => {
    const g = gesture.current
    if (!g) return
    if (g.fromMax) {
      // like Windows: a few pixels of dragging restores the window to its earlier size, under the mouse,
      // keeping the cursor at the same spot along the title bar, then it carries on as a normal drag
      if (Math.abs(e.clientX - g.sx) + Math.abs(e.clientY - g.sy) < 6) return
      const size = win.rect
      const along = g.sx / Math.max(1, deskSize().w)
      const x = Math.round(Math.min(Math.max(e.clientX - along * size.w, -size.w + 80), deskSize().w - 80))
      const start = { ...size, x, y: Math.max(0, e.clientY - (g.sy - 0)) }
      gesture.current = { kind: 'move', sx: e.clientX, sy: e.clientY, start }
      setLive(start)
      wm.toggleMax(win.id)
      return
    }
    const dx = e.clientX - g.sx, dy = e.clientY - g.sy
    setLive(g.kind === 'move' ? { ...g.start, x: g.start.x + dx, y: Math.max(0, g.start.y + dy) } : resized(g.start, g.kind, dx, dy))
  }
  const end = () => {
    if (gesture.current && !gesture.current.fromMax && live) wm.setRect(win.id, live)
    gesture.current = null
    setLive(null)
  }

  return (
    <section
      role="dialog"
      aria-label={app.title}
      aria-hidden={win.minimized}
      data-window={win.id}
      onPointerDownCapture={() => { if (!active) wm.focus(win.id) }}
      className={cn(
        'absolute flex flex-col overflow-hidden bg-tint-0f0b17 border',
        full ? 'rounded-none' : 'rounded-xl',
        active
          ? 'border-fuchsia-400/50 shadow-[0_18px_50px_rgba(0,0,0,0.65),0_0_0_1px_rgb(var(--c-fuchsia-400)/0.15),0_0_28px_rgb(var(--c-purple-500)/0.25)]'
          : 'border-purple-900/70 shadow-[0_10px_30px_rgba(0,0,0,0.5)]',
        win.minimized && 'hidden',
      )}
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: 20 + win.z }}
    >
      {/* Title bar */}
      <header
        onPointerDown={e => begin(e, 'move')}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={e => { if (!compact && !(e.target as HTMLElement).closest('button')) wm.toggleMax(win.id) }}
        className={cn(
          'h-10 shrink-0 flex items-center gap-2 pl-3 pr-1 select-none border-b',
          full ? '' : 'cursor-grab active:cursor-grabbing',
          active
            ? 'bg-gradient-to-r from-violet-800 via-violet-600 to-fuchsia-700 border-fuchsia-300/30'
            : 'bg-gradient-to-r from-tint-2e2150 to-tint-3a2560 border-purple-900/60',
        )}
      >
        <AppIcon id={win.id} size={20} />
        <h2 className={cn('flex-1 truncate font-display font-bold tracking-wide text-[15px]', active ? 'text-white' : 'text-purple-200/70')}>
          {app.title}
        </h2>
        <GuideButton app={win.id} className="h-8 w-9 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white" />
        <button type="button" onClick={() => wm.minimize(win.id)} aria-label={`Minimize ${app.title}`} title="Minimize"
          className="h-8 w-9 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white">
          <Minus className="h-4 w-4" />
        </button>
        {!compact && (
          <button type="button" onClick={() => wm.toggleMax(win.id)} aria-label={win.maximized ? `Restore ${app.title}` : `Maximize ${app.title}`} title={win.maximized ? 'Restore' : 'Maximize'}
            className="h-8 w-9 flex items-center justify-center rounded-md text-white/80 hover:bg-white/15 hover:text-white">
            {win.maximized ? <Copy className="h-3.5 w-3.5 -scale-x-100" /> : <Square className="h-3.5 w-3.5" />}
          </button>
        )}
        <button type="button" onClick={() => wm.close(win.id)} aria-label={`Close ${app.title}`} title="Close"
          className="h-8 w-9 flex items-center justify-center rounded-md text-white/80 hover:bg-red-500 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* App content: started when first shown (or a moment after the site opens, behind another window), then kept
          while minimized, so it keeps its state */}
      <div className="flex-1 min-h-0 overflow-auto overscroll-contain p-3 sm:p-5 [scrollbar-gutter:stable]">
        <LazyAppBody id={win.id} show={active && !win.minimized} after={win.minimized || compact ? undefined : loadAfter} />
      </div>

      {/* Resize handles */}
      {!full && HANDLES.map(h => (
        <div
          key={h.dir}
          aria-hidden="true"
          className={cn('absolute z-10', h.cls)}
          onPointerDown={e => begin(e, h.dir)}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
      ))}
    </section>
  )
})
