import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, X } from 'lucide-react'
import { APPS, APP_BY_ID, type AppId } from '../apps/registry'
import { AppIcon } from '../desktop/AppIcon'
import { AppBody } from '../desktop/WindowFrame'
import { WallpaperLayer } from '../desktop/Wallpaper'
import { useWindowManager } from '../desktop/windowStore'
import { BonusQuestWidget } from '../desktop/BonusQuestWidget'
import { PromoCodeWidget } from '../desktop/PromoCodeWidget'
import { GoalWidget } from '../desktop/GoalWidget'
import { pathForApp } from '../lib/appRoutes'

/**
 * The phone version: a home screen of app icons, and each app full screen with a back button (instead of the
 * desktop's windows and taskbar). The home screen has two pages you swipe between: the apps, and the widgets. It uses the same window manager as the desktop, so the address, the
 * "most used" counts and the page views work the same; an app you go back from stays open (as if minimized) and
 * is listed under "Open" on the home screen, so it comes back as you left it.
 */
const HOME_APPS = APPS.filter(a => a.onDesktop || a.id === 'personalize')
const PAGES = ['Apps', 'Widgets']

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t) }, [])
  return now
}

export default function MobileShell({ initialApp }: { initialApp?: AppId }) {
  const wm = useWindowManager()
  const now = useClock()
  const started = useRef(false)

  // startup: only the app from the address (no Welcome window on a phone)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (initialApp) wm.open(initialApp)
  }, [initialApp, wm])

  const front: AppId | null = wm.activeId && wm.windows.some(w => w.id === wm.activeId && !w.minimized) ? wm.activeId : null
  const openApps = wm.windows.filter(w => w.id !== front)

  // the address follows the app on screen; opening an app adds a step to the browser's history, so the phone's
  // Back button (or swipe) returns to the home screen instead of leaving the site
  const firstSync = useRef(true)
  useEffect(() => {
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

  // which home page is showing (follows the swipe)
  const pager = useRef<HTMLDivElement | null>(null)
  const [page, setPage] = useState(0)
  const onPagerScroll = () => {
    const el = pager.current
    if (el && el.clientWidth) setPage(Math.round(el.scrollLeft / el.clientWidth))
  }
  const goToPage = (i: number) => pager.current?.scrollTo({ left: i * pager.current.clientWidth, behavior: 'smooth' })

  const time = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
  const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <div className="fixed inset-0 overflow-hidden bg-tint-140a2e font-body text-white">
      {/* home screen: pages you swipe between, like a phone (dots at the bottom) */}
      <div className={`absolute inset-0 ${front ? 'invisible' : ''}`} aria-hidden={!!front}>
        <WallpaperLayer />
        <div ref={pager} onScroll={onPagerScroll}
          className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain bg-black/25 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {/* page 1: the clock, open apps and the apps */}
          <div className="h-full w-full shrink-0 snap-start overflow-y-auto overscroll-contain">
            <div className="mx-auto flex min-h-full max-w-md flex-col px-5 pb-16" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}>
              <header className="flex items-center gap-3">
                <img src="/icons/logo-128.png" alt="" className="h-11 w-11 object-contain" />
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold leading-tight">RollerToolkit</p>
                  <p className="text-xs text-purple-200/80">Tools for RollerCoin</p>
                </div>
              </header>
              <div className="mt-6 text-center">
                <p className="font-display text-5xl font-bold tabular-nums drop-shadow">{time}</p>
                <p className="mt-1 text-sm text-purple-100/90 drop-shadow">{date}</p>
              </div>

              {openApps.length > 0 && (
                <section className="mt-6">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-purple-200/80">Open</p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {openApps.map(w => (
                      <div key={w.id} className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-tint-1b1033/80 py-1.5 pl-2 pr-1 backdrop-blur">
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
                </section>
              )}

              <nav className="mt-6 grid grid-cols-4 gap-x-2 gap-y-5" aria-label="Apps">
                {HOME_APPS.map(a => (
                  <button key={a.id} type="button" onClick={() => wm.open(a.id)}
                    className="flex flex-col items-center gap-1.5 rounded-xl p-1 text-center active:scale-95 active:bg-white/10">
                    <AppIcon id={a.id} size={56} />
                    <span className="line-clamp-2 text-[11px] font-semibold leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{a.label ?? a.title}</span>
                  </button>
                ))}
              </nav>
            </div>
          </div>

          {/* page 2: the widgets */}
          <div className="h-full w-full shrink-0 snap-start overflow-y-auto overscroll-contain">
            <div className="mx-auto max-w-md space-y-3 px-4 pb-16" style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}>
              <p className="px-1 font-display text-lg font-bold">Widgets</p>
              <BonusQuestWidget inline />
              <PromoCodeWidget inline />
              <GoalWidget inline />
            </div>
          </div>
        </div>

        {/* the page dots (tap one to go there) */}
        <div className="pointer-events-none absolute inset-x-0 flex justify-center" style={{ bottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
          <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-black/35 px-2 py-1.5 backdrop-blur">
            {PAGES.map((label, i) => (
              <button key={label} type="button" onClick={() => goToPage(i)} aria-label={`${label} page`} aria-current={page === i}
                className="grid h-5 w-5 place-items-center">
                <span className={`block h-2 rounded-full transition-all ${page === i ? 'w-5 bg-white' : 'w-2 bg-white/45'}`} />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* the apps: the one in front fills the screen; the others stay mounted (hidden) so they keep their state */}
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
            <button type="button" onClick={() => wm.close(w.id)} aria-label={`Close ${APP_BY_ID[w.id].title}`}
              className="grid h-10 w-10 place-items-center rounded-lg text-white/80 active:bg-white/15">
              <X className="h-5 w-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 select-text overflow-y-auto overflow-x-hidden overscroll-contain p-2.5" style={{ paddingBottom: 'max(0.625rem, env(safe-area-inset-bottom))' }}>
            <AppBody id={w.id} />
          </div>
        </section>
      ))}
    </div>
  )
}
