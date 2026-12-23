import { useEffect, useRef, useState } from 'react'
import { Droplet, Droplets, ExternalLink, Gauge, Hourglass, PawPrint, Snowflake, Timer, TrendingUp, Zap, type LucideIcon } from 'lucide-react'
import { freonValue, type FreonData } from '../../../lib/rcFreon'
import type { DetailProps } from '../eventTypes'
import rltIcon from '../../../assets/coins/rlt.svg'   // the RLT currency icon (prices)
import { freonFile, FREON_BACKGROUND } from './FreonBanner'

const RC_SITE = 'https://rollercoin.com'
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI']
/** an icon for each module (RollerCoin's own aren't in the config) */
const MODULE_ICON: Record<string, LucideIcon> = {
  pets_platforms_count: PawPrint, pets_efficiency_percent: Zap, pets_active_time_hours: Hourglass,
  freon_leakage_rate: Droplets, freon_leakage_speed: Timer, freon_load_efficiency: Gauge,
}
/** RollerCoin's module icons in src/assets/freon/, named after the module (ham_platforms.svg) or its type */
const iconOf = (m: { title: string; type: string }) => freonFile(m.title) ?? freonFile(m.type)
const XP_ICON = freonFile('xp')
const FREON_ICON = freonFile('freon')
/** the freon picture as a small inline icon (a drop if it's missing) */
const FreonMark = ({ className }: { className?: string }) =>
  FREON_ICON ? <img src={FREON_ICON} alt="" className={`${className ?? ''} object-contain`} style={{ imageRendering: 'pixelated' }} /> : <Droplet className={className} />
const num = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 2 })

/**
 * The Freon event: the cooling system's levels (how much freon it holds), its modules with every level's value
 * and price, and how to get freon. A player's own levels and freon aren't here: they're different for everyone.
 */
/** the bottom colour of a level tile: RollerCoin's own (from its page), else the level colour darkened */
const TILE_FILL: Record<string, string> = { '#2bd600': '#23b000', '#03e1e4': '#027c7e', '#d735bc': '#8c1c7a' }
const fillOf = (color: string) => TILE_FILL[color.toLowerCase()] ?? `color-mix(in srgb, ${color} 62%, #000)`

/** the width of an element, kept up to date as the window is resized */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el); setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** a module card needs about this much room for its four tiles at full size */
const MODULE_W = 380, SIDE_W = 280, GAP = 12

export default function FreonDetail({ event }: DetailProps) {
  const ev = (event.data as FreonData | null) ?? null
  // the layout follows the space this box really has (the window can be any size), so tiles never get squeezed:
  // the side column sits beside the modules only with room for two module columns, else it goes below; the
  // Hamsters and Freon columns sit side by side only when both fit at full size
  const [box, width] = useWidth<HTMLDivElement>()
  const side = width >= 2 * MODULE_W + GAP + SIDE_W + GAP + 24
  const twoCols = (side ? width - SIDE_W - GAP : width) - 24 >= 2 * MODULE_W + GAP
  // the room inside one module card; too little for four tiles in a row → two rows of two
  const cardW = ((side ? width - SIDE_W - GAP : width) - 24 - (twoCols ? GAP : 0)) / (twoCols ? 2 : 1) - 24
  const tileCols = width > 0 && cardW < 300 ? 2 : 4
  const narrow = width > 0 && width < 420
  if (!ev || (!ev.modules?.length && !ev.levels?.length)) {
    return <p className="text-sm text-slate-400">The details for this Freon event aren't added yet.</p>
  }
  return (
    <div>{/* the pattern is on the whole event box (EventsApp) */}
    {/* like RollerCoin's page: solid panels over the pattern; the modules on the left, the cooling system's
        levels and how to get freon on the right (below, on narrow screens); no wider than it needs */}
    <div ref={box} className="mx-auto grid max-w-[1240px] items-start gap-3" style={{ gridTemplateColumns: side ? `minmax(0,1fr) ${SIDE_W}px` : undefined }}>
      {/* the modules, each level's value and price */}
      {ev.modules.length > 0 && (
        <section className={`space-y-2 rounded-xl border border-[#45426a] bg-[#2a2840] ${narrow ? 'p-2' : 'p-3'}`}>
          <h4 className="font-display text-base font-bold uppercase tracking-wider text-cyan-200">Modules</h4>
          <div className="grid items-start gap-2.5" style={{ gridTemplateColumns: twoCols ? 'repeat(2, minmax(0, 1fr))' : undefined }}>
            {/* the hamster modules on the left, the freon ones on the right */}
            {[ev.modules.filter(m => m.type.startsWith('pets_')), ev.modules.filter(m => !m.type.startsWith('pets_'))].map((column, ci) => (
            <div key={ci} className="space-y-2.5">
            <p className="text-sm font-bold uppercase tracking-wide text-slate-300">{ci === 0 ? 'Hamsters' : 'Freon'}</p>
            {column.map(m => {
              const Icon = MODULE_ICON[m.type] ?? Zap
              return (
                <div key={m.id} className={`rounded-xl bg-black/25 ${narrow ? 'p-2.5' : 'p-3'}`}>
                  <div className="mb-2 flex items-start gap-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center text-cyan-300">
                      {iconOf(m) ? <img src={iconOf(m)!} alt="" className="h-8 w-8 object-contain" /> : <Icon className="h-6 w-6" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-base font-bold text-white">{m.title}</p>
                      {m.description && <p className="text-xs text-slate-300">{m.description}</p>}
                    </div>
                  </div>
                  <div className={`grid gap-1.5 ${tileCols === 2 ? 'mx-auto max-w-[240px] grid-cols-2 gap-y-2.5' : 'max-w-[360px] grid-cols-4'}`}>
                    {m.levels.map((l, li) => {
                      // like RollerCoin's tiles: the level's colour rising from black, a border and LVL tab in that colour,
                      // the module's icon tinted with it, and the module XP it has given by then (❄)
                      const color = l.color ?? '#514e72'
                      const xp = m.levels.slice(0, li + 1).reduce((sum, x) => sum + x.xp, 0)
                      const icon = iconOf(m)
                      return (
                        <div key={l.level} className="min-w-0 text-center">
                          <div className="relative aspect-[84/66] overflow-hidden rounded-md border-2"
                            style={{ borderColor: color, background: `linear-gradient(to top, ${l.gradient ?? fillOf(color)} 0%, #000 100%)` }}>
                            <span className="absolute left-0 top-0 rounded-br-md bg-black/45 px-1.5 py-px text-[10px] font-bold leading-tight tracking-wide" style={{ color }}>LVL: {ROMAN[l.level] ?? l.level}</span>
                            {xp > 0 && <span className="absolute right-1 top-0.5 inline-flex items-center gap-0.5 text-[11px] font-bold leading-tight text-white">
                              {XP_ICON ? <img src={XP_ICON} alt="XP" className="h-3 w-3" style={{ imageRendering: 'pixelated' }} /> : <Snowflake className="h-3 w-3" />}{xp}</span>}
                            <span className="absolute inset-0 top-4 grid place-items-center">
                              {icon
                                // the icon as a mask, filled with the level's colour (as on RollerCoin)
                                ? <span role="img" aria-label={m.title} className="h-7 w-7" style={{ backgroundColor: color, WebkitMaskImage: `url("${icon}")`, maskImage: `url("${icon}")`, WebkitMaskSize: 'contain', maskSize: 'contain', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' }} />
                                : <Icon className="h-6 w-6" style={{ color }} />}
                            </span>
                          </div>
                          <p className="mt-0.5 whitespace-nowrap text-sm font-bold tabular-nums text-white">{freonValue(m.type, l.value)}</p>
                          <p className="inline-flex items-center justify-center gap-1 text-[13px] font-bold tabular-nums text-slate-200">
                            {l.price ? <><img src={rltIcon} alt="RLT" className="h-3.5 w-3.5" />{num(l.price)}</> : <span className="font-bold text-slate-400">free</span>}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            </div>
            ))}
          </div>
        </section>
      )}
      <aside className="space-y-3">
      {/* the cooling system: each level holds more freon */}
      {ev.levels.length > 0 && (
        <section className="space-y-2 rounded-xl border border-[#45426a] bg-[#2a2840] p-3">
          <h4 className="font-display text-base font-bold uppercase tracking-wider text-cyan-200">Cooling system levels</h4>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: side ? undefined : 'repeat(auto-fill, minmax(190px, 1fr))' }}>
            {ev.levels.map(l => (
              <div key={l.level} className="flex items-center gap-2.5 rounded-lg bg-black/25 p-2">
                <div className="min-w-0 text-xs">
                  <p className="font-display text-sm font-bold text-white">Level {ROMAN[l.level] ?? l.level}</p>
                  {/* level, then its max freon, then the XP it takes (each on its own line) */}
                  <p className="flex items-center gap-1 text-cyan-200"><FreonMark className="h-3.5 w-3.5" /><b className="tabular-nums">{num(l.freonLimit)}</b> max</p>
                  <p className="flex items-center gap-1 text-slate-300">
                    {XP_ICON ? <img src={XP_ICON} alt="" className="h-3.5 w-3.5" style={{ imageRendering: 'pixelated' }} /> : <TrendingUp className="h-3.5 w-3.5" />}
                    {l.xp ? <><b className="tabular-nums text-white">{l.xp}</b> XP</> : 'start'}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">Upgrading modules gives XP; enough XP raises the cooling system's level and how much freon it can hold.</p>
        </section>
      )}
      {ev.howToGet?.length > 0 && (
        <section className="space-y-2 rounded-xl border border-[#45426a] bg-[#2a2840] p-3">
          <h4 className="font-display text-base font-bold uppercase tracking-wider text-cyan-200">How to get freon</h4>
          <ul className="space-y-1">
            {ev.howToGet.map((h, i) => (
              <li key={i} className="flex items-center gap-2 text-sm text-slate-200">
                <FreonMark className="h-4 w-4 shrink-0 text-cyan-300" />
                {h.link
                  ? <a href={`${RC_SITE}${h.link.startsWith('/') ? '' : '/'}${h.link}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-cyan-200">{h.text}<ExternalLink className="h-3 w-3 text-slate-500" /></a>
                  : h.text}
              </li>
            ))}
          </ul>
        </section>
      )}
      </aside>
    </div>
    </div>
  )
}
