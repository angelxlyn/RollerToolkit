import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Palette, ArrowDownAZ, RefreshCw } from 'lucide-react'
import { WallpaperLayer } from './Wallpaper'
import { DesktopIcons, cellsByName } from './DesktopIcons'
import { WindowFrame } from './WindowFrame'
import { Taskbar } from './Taskbar'
import { BonusQuestWidget } from './BonusQuestWidget'
import { PromoCodeWidget } from './PromoCodeWidget'
import { GoalWidget } from './GoalWidget'
import { WindowManagerProvider, useWindowManager, TASKBAR_H } from './windowStore'
import { PREF_ICON_CELLS, PREF_SHOW_WELCOME, readPref, usePref } from './prefs'
import type { AppId } from '../apps/registry'

/**
 * The desktop: four independent layers, bottom to top —
 * wallpaper, desktop icons, app windows, taskbar (+ Start menu).
 */
export default function Desktop({ initialApp }: { initialApp?: AppId }) {
  return (
    <WindowManagerProvider>
      <DesktopShell initialApp={initialApp} />
    </WindowManagerProvider>
  )
}

function useCompact() {
  const q = '(max-width: 767px)'
  const [compact, setCompact] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const on = () => setCompact(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return compact
}

function DesktopShell({ initialApp }: { initialApp?: AppId }) {
  const wm = useWindowManager()
  const navigate = useNavigate()
  const compact = useCompact()
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  // "Refresh" redraws the wallpaper and icons (open apps are left alone)
  const [refreshKey, setRefreshKey] = useState(0)
  const [, setCells] = usePref(PREF_ICON_CELLS, {})
  const started = useRef(false)

  // Startup: the Welcome window (unless turned off), then the app from an old link like /earnings
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (readPref(PREF_SHOW_WELCOME, true)) wm.open('welcome')
    if (initialApp) {
      wm.open(initialApp)
      navigate('/', { replace: true })
    }
  }, [initialApp, navigate, wm])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close) }
  }, [menu])

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-[#140a2e] text-white font-body select-none"
      onContextMenu={e => {
        // custom menu on the bare desktop only; apps keep the normal browser menu
        if ((e.target as HTMLElement).closest('[data-window], [data-desktop-icon], [data-start-menu], [data-desktop-widget]')) return
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY })
      }}
    >
      <div key={refreshKey} className={refreshKey ? 'absolute inset-0 animate-fade-in' : 'absolute inset-0'}>
        <WallpaperLayer />
        <DesktopIcons onOpen={wm.open} />
        {/* widgets: bonus quest top right; the promo code icon can be dragged anywhere */}
        <div className="absolute top-4 right-4 z-10 flex flex-col gap-3 select-text">
          <BonusQuestWidget />
        </div>
        <PromoCodeWidget />
        <GoalWidget />
      </div>

      {/* Windows layer */}
      <div className="absolute inset-x-0 top-0 z-20 pointer-events-none" style={{ bottom: TASKBAR_H }}>
        <div className="relative h-full w-full [&>*]:pointer-events-auto select-text">
          {wm.windows.map(w => (
            <WindowFrame key={w.id} win={w} active={wm.activeId === w.id} compact={compact} />
          ))}
        </div>
      </div>

      <Taskbar />

      {menu && (
        <div
          role="menu"
          className="fixed z-[1100] w-52 rounded-xl border border-fuchsia-400/40 bg-[#1b1033]/95 backdrop-blur-xl p-1 shadow-2xl"
          style={{ left: Math.min(menu.x, window.innerWidth - 216), top: Math.min(menu.y, window.innerHeight - TASKBAR_H - 130) }}
          onPointerDown={e => e.stopPropagation()}
        >
          {[
            { label: 'Sort icons by name', icon: ArrowDownAZ, run: () => setCells(cellsByName()) },
            { label: 'Refresh', icon: RefreshCw, run: () => setRefreshKey(k => k + 1) },
            { label: 'Personalize…', icon: Palette, run: () => wm.open('personalize') },
          ].map(item => (
            <button key={item.label} role="menuitem" type="button" onClick={() => { item.run(); setMenu(null) }}
              className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-slate-100 hover:bg-white/10">
              <item.icon className="h-4 w-4 text-fuchsia-300" />{item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
