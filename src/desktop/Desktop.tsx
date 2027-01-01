import { useEffect, useMemo, useRef, useState } from 'react'
import { setPageMeta } from '../lib/seo'
import { Palette, ArrowDownAZ, ArrowUpDown, RefreshCw, Check, ChevronRight, LayoutGrid, Flame, Power } from 'lucide-react'
import { WallpaperLayer } from './Wallpaper'
import { DesktopIcons, cellsByName, cellsByUse } from './DesktopIcons'
import { WindowFrame } from './WindowFrame'
import { Taskbar } from './Taskbar'
import { BonusQuestWidget } from './BonusQuestWidget'
import { PromoCodeWidget } from './PromoCodeWidget'
import { GoalWidget } from './GoalWidget'
import { WindowManagerProvider, useWindowManager, TASKBAR_H } from './windowStore'
import { PREF_ICON_CELLS, PREF_ICON_SIZE, PREF_SHOW_ICONS, PREF_START_APP, PREF_TIP_START_APP, PREF_LAYOUT, readStartApp, useStartApp, usePref, type IconSize, type LayoutPref } from './prefs'
import { isAppId, START_OPTIONS, type AppId } from '../apps/registry'
import { pathForApp } from '../lib/appRoutes'
import { useUpdateAvailable } from '../lib/updateCheck'
import MobileShell from '../mobile/MobileShell'
import { DESK_PAD, onDeskDragging } from './deskGrid'
import { useIconSize } from './prefs'

/**
 * The desktop: four independent layers, bottom to top —
 * wallpaper, desktop icons, app windows, taskbar (+ Start menu).
 */
export default function Desktop({ initialApp }: { initialApp?: AppId }) {
  // phones and tablets get their own home screen and full-screen apps (src/mobile); everything else, the desktop
  const { phone, offer, accept, keep } = useLayoutChoice()
  const update = useUpdateAvailable()
  return (
    <WindowManagerProvider>
      {phone ? <MobileShell initialApp={initialApp} /> : <DesktopShell initialApp={initialApp} />}
      {/* the notices at the top: a new version, and switching layout */}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-[2000] flex flex-col items-center gap-2 px-3">
      {update.show && (
        <div role="alertdialog" aria-label="Update available" className="pointer-events-auto flex justify-center">
          <div className="flex max-w-md flex-wrap items-center gap-3 rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/95 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur-xl">
            <RefreshCw className="h-4 w-4 shrink-0 text-fuchsia-300" />
            <p className="min-w-0 flex-1">
              {update.broken
                ? 'RollerToolkit has been updated. Reload to open this tool.'
                : 'RollerToolkit has been updated. Reload to get the latest version.'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={update.later} className="rounded-lg px-3 py-1.5 font-semibold text-slate-300 hover:bg-white/10">Later</button>
              <button type="button" onClick={update.reload} className="rounded-lg bg-purple-500 px-3 py-1.5 font-semibold text-white hover:bg-purple-600">Reload</button>
            </div>
          </div>
        </div>
      )}
      <StartAppNotice />
      {offer && (
        <div role="alertdialog" aria-label="Switch layout" className="pointer-events-auto flex justify-center">
          <div className="flex max-w-md flex-wrap items-center gap-3 rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/95 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur-xl">
            <p className="min-w-0 flex-1">
              {offer === 'desktop'
                ? 'A mouse or trackpad is connected. Switch to the desktop layout?'
                : offer === 'narrow'
                  ? 'The window is narrow now. Switch to the phone layout?'
                  : 'This looks like a touch screen now. Switch to the touch layout?'}
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={keep} className="rounded-lg px-3 py-1.5 font-semibold text-slate-300 hover:bg-white/10">Keep</button>
              <button type="button" onClick={accept} className="rounded-lg bg-purple-500 px-3 py-1.5 font-semibold text-white hover:bg-purple-600">Switch</button>
            </div>
          </div>
        </div>
      )}
      </div>
    </WindowManagerProvider>
  )
}

/**
 * The one-time note about choosing the app that opens at start, for visitors who had turned About off before (they
 * start with None, so they'd never see the note at the top of About). Gone after Got it, Choose, or any choice.
 */
function StartAppNotice() {
  const wm = useWindowManager()
  const [seen, setSeen] = usePref<boolean>(PREF_TIP_START_APP, false)
  const [chosen] = usePref<string | null>(PREF_START_APP, null)
  const [startApp] = useStartApp()
  if (seen || chosen || startApp !== 'none') return null
  return (
    <div role="alertdialog" aria-label="New setting" className="pointer-events-auto flex justify-center">
      <div className="flex max-w-md flex-wrap items-center gap-3 rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/95 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur-xl">
        <Power className="h-4 w-4 shrink-0 text-fuchsia-300" />
        <p className="min-w-0 flex-1"><span className="font-semibold text-fuchsia-300">Tip:</span> you can now choose which app opens when RollerToolkit opens, or keep none.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setSeen(true)} className="rounded-lg px-3 py-1.5 font-semibold text-slate-300 hover:bg-white/10">Got it</button>
          <button type="button" onClick={() => { setSeen(true); wm.open('personalize') }} className="rounded-lg bg-purple-500 px-3 py-1.5 font-semibold text-white hover:bg-purple-600">Choose</button>
        </div>
      </div>
    </div>
  )
}

function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const change = () => setOn(m.matches)
    change()   // in step with the query now (a changed query, or a change while the page was loading)
    m.addEventListener('change', change)
    return () => m.removeEventListener('change', change)
  }, [q])
  return on
}

/** the device's main input is a finger: it can't hover and isn't precise (phones and tablets, but not touchscreen
 *  laptops, whose main input is the trackpad or mouse) */
const TOUCH_Q = '(hover: none) and (pointer: coarse)'

/**
 * Which layout: the phone/tablet one on a touch device, else the desktop. The site asks before changing it, so the
 * layout doesn't change under someone by surprise: when the input changes (a mouse connected to a tablet, or taken
 * off), and when a computer's window gets narrow (the desktop still works there, its windows filling the screen).
 * A phone or tablet that's narrow just uses the phone layout.
 */
function useLayoutChoice() {
  // a layout picked in Personalize wins over the device, and nothing is asked
  const [pref] = usePref<LayoutPref>(PREF_LAYOUT, 'auto')
  const narrow = useMedia('(max-width: 767px)')
  const touch = useMedia(TOUCH_Q)
  const [touchUsed, setTouchUsed] = useState(touch)          // the input the layout follows now
  const [declined, setDeclined] = useState<boolean | null>(null)  // "Keep" for this input
  // the answer for a computer's narrow window, until it's wide again (then asked again next time)
  const [narrowPhone, setNarrowPhone] = useState<boolean | null>(null)
  useEffect(() => { if (!narrow) setNarrowPhone(null) }, [narrow])
  const inputOffer = touch !== touchUsed && declined !== touch && !narrow
  const narrowOffer = narrow && !touch && !touchUsed && narrowPhone === null
  if (pref === 'desktop' || pref === 'tablet') return { phone: pref === 'tablet', offer: null as 'phone' | 'desktop' | 'narrow' | null, accept: () => {}, keep: () => {} }
  return {
    phone: touchUsed || (narrow && (touch || narrowPhone === true)),
    offer: (narrowOffer ? 'narrow' : inputOffer ? (touch ? 'phone' : 'desktop') : null) as 'phone' | 'desktop' | 'narrow' | null,
    accept: () => { if (narrowOffer) setNarrowPhone(true); else { setTouchUsed(touch); setDeclined(null) } },
    keep: () => { if (narrowOffer) setNarrowPhone(false); else setDeclined(touch) },
  }
}

/** a window too narrow for a window beside anything (the smallest a window can be is 420px): the windows fill the
 *  screen, without the maximize / restore button. A narrow window wider than that keeps normal windows. */
function useCompact() {
  return useMedia('(max-width: 479px)')
}

/** while testing: show the desktop's grid while an icon or widget is dragged (turn off before release) */
const SHOW_DESK_GRID = true

/** the cells icons and widgets snap to, drawn while something is being dragged */
function DeskGridGuide() {
  const [on, setOn] = useState(false)
  const { cellW, halfRows } = useIconSize()
  useEffect(() => onDeskDragging(setOn), [])
  if (!SHOW_DESK_GRID || !on) return null
  // the fine (half) cells widget cards snap to, at exactly the spots things snap to; icons take 2 × 2 of them
  const half = cellW / 2
  const cols = Math.round((window.innerWidth - DESK_PAD * 2) / cellW) * 2
  return (
    <div aria-hidden className="pointer-events-none absolute z-[5] grid" style={{ left: DESK_PAD, top: DESK_PAD, gridTemplateColumns: `repeat(${cols}, ${half}px)`, gridTemplateRows: `repeat(${halfRows}, ${half}px)` }}>
      {Array.from({ length: cols * halfRows }, (_, k) => (
        <div key={k} className="shadow-[inset_0_0_0_0.5px_rgba(255,255,255,0.18)]" />
      ))}
    </div>
  )
}

function DesktopShell({ initialApp }: { initialApp?: AppId }) {
  const wm = useWindowManager()
  const compact = useCompact()
  // windows behind the one in front, still in view: their apps start one after another, a moment after the site opens
  // (the one in front first; minimized ones when they're opened)
  const loadAfter = useMemo(() => {
    const m = new Map<AppId, number>()
    wm.windows.filter(w => !w.minimized && w.id !== wm.activeId).sort((a, b) => b.z - a.z).forEach((w, i) => m.set(w.id, 1500 + i * 800))
    return m
  }, [wm.windows, wm.activeId])
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const [sub, setSub] = useState<'view' | 'sort' | 'start' | null>(null)   // the open side menu
  const [startApp, setStartApp] = useStartApp()
  // "Refresh" redraws the wallpaper and icons (open apps are left alone)
  const [refreshKey, setRefreshKey] = useState(0)
  const [, setCells] = usePref(PREF_ICON_CELLS, {})
  const [iconSize, setIconSize] = usePref<IconSize>(PREF_ICON_SIZE, 'medium')
  const [showIcons, setShowIcons] = usePref<boolean>(PREF_SHOW_ICONS, true)
  const started = useRef(false)

  // Startup: the app the visitor chose to open at start (About unless changed; or none), then the app from a link like /earnings
  useEffect(() => {
    if (started.current) return
    started.current = true
    const start = readStartApp()
    if (isAppId(start) && start !== initialApp) wm.open(start, { silent: true })
    if (initialApp) wm.open(initialApp)
  }, [initialApp, wm])

  // the address follows the window in front (rollertoolkit.vercel.app/room-simulator), or the plain desktop
  // when none is; it replaces the address, so Back doesn't step through every window. Vercel Web Analytics
  // only notices new pages itself, so each tool the visitor brings up is reported to it as a page view (not
  // during the first moments: the visit itself was already counted, and the windows opening at startup aren't a choice)
  const front = wm.activeId && wm.windows.some(w => w.id === wm.activeId && !w.minimized) ? wm.activeId : null
  const firstSync = useRef(true)
  useEffect(() => {
    setPageMeta(front)   // what search engines show for this page
    const path = pathForApp(front)
    if (window.location.pathname === path) { firstSync.current = false; return }
    window.history.replaceState(window.history.state, '', path + window.location.search + window.location.hash)
    if (!firstSync.current && performance.now() > 3000) window.va?.('pageview', { path })
    firstSync.current = false
  }, [front])

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', close)
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', close) }
  }, [menu])

  return (
    <div
      className="fixed inset-0 overflow-hidden bg-tint-140a2e text-white font-body select-none"
      onContextMenu={e => {
        // custom menu on the bare desktop only; apps keep the normal browser menu
        if ((e.target as HTMLElement).closest('[data-window], [data-desktop-icon], [data-start-menu], [data-desktop-widget]')) return
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY }); setSub(null)
      }}
    >
      <div key={refreshKey} className={refreshKey ? 'absolute inset-0 animate-fade-in' : 'absolute inset-0'}>
        <WallpaperLayer />
        <DeskGridGuide />
        <DesktopIcons onOpen={wm.open} />
        {/* widgets: icons you can drag anywhere (bonus quest and goal can also be pinned as cards) */}
        <BonusQuestWidget />
        <PromoCodeWidget />
        <GoalWidget />
      </div>

      {/* Windows layer */}
      <div className="absolute inset-x-0 top-0 z-20 pointer-events-none" style={{ bottom: TASKBAR_H }}>
        <div className="relative h-full w-full [&>*]:pointer-events-auto select-text">
          {wm.windows.map(w => (
            <WindowFrame key={w.id} win={w} active={wm.activeId === w.id} compact={compact} loadAfter={loadAfter.get(w.id)} />
          ))}
        </div>
      </div>

      <Taskbar />

      {menu && (() => {
        // Windows-style: View › and Sort by › open a side menu on hover (to the left if there's no room)
        const W = 216, SUB_W = 200
        const left = Math.min(menu.x, window.innerWidth - W - 8)
        const top = Math.max(8, Math.min(menu.y, window.innerHeight - TASKBAR_H - 240))
        const subSide = left + W + SUB_W > window.innerWidth - 8 ? 'right-full mr-1' : 'left-full ml-1'
        const row = 'w-full flex items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm text-slate-100 hover:bg-white/10'
        const panel = 'rounded-xl border border-fuchsia-400/40 bg-tint-1b1033/95 backdrop-blur-xl p-1 shadow-2xl'
        const close = () => { setMenu(null); setSub(null) }
        const parent = (id: 'view' | 'sort' | 'start', label: string, Icon: typeof LayoutGrid, children: React.ReactNode) => (
          <div className="relative" onMouseEnter={() => setSub(id)}>
            <button role="menuitem" aria-haspopup="menu" aria-expanded={sub === id} type="button" onClick={() => setSub(s => (s === id ? null : id))}
              className={`${row} ${sub === id ? 'bg-white/10' : ''}`}>
              <Icon className="h-4 w-4 text-fuchsia-300" />{label}<ChevronRight className="ml-auto h-4 w-4 text-slate-400" />
            </button>
            {/* a long side menu (Open at start) scrolls instead of running under the taskbar */}
            {sub === id && <div role="menu" className={`absolute top-0 overflow-y-auto ${subSide} ${panel}`}
              style={{ width: SUB_W, maxHeight: Math.max(160, window.innerHeight - TASKBAR_H - top - 16) }}>{children}</div>}
          </div>
        )
        const mark = (on: boolean, kind: 'radio' | 'check') => (
          <span className="w-4 flex justify-center">{on && (kind === 'radio' ? <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-300" /> : <Check className="h-3.5 w-3.5 text-fuchsia-300" />)}</span>
        )
        return (
          <div role="menu" className={`fixed z-[1100] ${panel}`} style={{ left, top, width: W }} onPointerDown={e => e.stopPropagation()}>
            {parent('view', 'View', LayoutGrid, <>
              {([['large', 'Large icons'], ['medium', 'Medium icons'], ['small', 'Small icons']] as [IconSize, string][]).map(([v, label]) => (
                <button key={v} role="menuitemradio" aria-checked={iconSize === v} type="button" onClick={() => { setIconSize(v); close() }} className={row}>
                  {mark(iconSize === v, 'radio')}{label}
                </button>
              ))}
              <div className="my-1 border-t border-white/10" />
              <button role="menuitemcheckbox" aria-checked={showIcons} type="button" onClick={() => { setShowIcons(!showIcons); close() }} className={row}>
                {mark(showIcons, 'check')}Show desktop icons
              </button>
            </>)}
            {parent('sort', 'Sort by', ArrowUpDown, <>
              <button role="menuitem" type="button" onClick={() => { setCells(cellsByName()); close() }} className={row}>
                <ArrowDownAZ className="h-4 w-4 text-fuchsia-300" />Name
              </button>
              <button role="menuitem" type="button" onClick={() => { setCells(cellsByUse()); close() }} className={row} title="The apps you open most come first">
                <Flame className="h-4 w-4 text-fuchsia-300" />Most used
              </button>
            </>)}
            {parent('start', 'Open at start', Power, <>
              {START_OPTIONS.map(([v, label]) => (
                <button key={v} role="menuitemradio" aria-checked={startApp === v} type="button" onClick={() => { setStartApp(v); close() }} className={row}>
                  {mark(startApp === v, 'radio')}{label}
                </button>
              ))}
            </>)}
            <div onMouseEnter={() => setSub(null)}>
              <button role="menuitem" type="button" onClick={() => { setRefreshKey(k => k + 1); close() }} className={row}>
                <RefreshCw className="h-4 w-4 text-fuchsia-300" />Refresh
              </button>
              <div className="my-1 border-t border-white/10" />
              <button role="menuitem" type="button" onClick={() => { wm.open('personalize'); close() }} className={row}>
                <Palette className="h-4 w-4 text-fuchsia-300" />Personalize
              </button>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
