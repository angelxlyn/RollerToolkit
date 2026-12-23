import { Clock, Gift, Vote } from 'lucide-react'
import { RarityCorner } from '../../../components/RarityIcon'
import type { EventReward } from '../../../lib/rcEvents'
import { rcImg } from '../../../lib/rcImage'
import type { VotingData, VotingOffer, VotingOption, VotingSide } from '../../../lib/rcVoting'
import { formatHashrate, RC } from '../../../lib/utils'
import { useElementWidth } from '../../../hooks/useElementWidth'
import { TrimmedImg } from '../../../components/TrimmedImg'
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

/** how long a vote takes, like RollerCoin's vote timer: "0h 00m 59s" (always the hours, two-digit minutes and seconds) */
function durationText(sec: number) {
  if (sec <= 0) return 'instant'
  // RollerCoin's timer starts a second under the full time (a 1 minute vote shows "0h 00m 59s")
  const t = Math.max(0, Math.floor(sec) - 1)
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60
  const p2 = (x: number) => String(x).padStart(2, '0')
  return `${h}h ${p2(m)}m ${p2(s)}s`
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

/** the two sides' colours, the same red and blue as the VS between them */
const SIDE_CLS = [
  { tag: 'border-rose-400/40 bg-rose-500/15 text-rose-200', card: 'border-rose-400/35 bg-gradient-to-b from-rose-500/10 to-transparent', name: 'text-rose-200', border: 'border-rose-500/80' },
  { tag: 'border-sky-400/40 bg-sky-500/15 text-sky-200', card: 'border-sky-400/35 bg-gradient-to-b from-sky-500/10 to-transparent', name: 'text-sky-200', border: 'border-sky-500/80' },
]

/** one miner to vote for, laid out like RollerCoin's vote card: its name, power and what a vote takes on one side,
 *  the miner with the day's time left on the other (mirrored for the right-hand side), in its side's colour */
function OptionCard({ opt, sideIndex, mirror }: {
  opt: VotingOption; side?: VotingSide; sideIndex: number; mirror?: boolean
}) {
  // two columns: what a vote takes · the vote's name, power and miner; in one column (a narrow
  // card) the miner comes right under its name and power, then what a vote takes, then the time
  const [cardRef, cardW] = useElementWidth<HTMLDivElement>()
  const stacked = cardW > 0 && cardW < 2 * 112 + 8 + 32 + 180 + 28   // the cost boxes, the gap and the miner side don't fit in a row
  const head = (
      <div className="min-w-0 max-w-full text-center">
        <p className="truncate text-sm text-slate-300" title={opt.name}>{opt.name}</p>
        <p className="font-display text-base font-bold tabular-nums text-white">
          {formatHashrate(opt.power)}{opt.bonus > 0 && <span className="text-sm font-semibold text-cyan-300"> | {pct(opt.bonus)}</span>}
        </p>
      </div>
  )
  const cost = (
      // what one vote takes: the ticket(s) and the price in one row
      <div className="flex w-full flex-wrap justify-center gap-2">
        {opt.tickets.map((t, i) => (
          <span key={t.itemId || i} title={`${t.count} ticket${t.count === 1 ? '' : 's'} a vote`}
            className="inline-flex h-10 min-w-[7rem] items-center justify-center gap-2 rounded-lg bg-black/30 px-2.5 text-base font-bold tabular-nums text-white">
            {/* the ticket at its own shape (no empty space beside it), as tall as the box allows */}
            {t.image && <TrimmedImg src={rcImg(t.image)} height={24} maxWidth={60} style={{ imageRendering: 'pixelated' }} />}
            ×{t.count}
          </span>
        ))}
        {opt.price > 0 && (
          <span title={`${fmt(opt.price)} ${opt.currency.toUpperCase()} a vote`}
            className="inline-flex h-10 min-w-[7rem] items-center justify-center gap-2 rounded-lg bg-black/30 px-3 text-base font-bold tabular-nums text-white">
            <img src={RC.currencyIcon(opt.currency)} alt="" className="h-6 w-6 object-contain" onError={e => { e.currentTarget.style.display = 'none' }} />
            {opt.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        )}
      </div>
  )
  const miner = (
      <div className="flex w-full items-center justify-center">
        {/* at its own shape, so there's no empty band between the name and the miner */}
        {opt.filename && <TrimmedImg src={RC.minerImage(opt.filename)} alt={opt.name} height={64} maxWidth={130} style={{ imageRendering: 'pixelated' }} />}
      </div>
  )
  const time = opt.craftSeconds > 0 && (
        <span className="inline-flex items-center gap-1 rounded-lg border border-purple-400/25 bg-purple-500/15 px-2.5 py-1 text-xs font-semibold tabular-nums text-purple-200">
          <Clock className="h-3.5 w-3.5" /> {durationText(opt.craftSeconds)}
        </span>
  )
  // side by side: what a vote takes (ticket, price, time) on the outer side; the vote's name and power with its
  // miner on the inner side
  const info = <div className="flex min-w-0 flex-col items-center justify-center gap-2">{cost}{time}</div>
  const picture = <div className="flex w-[180px] max-w-full flex-col items-center justify-center gap-1">{head}{miner}</div>
  return (
    // two equal halves that fill the card (one column when it gets too narrow)
    // (the two halves sit together in the middle, not spread to the card's edges)
    <div ref={cardRef} className={`flex min-w-0 flex-wrap items-center justify-center gap-x-8 gap-y-3 rounded-xl border-2 bg-tint-14111f p-3 ${SIDE_CLS[sideIndex % 2].border}`}>
      {stacked ? <div className="flex min-w-0 flex-col items-center gap-2">{head}<div className="-mt-1">{miner}</div>{cost}{time}</div>
        : mirror ? <>{picture}{info}</> : <>{info}{picture}</>}
    </div>
  )
}

/** the big VS between the two votes (the same red-to-blue as the two sides) */
const BigVs = () => (
  <span className="select-none bg-gradient-to-b from-rose-400 via-white to-sky-400 bg-clip-text px-2 font-display text-7xl font-black italic tracking-wider text-transparent">VS</span>
)

/** a day's votes in the same order as the sides: each vote goes under the side whose name it shares a word with
 *  ("Claus Vote" → Naughty Claus), so the first side is always on the left */
function inSideOrder(options: VotingOption[], sides: VotingSide[]): VotingOption[] {
  if (sides.length < 2) return options
  const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && w !== 'vote')
  const sideOf = (o: VotingOption) => sides.findIndex(sd => words(sd.name).some(w => words(o.name).includes(w)))
  const ranked = options.map((o, i) => ({ o, i, side: sideOf(o) }))
  if (ranked.some(r => r.side < 0)) return options
  return ranked.sort((a, b) => a.side - b.side || a.i - b.i).map(r => r.o)
}

function OfferMatchup({ offer, now, wide, sides }: { offer: VotingOffer; now: number; wide: boolean; sides: VotingSide[] }) {
  const endMs = offer.end ? new Date(offer.end).getTime() : null
  const active = endMs != null && endMs > now
  const [left, right, ...rest] = inSideOrder(offer.options, sides)
  const card = (opt: VotingOption, i: number, mirror = false) =>
    <OptionCard key={opt.id} opt={opt} side={sides[i]} sideIndex={i} mirror={mirror} />
  return (
    <div className="space-y-3 rounded-xl border border-slate-700 bg-tint-1d1730 p-3.5">
      {/* the day's title in the middle, its time left in the box's top-right corner */}
      <div className="relative flex min-h-[28px] items-center justify-center">
        <h4 className={`font-display text-lg font-bold text-white ${wide ? 'px-28 text-center' : 'w-full pr-28 text-left'}`}>{offer.title}</h4>
        {endMs != null && (
          <span className={`absolute right-0 top-0 inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-bold tabular-nums ${active ? 'bg-purple-500/25 text-white' : 'bg-slate-700/60 text-slate-400'}`}>
            <Clock className="h-3.5 w-3.5" />{active ? countdown(endMs - now) : 'ended'}
          </span>
        )}
      </div>
      {left && right ? (
        // the two side by side with VS between them (the right one mirrored); stacked in a narrow window
        <div className="grid items-center gap-3" style={{ gridTemplateColumns: wide ? 'minmax(0,1fr) auto minmax(0,1fr)' : 'minmax(0,1fr)' }}>
          {card(left, 0)}
          <div className="flex items-center justify-center"><BigVs /></div>
          {card(right, 1, wide)}
        </div>
      ) : (
        <div className="grid gap-3" style={{ gridTemplateColumns: wide ? 'repeat(2, minmax(0,1fr))' : 'minmax(0,1fr)' }}>
          {offer.options.map((opt, i) => card(opt, i))}
        </div>
      )}
      {rest.length > 0 && (
        <div className="grid gap-3" style={{ gridTemplateColumns: wide ? 'repeat(2, minmax(0,1fr))' : 'minmax(0,1fr)' }}>
          {rest.map((opt, i) => card(opt, i + 2))}
        </div>
      )}
    </div>
  )
}

export default function VotingDetail({ event, now }: DetailProps) {
  // the matchups go side by side when the window has room (by its width, not the screen's)
  const [rootRef, rootW] = useElementWidth<HTMLDivElement>()
  const data = (event.data as (VotingData & { rewardIcon?: string | null }) | null) ?? null
  const levels = data?.levels ?? []
  const offers = data?.offers ?? []
  const sides = (data?.sides ?? []).filter(sd => sd.name || sd.perks?.length)

  if (!data || (!levels.length && !offers.length)) {
    return <p className="text-sm text-slate-400">The levels and votes for this voting event aren't added yet.</p>
  }

  const icon = typeof data.rewardIcon === 'string' && /^https:\/\//.test(data.rewardIcon) ? rcImg(data.rewardIcon) : null
  const IconImg = ({ cls }: { cls: string }) => icon ? <img src={icon} alt="" className={`${cls} object-contain`} /> : <Vote className={`${cls} text-amber-300`} />

  return (
    <div ref={rootRef} className="space-y-4">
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
                      <IconImg cls="h-4 w-4" />{l.xp.toLocaleString()}
                    </span>
                    <span title={`Level ${l.level}`} className="grid place-items-center h-[68px] w-full max-w-[120px] rounded-lg border border-slate-600 bg-tint-2b2541">
                      {r ? <LevelReward r={r} /> : null}
                    </span>
                    {r && (
                      <span className="block max-w-full text-[11px] leading-tight text-slate-200">
                        <span className="line-clamp-2">{r.miner ? r.miner.name : r.label}</span>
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

      {/* what each side unlocks if it wins (typed in admin) */}
      {sides.length > 0 && (
        <div className="rounded-xl border border-slate-700 bg-tint-1d1730 p-3.5">
          <h4 className="mb-1 font-display text-base font-bold text-white">{sides.map(sd => sd.name).join(' vs. ')}</h4>
          <p className="mb-3 text-xs text-slate-400">
            {sides.length === 2
              ? `${sides[0].name} and ${sides[1].name} are competing to decide who brings the better holiday bonuses!`
              : 'The winning side unlocks all its bonuses.'}
          </p>
          <div className="grid gap-3" style={{ gridTemplateColumns: rootW >= 560 ? `repeat(${Math.min(sides.length, 2)}, minmax(0,1fr))` : 'minmax(0,1fr)' }}>
            {sides.map((sd, i) => (
              <div key={i} className={`rounded-xl border p-3 ${SIDE_CLS[i % 2].card}`}>
                <p className={`font-display text-base font-bold ${SIDE_CLS[i % 2].name}`}>{sd.name}</p>
                {sd.perks.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm text-slate-200">
                    {sd.perks.map((perk, j) => <li key={j} className="leading-snug">{perk}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Daily voting matchups (newest day on top, earlier days still shown below) */}
      {offers.length > 0 && (
        <div className="space-y-3">
          {offers.map(o => <OfferMatchup key={o.id} offer={o} now={now} wide={rootW >= 560} sides={sides} />)}
        </div>
      )}
    </div>
  )
}
