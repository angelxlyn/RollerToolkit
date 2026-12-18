import { Droplet, Droplets, ExternalLink, Gauge, Hourglass, PawPrint, Snowflake, Timer, TrendingUp, Zap, type LucideIcon } from 'lucide-react'
import { freonValue, type FreonData } from '../../../lib/rcFreon'
import type { DetailProps } from '../eventTypes'
import rltIcon from '../../../assets/rewards/rlt.png'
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
const num = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 2 })

/**
 * The Freon event: the cooling system's levels (how much freon it holds), its modules with every level's value
 * and price, and how to get freon. A player's own levels and freon aren't here: they're different for everyone.
 */
export default function FreonDetail({ event }: DetailProps) {
  const ev = (event.data as FreonData | null) ?? null
  if (!ev || (!ev.modules?.length && !ev.levels?.length)) {
    return <p className="text-sm text-slate-400">The details for this Freon event aren't added yet.</p>
  }
  return (
    <div className="space-y-4 rounded-xl p-3" style={FREON_BACKGROUND ? { backgroundImage: `url("${FREON_BACKGROUND}")`, backgroundSize: '192px', imageRendering: 'pixelated' } : undefined}>
      {/* the cooling system: each level holds more freon */}
      {ev.levels.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-200">Cooling system levels</h4>
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(150px, 1fr))` }}>
            {ev.levels.map(l => (
              <div key={l.level} className="flex items-center gap-2.5 rounded-xl bg-black/30 p-2.5">
                {/* the station picture is an animation strip (5220 × 130), so a drop stands in for it */}
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-cyan-500/15 text-cyan-300"><Droplets className="h-5 w-5" /></span>
                <div className="min-w-0 text-xs">
                  <p className="font-display text-sm font-bold text-white">Level {ROMAN[l.level] ?? l.level}</p>
                  <p className="inline-flex items-center gap-1 text-cyan-200"><Droplet className="h-3.5 w-3.5" /><b className="tabular-nums">{num(l.freonLimit)}</b> max</p>
                  <p className="inline-flex items-center gap-1 text-slate-400"><TrendingUp className="h-3.5 w-3.5" />{l.xp ? `${l.xp} XP` : 'start'}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500">Upgrading modules gives XP; enough XP raises the cooling system's level and how much freon it can hold.</p>
        </section>
      )}

      {/* the modules, each level's value and price */}
      {ev.modules.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-200">Modules</h4>
          <div className="grid items-start gap-2.5 md:grid-cols-2">
            {/* the hamster modules on the left, the freon ones on the right */}
            {[ev.modules.filter(m => m.type.startsWith('pets_')), ev.modules.filter(m => !m.type.startsWith('pets_'))].map((column, ci) => (
            <div key={ci} className="space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{ci === 0 ? 'Hamsters' : 'Freon'}</p>
            {column.map(m => {
              const Icon = MODULE_ICON[m.type] ?? Zap
              return (
                <div key={m.id} className="rounded-xl bg-black/30 p-3">
                  <div className="mb-2 flex items-start gap-2.5">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-cyan-500/15 text-cyan-300">
                      {iconOf(m) ? <img src={iconOf(m)!} alt="" className="h-6 w-6 object-contain" /> : <Icon className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display font-bold text-white">{m.title}</p>
                      {m.description && <p className="text-xs text-slate-400">{m.description}</p>}
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {m.levels.map((l, li) => {
                      // like RollerCoin's tiles: the level's colour fading down, its LVL tab, the module's icon,
                      // and the module XP it has given by then (❄)
                      const base = l.color ?? '#514e72'
                      const plain = base.toLowerCase() === '#514e72'
                      const xp = m.levels.slice(0, li + 1).reduce((sum, x) => sum + x.xp, 0)
                      const icon = iconOf(m)
                      return (
                        <div key={l.level} className="text-center">
                          <div className="relative aspect-[5/4] overflow-hidden rounded-lg border-2"
                            style={{ borderColor: plain ? '#4b4870' : base, background: plain ? '#2f2c48' : `linear-gradient(180deg, ${base}b3 0%, ${l.gradient ?? base}99 100%), #1a1630` }}>
                            <span className="absolute left-0 top-0 rounded-br-md bg-black/45 px-1.5 py-0.5 text-[10px] font-bold text-white">LVL: {ROMAN[l.level] ?? l.level}</span>
                            {xp > 0 && <span className="absolute right-1 top-0.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-white">
                              {XP_ICON ? <img src={XP_ICON} alt="XP" className="h-3 w-3" style={{ imageRendering: 'pixelated' }} /> : <Snowflake className="h-2.5 w-2.5" />}{xp}</span>}
                            <span className="absolute inset-0 top-3 grid place-items-center">
                              {icon
                                ? <img src={icon} alt="" className="h-8 w-8 object-contain" style={{ imageRendering: 'pixelated' }} />
                                : <Icon className={`h-7 w-7 ${plain ? 'text-slate-300' : 'text-white'}`} />}
                            </span>
                          </div>
                          <p className="mt-1 text-[13px] font-bold tabular-nums text-white">{freonValue(m.type, l.value)}</p>
                          <p className="inline-flex items-center justify-center gap-0.5 text-[11px] tabular-nums text-slate-400">
                            {l.price ? <><img src={rltIcon} alt="" className="h-3 w-3" />{num(l.price)}</> : 'free'}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                  {/* what has to be upgraded first (the same for every level that needs it) */}
                  {(() => {
                    const reqs = [...new Map(m.levels.flatMap(l => l.requires.map(r => [`${r.module}:${r.level}`, r] as const))).values()]
                    return reqs.length ? <p className="mt-1.5 text-[11px] text-amber-200/80">Needs {reqs.map(r => `${r.module} level ${ROMAN[r.level] ?? r.level}`).join(', ')} first</p> : null
                  })()}
                </div>
              )
            })}
            </div>
            ))}
          </div>
        </section>
      )}

      {ev.howToGet?.length > 0 && (
        <section className="space-y-2">
          <h4 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-200">How to get freon</h4>
          <ul className="space-y-1">
            {ev.howToGet.map((h, i) => (
              <li key={i} className="flex items-center gap-2 text-sm text-slate-200">
                <Droplet className="h-4 w-4 shrink-0 text-cyan-300" />
                {h.link
                  ? <a href={`${RC_SITE}${h.link.startsWith('/') ? '' : '/'}${h.link}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-cyan-200">{h.text}<ExternalLink className="h-3 w-3 text-slate-500" /></a>
                  : h.text}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
