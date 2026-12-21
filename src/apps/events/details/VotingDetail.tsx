import { Clock, Gift, Vote } from 'lucide-react'
import { RarityCorner } from '../../../components/RarityIcon'
import type { EventReward } from '../../../lib/rcEvents'
import { rcImg } from '../../../lib/rcImage'
import type { VotingData, VotingOffer, VotingOption } from '../../../lib/rcVoting'
import { formatHashrate, RC } from '../../../lib/utils'
import rltIcon from '../../../assets/rewards/rlt.png'
import type { DetailProps } from '../eventTypes'

const REWARD_ICONS = Object.fromEntries(
  Object.entries(import.meta.glob('../../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
    .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]),
)
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']
const fmt = (x: number) => (Number.isInteger(x) ? x : Math.round(x * 100) / 100).toLocaleString()
const pct = (x: number) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`

function countdown(ms: number) {
  if (ms <= 0) return 'ended'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  if (d) return `${d}d ${h}h ${m}m`
  if (h) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}

function durationText(sec: number) {
  if (sec <= 0) return 'instant'
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  const parts: string[] = []
  if (h) parts.push(`${h}h`)
  if (m) parts.push(`${m}m`)
  if (s || !parts.length) parts.push(`${s}s`)
  return parts.join(' ')
}

function LevelReward({ r }: { r: EventReward }) {
  let src: string | undefined
  if (r.miner && (r.miner.filename || r.itemId)) src = RC.minerImage(r.miner.filename || r.itemId!)
  else if (r.type === 'money') src = REWARD_ICONS[(r.label.split(' ').pop() ?? '').toLowerCase()]
  else src = REWARD_ICONS[r.type.toLowerCase()] ?? (r.itemId ? REWARD_ICONS[r.itemId.toLowerCase()] : undefined) ?? (r.image ? rcImg(r.image) : undefined)

  if (!src) return <span title={r.label}><Gift className="h-7 w-7 text-amber-300" /></span>
  const img = (
    <img
      src={src}
      alt={r.label}
      title={r.label}
      className="h-10 max-w-[64px] object-contain"
      style={{ imageRendering: r.miner || r.rack ? 'pixelated' : undefined }}
      loading="lazy"
      onError={e => { e.currentTarget.style.display = 'none' }}
    />
  )
  if (!r.miner) return img
  return (
    <span className="relative inline-block">
      {img}
      <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />
    </span>
  )
}

function OptionCard({ opt, side }: { opt: VotingOption; side: 'left' | 'right' }) {
  const accent = side === 'left'
    ? 'border-rose-500/45 bg-gradient-to-b from-rose-500/10 to-tint-1d1730'
    : 'border-sky-500/45 bg-gradient-to-b from-sky-500/10 to-tint-1d1730'
  return (
    <div className={`rounded-xl border p-3 flex flex-col items-center text-center gap-2 ${accent}`}>
      <div className="space-y-0.5">
        <p className="font-display text-base font-bold text-white leading-tight">{opt.name}</p>
        <p className="text-xs font-semibold tabular-nums text-yellow-300">
          {formatHashrate(opt.power)}
          {opt.bonus > 0 && <span className="text-cyan-300"> | {pct(opt.bonus)}</span>}
        </p>
      </div>

      <div className="relative flex h-20 w-full items-center justify-center">
        {opt.filename && (
          <img
            src={RC.minerImage(opt.filename)}
            alt={opt.name}
            loading="lazy"
            className="max-h-20 max-w-[130px] object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
        )}
        <RarityCorner rarity={RARITY_BY_LEVEL[opt.level] ?? 'common'} />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1.5 w-full pt-1">
        {opt.tickets.map((t, i) => (
          <span
            key={t.itemId || i}
            className="inline-flex items-center gap-1.5 rounded-lg bg-black/35 border border-white/10 px-2.5 py-1 text-xs font-semibold text-white tabular-nums"
          >
            {t.image && <img src={rcImg(t.image)} alt="" className="h-4 w-7 object-contain" style={{ imageRendering: 'pixelated' }} />}
            ×{t.count}
          </span>
        ))}
        {opt.price > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-black/35 border border-white/10 px-2.5 py-1 text-xs font-semibold text-white tabular-nums">
            {opt.currency.toUpperCase() === 'RLT' && <img src={rltIcon} alt="RLT" className="h-4 w-4 object-contain" />}
            {fmt(opt.price)} {opt.currency.toUpperCase() === 'RLT' ? '' : opt.currency}
          </span>
        )}
        {opt.craftSeconds > 0 && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-purple-500/15 border border-purple-400/25 px-2.5 py-1 text-xs font-semibold text-purple-200 tabular-nums">
            <Clock className="h-3.5 w-3.5" /> {durationText(opt.craftSeconds)}
          </span>
        )}
      </div>
    </div>
  )
}

function OfferMatchup({ offer, now }: { offer: VotingOffer; now: number }) {
  const endMs = offer.end ? new Date(offer.end).getTime() : null
  const active = endMs != null && endMs > now
  const [left, right, ...rest] = offer.options
  return (
    <div className="rounded-xl border border-slate-800 bg-tint-1d1730 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-display text-base font-bold text-white">{offer.title}</h4>
        {endMs != null && (
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
            active ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-300' : 'bg-slate-700/60 text-slate-400'
          }`}>
            <Clock className="h-3 w-3" /> {active ? `${countdown(endMs - now)} left` : 'ended'}
          </span>
        )}
      </div>

      {left && right ? (
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center">
          <OptionCard opt={left} side="left" />
          <div className="flex items-center justify-center">
            <span className="font-display text-xl font-black italic tracking-wider px-2 bg-gradient-to-b from-rose-400 via-white to-sky-400 bg-clip-text text-transparent select-none">
              VS
            </span>
          </div>
          <OptionCard opt={right} side="right" />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {offer.options.map((opt, i) => <OptionCard key={opt.id} opt={opt} side={i % 2 === 0 ? 'left' : 'right'} />)}
        </div>
      )}

      {rest.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {rest.map((opt, i) => <OptionCard key={opt.id} opt={opt} side={i % 2 === 0 ? 'left' : 'right'} />)}
        </div>
      )}
    </div>
  )
}

export default function VotingDetail({ event, now }: DetailProps) {
  const data = (event.data as (VotingData & { rewardIcon?: string | null }) | null) ?? null
  const levels = data?.levels ?? []
  const offers = data?.offers ?? []

  if (!data || (!levels.length && !offers.length)) {
    return <p className="text-sm text-slate-400">The levels and votes for this voting event aren't added yet.</p>
  }

  const icon = typeof data.rewardIcon === 'string' && /^https:\/\//.test(data.rewardIcon) ? rcImg(data.rewardIcon) : null
  const IconImg = ({ cls }: { cls: string }) => icon ? <img src={icon} alt="" className={`${cls} object-contain`} /> : <Vote className={`${cls} text-amber-300`} />

  return (
    <div className="space-y-4">
      {/* Progression levels track (Puzzle style) */}
      {levels.length > 0 && (
        <div className="thin-scroll overflow-x-auto rounded-xl border border-slate-700 bg-tint-1d1730 px-3 pt-3 pb-3">
          <div className="relative grid gap-2" style={{ gridTemplateColumns: `36px repeat(${levels.length}, minmax(0, 1fr))`, minWidth: 36 + levels.length * 78 }}>
            <div className="absolute left-4 right-4 top-[58px] h-1.5 rounded-full bg-slate-600/70" />
            <div className="relative flex flex-col items-center pt-[46px]"><IconImg cls="h-7 w-7" /></div>
            {levels.map(l => {
              const r = l.rewards[0]
              return (
                <div key={l.level} className="relative flex justify-end min-w-0">
                  <div className="flex flex-col items-center gap-1 w-full max-w-[120px] min-w-0 text-center">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-300 tabular-nums h-5" title={`Level ${l.level}: ${l.xp} votes`}>
                      <IconImg cls="h-4 w-4" />{l.xp}
                    </span>
                    <span title={`Level ${l.level}`} className="grid place-items-center h-[68px] w-full max-w-[120px] rounded-lg border border-slate-600 bg-tint-2b2541">
                      {r ? <LevelReward r={r} /> : null}
                    </span>
                    {r && (
                      <span className="text-[11px] leading-tight text-slate-200 line-clamp-2">
                        {r.miner ? r.miner.name : r.label}
                        {r.miner && (
                          <span className="block text-[10px] text-slate-400 tabular-nums">
                            {formatHashrate(r.miner.power)} | <span className="text-cyan-300">{pct(r.miner.bonus)}</span>
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Daily voting matchups (newest day on top, earlier days still shown below) */}
      {offers.length > 0 && (
        <div className="space-y-3">
          {offers.map(o => <OfferMatchup key={o.id} offer={o} now={now} />)}
        </div>
      )}
    </div>
  )
}
