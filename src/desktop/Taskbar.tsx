import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { Search, Palette, ArrowDownAZ, Sparkles } from 'lucide-react'
import { cn } from '../lib/utils'
import { APPS, APP_BY_ID, type AppId } from '../apps/registry'
import { AppIcon } from './AppIcon'
import { TASKBAR_H, useWindowManager } from './windowStore'
import { PREF_ICON_CELLS, usePref } from './prefs'
import { cellsByName } from './DesktopIcons'

function useClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000)
    return () => clearInterval(t)
  }, [])
  return now
}

function matches(q: string) {
  const s = q.trim().toLowerCase()
  if (!s) return []
  return APPS.filter(a => `${a.title} ${a.label ?? ''} ${a.keywords ?? ''}`.toLowerCase().includes(s))
}

function StartMenu({ onClose }: { onClose: () => void }) {
  const wm = useWindowManager()
  const [, setCells] = usePref(PREF_ICON_CELLS, {})
  const open = (id: AppId) => { wm.open(id); onClose() }
  return (
    <div
      role="menu"
      aria-label="Start"
      data-start-menu
      className="absolute left-2 w-[min(380px,calc(100vw-1rem))] rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/95 backdrop-blur-xl shadow-[0_20px_60px_rgba(0,0,0,0.7),0_0_30px_rgba(168,85,247,0.25)] overflow-hidden"
      style={{ bottom: TASKBAR_H + 8 }}
    >
      <div className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-[#5b21b6]/70 to-[#a21caf]/50 border-b border-fuchsia-300/20">
        <img src="/icons/logo-128.png" alt="" className="h-10 w-10 object-contain" />
        <p className="font-display font-bold text-lg leading-none text-white">Roller<span className="text-fuchsia-300">Toolkit</span></p>
      </div>
      <div className="grid grid-cols-4 gap-1 p-3">
        {APPS.filter(a => a.onDesktop).map(a => (
          <button key={a.id} role="menuitem" type="button" onClick={() => open(a.id)}
            className="flex flex-col items-center gap-1.5 rounded-xl px-1 py-2 hover:bg-white/10 focus:bg-white/10 focus:outline-none">
            <AppIcon id={a.id} size={40} />
            <span className="text-[11px] leading-tight text-center text-slate-200 line-clamp-2">{a.label ?? a.title}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1 px-3 pb-3 pt-2 border-t border-white/10">
        <button role="menuitem" type="button" onClick={() => open('personalize')}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10">
          <Palette className="h-4 w-4 text-fuchsia-300" />Change wallpaper
        </button>
        <button role="menuitem" type="button" onClick={() => { setCells(cellsByName()); onClose() }}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10">
          <ArrowDownAZ className="h-4 w-4 text-fuchsia-300" />Sort icons by name
        </button>
        <button role="menuitem" type="button" onClick={() => open('welcome')}
          className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/10">
          <Sparkles className="h-4 w-4 text-fuchsia-300" />Welcome
        </button>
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
  const results = useMemo(() => matches(query), [query])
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

  const openApp = (id: AppId) => { wm.open(id); setQuery(''); setSearchFocused(false); setStartOpen(false) }
  const running = [...wm.windows].sort((a, b) => APPS.findIndex(x => x.id === a.id) - APPS.findIndex(x => x.id === b.id))

  return (
    <div ref={barRef} className="absolute inset-x-0 bottom-0 z-[1000]" style={{ height: TASKBAR_H }}>
      {startOpen && <StartMenu onClose={() => setStartOpen(false)} />}

      <div className="h-full flex items-center gap-1.5 px-2 bg-[#1a0f30]/90 backdrop-blur-xl border-t border-fuchsia-400/40 shadow-[0_-4px_24px_rgba(124,58,237,0.35)]">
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
          <img src="/icons/logo-128.png" alt="" className="h-9 w-9 object-contain" />
        </button>

        {/* Search (results open right above the box) */}
        <div className="relative hidden md:block">
        {searchFocused && query.trim() && (
          <div role="listbox" aria-label="Search results"
            className="absolute left-0 bottom-[calc(100%+14px)] w-[min(340px,calc(100vw-1rem))] rounded-xl border border-fuchsia-400/40 bg-[#1b1033]/95 backdrop-blur-xl p-1.5 shadow-2xl">
            {results.length === 0
              ? <p className="px-3 py-2 text-xs text-slate-400">No apps match "{query}".</p>
              : results.map((a, i) => (
                <button key={a.id} role="option" aria-selected={i === 0} type="button" onClick={() => openApp(a.id)}
                  className={cn('w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm text-white hover:bg-white/10', i === 0 && 'bg-white/5')}>
                  <AppIcon id={a.id} size={26} />{a.title}
                </button>
              ))}
          </div>
        )}
        <label className="flex h-9 w-48 items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-3 focus-within:border-fuchsia-400/60">
          <Search className="h-4 w-4 text-purple-200/70 shrink-0" />
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setSearchFocused(true) }}
            onFocus={() => { setSearchFocused(true); setStartOpen(false) }}
            onKeyDown={e => { if (e.key === 'Enter' && results[0]) openApp(results[0].id) }}
            placeholder="Search"
            aria-label="Search"
            className="w-full bg-transparent text-sm text-white placeholder:text-purple-200/50 focus:outline-none"
          />
        </label>
        </div>

        {/* Running apps */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
          {running.map(w => {
            const app = APP_BY_ID[w.id]
            const active = wm.activeId === w.id && !w.minimized
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => wm.toggleFromTaskbar(w.id)}
                title={app.title}
                aria-pressed={active}
                className={cn(
                  'relative h-10 shrink-0 flex items-center gap-2 rounded-xl px-2 lg:pr-3 border transition-colors',
                  active ? 'bg-fuchsia-500/25 border-fuchsia-300/50' : 'bg-white/5 border-white/10 hover:bg-white/10',
                  w.minimized && 'opacity-70',
                )}
              >
                <AppIcon id={w.id} size={24} />
                <span className="hidden lg:inline max-w-[150px] truncate text-sm text-white">{app.title}</span>
                <span className={cn('absolute bottom-0.5 left-1/2 -translate-x-1/2 h-[3px] rounded-full transition-all', active ? 'w-5 bg-fuchsia-300' : 'w-2 bg-purple-300/50')} />
              </button>
            )
          })}
        </div>

        {/* Tray */}
        <div className="flex items-center gap-3 pl-2 pr-1 text-purple-100">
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
