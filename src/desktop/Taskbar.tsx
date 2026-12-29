import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Search, ExternalLink, Trash2, X } from 'lucide-react'
import { cn } from '../lib/utils'
import { APPS, APP_BY_ID, type AppId } from '../apps/registry'
import { AppIcon } from './AppIcon'
import { TASKBAR_H, useWindowManager } from './windowStore'
import { WIDGETS, openWidget, type WidgetId } from './widgets'
import { sortApps, useAppOrder } from './prefs'
import { serverNow, syncServerTime } from '../lib/serverTime'
import { searchMore, type MoreResult } from './searchMore'
import { safeRcLink } from '../lib/safeLink'
import { sendToApp } from '../lib/appTarget'
import { rcImg } from '../lib/rcImage'

/** RollerCoin's time (shown in the viewer's own timezone), changing right as each minute starts */
function useClock() {
  const [now, setNow] = useState(() => new Date(serverNow()))
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined
    const tick = () => {
      clearTimeout(t)
      const n = serverNow()
      setNow(new Date(n))
      t = setTimeout(tick, 60_000 - (n % 60_000) + 20)   // wake just after the next minute begins
    }
    tick()
    syncServerTime().then(tick)   // re-time once the offset is known
    return () => clearTimeout(t)
  }, [])
  return now
}

/** the order of the window buttons in the taskbar */
const LS_TASKBAR_ORDER = 'rt_taskbar_order'

type Result = { kind: 'app'; id: AppId; title: string } | { kind: 'widget'; id: WidgetId; title: string; icon?: string } | MoreResult

/** apps and desktop widgets whose name or keywords contain the search, A–Z by name */
function matches(q: string): Result[] {
  const s = q.trim().toLowerCase()
  if (!s) return []
  const found: Result[] = [
    ...APPS.filter(a => `${a.title} ${a.label ?? ''} ${a.keywords ?? ''}`.toLowerCase().includes(s)).map(a => ({ kind: 'app' as const, id: a.id, title: a.title })),
    ...WIDGETS.filter(w => `${w.title} ${w.keywords}`.toLowerCase().includes(s)).map(w => ({ kind: 'widget' as const, id: w.id, title: w.title, icon: w.icon })),
  ]
  return found.sort((x, y) => x.title.localeCompare(y.title))
}

/** the last 5 apps / widgets opened from the search (newest first), shown when the empty search box is clicked */
const LS_SEARCH_RECENT = 'rt_search_recent'
function readRecent(): Result[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_SEARCH_RECENT) || '[]') as ({ kind: string; id: string } & Record<string, unknown>)[]
    return raw.flatMap((r): Result[] => {
      // miners, hamsters and posts are kept whole (name, picture, link), since they aren't in a list here
      if (r.kind === 'miner' && typeof r.title === 'string') return [{ kind: 'miner', id: r.id, title: r.title, icon: typeof r.icon === 'string' ? r.icon : null, merges: r.merges === true }]
      if ((r.kind === 'merge' || r.kind === 'hamster') && typeof r.title === 'string') return [{ kind: r.kind, id: r.id, title: r.title, icon: typeof r.icon === 'string' ? r.icon : null }]
      if (r.kind === 'post' && typeof r.title === 'string' && safeRcLink(r.link as string)) return [{ kind: 'post', id: r.id, title: r.title, link: safeRcLink(r.link as string)! }]
      if (r.kind === 'app' && r.id in APP_BY_ID) return [{ kind: 'app', id: r.id as AppId, title: APP_BY_ID[r.id as AppId].title }]
      const w = r.kind === 'widget' ? WIDGETS.find(x => x.id === r.id) : undefined
      return w ? [{ kind: 'widget', id: w.id, title: w.title, icon: w.icon }] : []
    }).slice(0, 5)
  } catch { return [] }
}
function saveRecent(list: Result[]) {
  try { localStorage.setItem(LS_SEARCH_RECENT, JSON.stringify(list.map(r => (r.kind === 'app' || r.kind === 'widget' ? { kind: r.kind, id: r.id } : r)))) } catch { /* storage unavailable */ }
}

const KIND_TAG: Partial<Record<Result['kind'], string>> = { widget: 'Widget', miner: 'Miners', merge: 'Merges', hamster: 'Hamster', post: 'Blog' }

/** one search result row: its picture, name and (for anything but an app) what it is */
function ResultRow({ r, first, onPick, recent }: { r: Result; first?: boolean; onPick: (r: Result) => void; recent?: boolean }) {
  // a miner that can be merged: the row opens Miner Collection, its Merges button opens its merges (and Recent then
  // keeps it as Merges). In Recent each is just its own row: Miners or Merges, no button
  const [bad, setBad] = useState(false)
  const pic = r.kind === 'app' ? <AppIcon id={r.id} size={26} />
    : r.kind === 'widget' ? <WidgetIcon icon={r.icon} size={26} />
    : r.kind === 'post' ? <span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-md bg-cyan-500/15"><ExternalLink className="h-3.5 w-3.5 text-cyan-300" /></span>
    : r.icon && !bad ? <img src={r.kind === 'hamster' ? rcImg(r.icon) : r.icon} alt="" onError={() => setBad(true)} className="h-[26px] w-[26px] shrink-0 object-contain" style={{ imageRendering: 'pixelated' }} />
    : <span className="h-[26px] w-[26px] shrink-0 rounded-md bg-white/10" />
  const withMerges = r.kind === 'miner' && r.merges && !recent
  return (
    <div role="option" aria-selected={!!first} className={cn('flex items-center gap-1 rounded-lg hover:bg-white/10', first && 'bg-white/5')}>
      <button type="button" onClick={() => onPick(r)}
        title={r.kind === 'post' ? 'Opens on RollerCoin\'s blog' : r.kind === 'miner' ? 'Open in Miner Collection' : r.kind === 'merge' ? 'Open its merges' : undefined}
        className="flex min-w-0 flex-1 items-center gap-2.5 px-2 py-1.5 text-left text-sm text-white">
        {pic}<span className="min-w-0 flex-1 truncate">{r.title}</span>
        {KIND_TAG[r.kind] && !withMerges && <span className="ml-auto shrink-0 text-[10px] uppercase tracking-wider text-slate-500">{KIND_TAG[r.kind]}</span>}
      </button>
      {withMerges && (
        <button type="button" onClick={() => onPick({ kind: 'merge', id: r.id, title: r.title, icon: r.icon })} title="Open its merges"
          className="mr-1 shrink-0 rounded-md border border-fuchsia-400/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-fuchsia-200 hover:bg-fuchsia-500/20">Merges</button>
      )}
    </div>
  )
}

function WidgetIcon({ icon, size }: { icon?: string; size: number }) {
  return icon
    ? <img src={icon} alt="" draggable={false} className="object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.55)]" style={{ width: size, height: size }} />
    : <span className="inline-block rounded-[22%] bg-gradient-to-br from-fuchsia-500 to-purple-700" style={{ width: size, height: size }} />
}

function StartMenu({ onClose }: { onClose: () => void }) {
  const wm = useWindowManager()
  const open = (id: AppId) => { wm.open(id); onClose() }
  const [order, setOrder] = useAppOrder()
  return (
    <div
      role="menu"
      aria-label="Start"
      data-start-menu
      className="absolute left-2 w-[min(380px,calc(100vw-1rem))] rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/95 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.7),0_0_30px_rgb(var(--c-purple-500)/0.25)] overflow-hidden"
      style={{ bottom: TASKBAR_H + 8 }}
    >
      <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-violet-800/70 to-fuchsia-700/50 border-b border-fuchsia-300/20">
        <img src="/icons/favicon-96.png" alt="" className="h-10 w-10 object-contain" />
        <p className="font-display font-bold text-lg leading-none text-white">Roller<span className="text-fuchsia-300">Toolkit</span></p>
        {/* the apps' order: A–Z or most used */}
        <div className="ml-auto flex rounded-full bg-black/25 p-0.5 text-[11px] font-semibold" role="group" aria-label="Order">
          {([['az', 'A–Z'], ['used', 'Most used']] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setOrder(k)} aria-pressed={order === k}
              className={`rounded-full px-2.5 py-1 ${order === k ? 'bg-white text-violet-900' : 'text-purple-100/80 hover:text-white'}`}>{l}</button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-1 p-3">
        {sortApps(APPS.filter(a => a.onDesktop || a.id === 'personalize'), order).map(a => (  // Personalize: no desktop icon, but in Start
          <button key={a.id} role="menuitem" type="button" onClick={() => open(a.id)}
            className="flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 hover:bg-white/10 focus:bg-white/10 focus:outline-none">
            <AppIcon id={a.id} size={40} />
            <span className="text-[11px] leading-tight text-center text-slate-200 line-clamp-2">{a.label ?? a.title}</span>
          </button>
        ))}
      </div>
      {/* desktop widgets: opens the card (a pinned one flashes) */}
      <div className="flex flex-wrap gap-1 px-3 pb-3 pt-2 border-t border-white/10">
        {WIDGETS.map(w => (
          <button key={w.id} role="menuitem" type="button" onClick={() => { openWidget(w.id); onClose() }}
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10">
            <WidgetIcon icon={w.icon} size={18} />{w.title}
          </button>
        ))}
      </div>
    </div>
  )
}

export const Taskbar = memo(function Taskbar() {
  const wm = useWindowManager()
  const now = useClock()
  const [startOpen, setStartOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const appResults = useMemo(() => matches(query), [query])
  // miners, hamsters and blog posts: asked a moment after typing stops (not on every key)
  const [more, setMore] = useState<{ q: string; miners: MoreResult[]; hamsters: MoreResult[]; posts: MoreResult[] } | null>(null)
  useEffect(() => {
    const q = query.trim()
    if (q.length < 2) { setMore(null); return }
    const ctrl = new AbortController()
    const t = window.setTimeout(() => {
      searchMore(q, ctrl.signal).then(r => { if (!ctrl.signal.aborted) setMore({ q, ...r }) }).catch(() => {})
    }, 250)
    return () => { window.clearTimeout(t); ctrl.abort() }
  }, [query])
  const moreNow = more && more.q === query.trim() ? more : null
  const searching = query.trim().length >= 2 && !moreNow
  const groups = [
    { label: 'Apps', items: appResults as Result[] },
    { label: 'Miners', items: moreNow?.miners ?? [] },
    { label: 'Hamsters', items: moreNow?.hamsters ?? [] },
    { label: 'Blog', items: moreNow?.posts ?? [] },
  ].filter(g => g.items.length)
  const results = groups.flatMap(g => g.items)
  const [recent, setRecent] = useState<Result[]>(readRecent)
  const barRef = useRef<HTMLDivElement>(null)

  // close the Start menu / search results on outside click or Escape
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!barRef.current?.contains(e.target as Node)) { setStartOpen(false); setSearchFocused(false) }
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setStartOpen(false); setQuery('') } }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [])

  const done = (r: Result) => {
    const next = [r, ...recent.filter(x => !(x.kind === r.kind && x.id === r.id))].slice(0, 5)
    setRecent(next); saveRecent(next)
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    setQuery(''); setSearchFocused(false); setStartOpen(false)
  }
  const pick = (r: Result) => {
    if (r.kind === 'app') wm.open(r.id)
    else if (r.kind === 'widget') openWidget(r.id)
    else if (r.kind === 'miner') { sendToApp('miners', { name: r.title }); wm.open('miners') }
    else if (r.kind === 'merge') { sendToApp('merge', { minerId: r.id }); wm.open('merge') }
    else if (r.kind === 'hamster') { sendToApp('hamsters', { id: r.id }); wm.open('hamsters') }
    else { const link = safeRcLink(r.link); if (link) window.open(link, '_blank', 'noopener,noreferrer') }
    done(r)
  }
  // taskbar order: the order windows were opened in (a new one goes last); drag a button to move it
  const [order, setOrder] = useState<AppId[]>(() => {
    try { return (JSON.parse(localStorage.getItem(LS_TASKBAR_ORDER) || '[]') as string[]).filter((id): id is AppId => id in APP_BY_ID) } catch { return [] }
  })
  const openIds = wm.windows.map(w => w.id)
  const shownOrder = [...order.filter(id => openIds.includes(id)), ...openIds.filter(id => !order.includes(id))]
  const shownKey = shownOrder.join(',')
  useEffect(() => {
    if (shownKey === order.join(',')) return
    setOrder(shownOrder)
  }, [shownKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { localStorage.setItem(LS_TASKBAR_ORDER, JSON.stringify(order)) } catch { /* storage unavailable */ } }, [order])
  const running = shownOrder.map(id => wm.windows.find(w => w.id === id)!).filter(Boolean)

  // dragging a button: it follows the pointer and the others make room; a drag doesn't count as a click
  const buttonRefs = useRef(new Map<AppId, HTMLButtonElement>())
  const drag = useRef<{ id: AppId; startX: number; moved: boolean } | null>(null)
  const [dragging, setDragging] = useState<AppId | null>(null)
  const onDragDown = (e: React.PointerEvent<HTMLButtonElement>, id: AppId) => {
    if (e.button !== 0) return
    drag.current = { id, startX: e.clientX, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onDragMove = (e: { clientX: number; buttons?: number }) => {
    const d = drag.current
    if (!d) return
    if (e.buttons === 0) { onDragUp(); return }   // released somewhere we didn't hear about
    if (!d.moved) {
      if (Math.abs(e.clientX - d.startX) < 6) return
      d.moved = true
      setDragging(d.id)
    }
    // where the pointer is among the other buttons
    const others = shownOrder.filter(id => id !== d.id)
    let index = others.length
    for (let i = 0; i < others.length; i++) {
      const rect = buttonRefs.current.get(others[i])?.getBoundingClientRect()
      if (rect && e.clientX < rect.left + rect.width / 2) { index = i; break }
    }
    const next = [...others.slice(0, index), d.id, ...others.slice(index)]
    if (next.join(',') !== shownOrder.join(',')) setOrder(next)
  }
  const onDragUp = () => {
    const d = drag.current
    drag.current = null
    setDragging(null)
    if (d?.moved) suppressClick.current = true
  }
  // moving the button can make the browser drop it from the pointer: the whole page follows the drag,
  // and a release anywhere ends it
  const moveRef = useRef(onDragMove)
  moveRef.current = onDragMove
  useEffect(() => {
    if (!dragging) return
    const end = () => onDragUp()
    const move = (e: PointerEvent) => moveRef.current(e)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', end)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', end)
    }
  }, [dragging]) // eslint-disable-line react-hooks/exhaustive-deps
  const suppressClick = useRef(false)

  // window buttons show their titles while they all fit beside the clock; otherwise they become icons only
  const stripRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  const fullWidth = useRef(0)   // how wide the titled buttons were the last time they were shown
  const runningKey = running.map(w => w.id).sort().join(',')   // which windows are open (not their order)
  useLayoutEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    const fit = () => {
      if (!compact) {
        fullWidth.current = strip.scrollWidth
        if (strip.scrollWidth > strip.clientWidth + 1) setCompact(true)
      } else if (fullWidth.current && strip.clientWidth >= fullWidth.current) {
        setCompact(false)
      }
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(strip)
    return () => ro.disconnect()
  }, [compact, runningKey])
  // a window opened or closed: try the titles again (the check above switches back if they don't fit)
  useLayoutEffect(() => { setCompact(false) }, [runningKey])

  return (
    <div ref={barRef} className="absolute inset-x-0 bottom-0 z-[1000]" style={{ height: TASKBAR_H }}>
      {startOpen && <StartMenu onClose={() => setStartOpen(false)} />}

      <div className="h-full flex items-center gap-1.5 px-2 bg-tint-1a0f30/90 backdrop-blur-xl border-t border-fuchsia-400/40 shadow-[0_-4px_24px_rgb(var(--c-violet-600)/0.35)]">
        {/* Start */}
        <button
          type="button"
          aria-expanded={startOpen}
          aria-label="Start"
          onClick={() => { setStartOpen(o => !o); setSearchFocused(false) }}
          className={cn(
            'h-10 w-11 flex items-center justify-center rounded-xl transition-colors',
            startOpen ? 'bg-fuchsia-500/25' : 'hover:bg-white/10',
          )}
        >
          <img src="/icons/favicon-96.png" alt="" className="h-9 w-9 object-contain" />
        </button>

        {/* Search (results open right above the box) */}
        {/* shown at every width (a narrow window keeps the desktop now): a shorter box when it's narrow */}
        <div className="relative">
        {searchFocused && !query.trim() && recent.length > 0 && (
          <div role="listbox" aria-label="Recent searches"
            className="absolute left-0 bottom-[calc(100%+14px)] w-[min(340px,calc(100vw-1rem))] rounded-xl border border-fuchsia-400/40 bg-tint-1b1033/95 backdrop-blur-xl p-1.5 shadow-2xl">
            <div className="flex items-center justify-between px-2 pb-1 pt-0.5">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Recent</p>
              <button type="button" onClick={() => { setRecent([]); saveRecent([]) }} title="Clear recent" aria-label="Clear recent"
                className="rounded p-0.5 text-slate-400 hover:text-white"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
            {recent.map(r => <ResultRow key={`${r.kind}-${r.id}`} r={r} onPick={pick} recent />)}
          </div>
        )}
        {searchFocused && query.trim() && (
          <div role="listbox" aria-label="Search results"
            className="absolute left-0 bottom-[calc(100%+14px)] max-h-[min(560px,calc(100dvh-120px))] w-[min(360px,calc(100vw-1rem))] overflow-y-auto rounded-xl border border-fuchsia-400/40 bg-tint-1b1033/95 backdrop-blur-xl p-1.5 shadow-2xl">
            {groups.map(g => (
              <div key={g.label} className="[&+&]:mt-1.5 [&+&]:border-t [&+&]:border-white/10 [&+&]:pt-1.5">
                <p className="px-2 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{g.label}</p>
                {g.items.map(r => <ResultRow key={`${r.kind}-${r.id}`} r={r} first={r === results[0]} onPick={pick} />)}
              </div>
            ))}
            {searching && <p className="px-3 py-2 text-xs text-slate-400">Searching miners, hamsters and the blog…</p>}
            {!searching && results.length === 0 && <p className="px-3 py-2 text-xs text-slate-400">Nothing matches "{query}".</p>}
          </div>
        )}
        <label className="flex h-10 w-32 md:w-48 items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 focus-within:border-fuchsia-400/60">
          <Search className="h-4 w-4 text-purple-200/70 shrink-0" />
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setSearchFocused(true) }}
            onFocus={() => { setSearchFocused(true); setStartOpen(false) }}
            onClick={() => { setSearchFocused(true); setStartOpen(false) }}
            onKeyDown={e => { if (e.key === 'Enter' && results[0]) pick(results[0]) }}
            placeholder="Search"
            aria-label="Search"
            className="w-full bg-transparent text-sm text-white placeholder:text-purple-200/50 focus:outline-none"
          />
        </label>
        </div>

        {/* Running apps */}
        <div ref={stripRef} className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {running.map(w => {
            const app = APP_BY_ID[w.id]
            const active = wm.activeId === w.id && !w.minimized
            return (
              <button
                key={w.id}
                ref={el => { if (el) buttonRefs.current.set(w.id, el); else buttonRefs.current.delete(w.id) }}
                type="button"
                onPointerDown={e => onDragDown(e, w.id)}
                onPointerMove={onDragMove}
                onPointerUp={onDragUp}
                onPointerCancel={onDragUp}
                onLostPointerCapture={() => { if (drag.current && !drag.current.moved) drag.current = null }}
                onClick={() => {
                  if (suppressClick.current) { suppressClick.current = false; return }
                  wm.toggleFromTaskbar(w.id)
                }}
                // middle-click closes, like a browser tab
                onAuxClick={e => { if (e.button === 1) { e.preventDefault(); wm.close(w.id) } }}
                onMouseDown={e => { if (e.button === 1) e.preventDefault() }}
                title={app.title}
                aria-pressed={active}
                className={cn(
                  'group relative h-10 shrink-0 flex items-center gap-2 rounded-xl px-2 border transition-colors',
                  !compact && 'lg:pr-3',
                  active ? 'bg-fuchsia-500/25 border-fuchsia-300/50' : 'bg-white/5 border-white/10 hover:bg-white/10',
                  w.minimized && 'opacity-70',
                  dragging === w.id && 'z-10 scale-105 border-fuchsia-300/70 shadow-[0_0_12px_rgb(var(--c-fuchsia-500)/0.45)] cursor-grabbing',
                )}
              >
                <AppIcon id={w.id} size={24} />
                {!compact && <span className="hidden lg:inline max-w-[150px] truncate text-sm text-white">{app.title}</span>}
                {/* close: shown on hover, inside the button's top-right corner (the strip scrolls, so anything outside
                    would be cut off; a button can't hold another button, so it's a span) */}
                <span role="button" tabIndex={-1} aria-label={`Close ${app.title}`} title={`Close ${app.title}`}
                  onPointerDown={e => e.stopPropagation()}
                  onClick={e => { e.stopPropagation(); wm.close(w.id) }}
                  className="absolute right-0.5 top-0.5 hidden h-4 w-4 place-items-center rounded-full bg-tint-1a1328/90 text-white/80 shadow hover:bg-red-500 hover:text-white group-hover:grid">
                  <X className="h-3 w-3" />
                </span>
              </button>
            )
          })}
        </div>

        {/* Tray */}
        <div className="shrink-0 flex items-center gap-3 pl-2 pr-1 text-purple-100">
          <time dateTime={now.toISOString()} title={now.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            className="text-right leading-tight">
            <span className="block text-sm font-semibold">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
            <span className="hidden sm:block text-[10px] text-purple-200/70">{now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          </time>
        </div>
      </div>
    </div>
  )
})
