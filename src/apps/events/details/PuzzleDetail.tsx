import { useState } from 'react'
import { Gamepad2, ShoppingCart, Package, Clock, Puzzle as PuzzleIcon, Gift, Repeat2 } from 'lucide-react'
import { RC, formatHashrate } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { RarityIcon } from '../../../components/RarityIcon'
import type { ProgressionData, EventReward, EventTask, BoardTile } from '../../../lib/rcEvents'
import type { DetailProps } from '../eventTypes'
import { TotalsCard, levelTotals, boardTotals } from './RewardTotals'

/**
 * Puzzle event (RollerCoin calls it spin_event), laid out like RollerCoin's page:
 * the level track (XP per level and its reward), the tasks that give spins, and the board of
 * random rewards a spin can give. Everything comes from the admin's paste; nothing personal.
 */

// reward pictures saved in src/assets/rewards (rst.png, power.webp, …), by name
const REWARD_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']

function countdown(ms: number) {
  if (ms <= 0) return 'ended'
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d ? `${d}d : ${h}h : ${String(m % 60).padStart(2, '0')}m` : `${h}h : ${String(m % 60).padStart(2, '0')}m`
}

/** a small picture for a level's reward (the miner, or the coin / power icon) */
function RewardThumb({ r, size = 30 }: { r: EventReward; size?: number }) {
  let src: string | undefined
  if (r.miner && (r.miner.filename || r.itemId)) src = RC.minerImage(r.miner.filename || r.itemId!)
  else if (r.type === 'money') src = REWARD_ICONS[(r.label.split(' ').pop() ?? '').toLowerCase()]
  // a saved icon for the reward type (power, season XP…) or for the item (by its id), else the item's own picture
  else src = REWARD_ICONS[r.type.toLowerCase()] ?? (r.itemId ? REWARD_ICONS[r.itemId.toLowerCase()] : undefined) ?? (r.image ? rcImg(r.image) : undefined)
  return src
    ? <img src={src} alt={r.label} title={r.label} style={{ height: size, maxWidth: size * 1.6 }} className="object-contain" loading="lazy"
        onError={e => { e.currentTarget.style.display = 'none' }} />
    : <span title={r.label}><Gift className="text-amber-300" style={{ height: size * 0.7, width: size * 0.7 }} /></span>
}

/** the number in a task's title ("Win 99 Games" -> 99), when the count isn't saved */
const taskNum = (t: EventTask) => Number(t.title.match(/[\d,.]+/)?.[0]?.replace(/,/g, '') ?? 0)
/** task groups in the order shown: games, then loot boxes, then exchanges */
const taskGroup = (t: EventTask) => /game/i.test(t.type) ? 0 : /lootbox|case/i.test(t.type) ? 1 : /rlt|exchange|spend/i.test(t.type) ? 2 : 3
function LevelReward({ r }: { r: EventReward }) {
  if (r.miner) {
    return (
      <span className="relative inline-block">
        <RewardThumb r={r} size={40} />
        <span className="absolute -left-1.5 -top-0.5"><RarityIcon rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} size={10} /></span>
      </span>
    )
  }
  return <RewardThumb r={r} size={40} />
}

const taskIcon = (t: EventTask) => /game/i.test(t.type) ? Gamepad2 : /rlt|exchange|spend/i.test(t.type) ? ShoppingCart : /lootbox|case/i.test(t.type) ? Package : Gift

/** one reward on the board, like RollerCoin's tile */
function Tile({ t }: { t: BoardTile }) {
  const coin = t.type === 'money' ? REWARD_ICONS[(t.label.split(' ').pop() ?? '').toLowerCase()] : undefined
  const src = (t.image ? rcImg(t.image) : null) ?? coin
  return (
    <div className={`flex flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1.5 text-center min-h-[96px] ${t.cells === 2
      // the big (gold) rewards: a bright gold frame with a glow, so they stand out on any board picture
      ? 'col-span-2 border-2 border-yellow-300 bg-gradient-to-b from-amber-500/35 via-[#2a2410]/85 to-[#1b2a3d]/85 shadow-[0_0_14px_rgba(250,204,21,0.55),inset_0_0_12px_rgba(250,204,21,0.25)]'
      : 'border border-cyan-200/70 bg-[#1b2a3d]/80'}`}>
      {src
        ? (
          <span className="relative inline-block">
            <img src={src} alt="" loading="lazy" className={`${t.miner ? 'h-14' : 'h-10'} max-w-full object-contain`} style={{ imageRendering: t.miner ? 'pixelated' : undefined }}
              onError={e => { e.currentTarget.style.display = 'none' }} />
            {/* the rarity on the miner's top-left corner */}
            {t.miner && <span className="absolute -left-1 top-0"><RarityIcon rarity={RARITY_BY_LEVEL[t.miner.level] ?? 'common'} size={10} /></span>}
          </span>
        )
        : <Gift className="h-8 w-8 text-amber-300" />}
      <p className="text-[11px] font-semibold text-white leading-tight">{t.label}</p>
      {t.miner && (
        <p className="text-[10px] text-slate-200 leading-tight tabular-nums">
          {formatHashrate(t.miner.power)} | <span className="text-cyan-300">{t.miner.bonus.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</span>
        </p>
      )}
    </div>
  )
}

/** the board added up: miners' total power and bonus, coins per currency, items per name; then each reward */
function BoardTotals({ board }: { board: BoardTile[] }) {
  const miners = board.filter(t => t.miner).sort((a, b) => b.miner!.power - a.miner!.power)   // strongest first
  const power = miners.reduce((a, t) => a + t.miner!.power, 0)
  const bonus = miners.reduce((a, t) => a + t.miner!.bonus, 0)
  const coins = new Map<string, { amount: number; icon?: string }>()
  const items = new Map<string, { count: number; image: string | null }>()
  for (const t of board) {
    if (t.miner) continue
    if (t.type === 'money') {
      const m = t.label.match(/^([\d.,]+)\s*(\w+)/)
      if (!m) continue
      const cur = m[2].toUpperCase(), c = coins.get(cur) ?? { amount: 0, icon: REWARD_ICONS[cur.toLowerCase()] }
      c.amount += Number(m[1].replace(/,/g, '')); coins.set(cur, c)
    } else {
      const m = t.label.match(/^(.*?)\s*x([\d,]+)$/i)
      const name = (m ? m[1] : t.label).trim(), n = m ? Number(m[2].replace(/,/g, '')) : 1
      const it = items.get(name) ?? { count: 0, image: t.image }
      it.count += n; items.set(name, it)
    }
  }
  const pct = (x: number) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
  // miners by name (first seen = strongest, since they're sorted)
  const kinds = [...miners.reduce((m, t) => m.set(t.label, [...(m.get(t.label) ?? []), t]), new Map<string, BoardTile[]>())]
  return (
    <div className="space-y-3 text-sm">
      {/* all the totals in one row */}
      <div className="flex flex-wrap gap-1.5">
        {miners.length > 0 && (
          // the same as the level totals: "12 miners · 13.390 Eh/s | 121.5%"
          <div className="flex flex-1 min-w-fit items-center justify-center rounded-lg bg-black/30 px-3 py-2">
            <p className="whitespace-nowrap text-sm tabular-nums">
              <b className="text-white">{miners.length}</b> <span className="text-slate-300">miner{miners.length === 1 ? '' : 's'} ·</span>{' '}
              <b className="text-white">{formatHashrate(power)}</b> <span className="text-slate-300">|</span> <b className="text-cyan-300">{pct(bonus)}</b>
            </p>
          </div>
        )}
        {[...coins].map(([cur, c]) => <Total key={cur} value={c.amount.toLocaleString()} label={cur} icon={c.icon} />)}
        {[...items].map(([name, it]) => <Total key={name} value={`×${it.count.toLocaleString()}`} label={it.count > 1 && !/s$/i.test(name) ? `${name}s` : name} icon={it.image ?? undefined} />)}
      </div>
      {miners.length > 0 && (
        // one column per miner, its rarities from strongest to weakest
        <div className="grid items-start gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(kinds.length, 3)}, minmax(0, 1fr))` }}>
          {kinds.map(([name, list]) => (
            <ul key={name} className="divide-y divide-white/10 rounded-lg bg-black/30">
              {list.map(t => (
                <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                  {/* the rarity sits on the miner's own top-left corner */}
                  <span className="relative inline-block shrink-0">
                    {t.image && <img src={rcImg(t.image)} alt="" loading="lazy" className="h-14 max-w-[120px] object-contain" style={{ imageRendering: 'pixelated' }} />}
                    <span className="absolute -left-1 -top-1"><RarityIcon rarity={RARITY_BY_LEVEL[t.miner!.level] ?? 'common'} size={11} /></span>
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className={`block text-sm font-semibold truncate ${t.cells === 2 ? 'text-yellow-200' : 'text-white'}`}>{t.label}</span>
                    <span className="block text-xs font-semibold tabular-nums text-slate-200 whitespace-nowrap">
                      {formatHashrate(t.miner!.power)} | <span className="text-cyan-300">{pct(t.miner!.bonus)}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
    </div>
  )
}

function Total({ before, label, value, icon, cls = 'text-white' }: { before?: string; label: string; value: string; icon?: string; cls?: string }) {
  return (
    // one line: "600 RST", "×5 Repair Kits", "72.522 Eh/s power"
    <div className="flex flex-1 min-w-fit items-center justify-center gap-2 rounded-lg bg-black/30 px-3 py-2">
      {icon && <img src={icon} alt="" className="h-9 w-9 object-contain shrink-0" loading="lazy" />}
      <p className="whitespace-nowrap text-sm">
        {before && <span className="text-slate-300">{before} </span>}<span className={`font-bold tabular-nums ${cls}`}>{value}</span> <span className="text-slate-300">{label}</span>
      </p>
    </div>
  )
}

export default function PuzzleDetail({ event, now }: DetailProps) {
  const data = (event.data as (ProgressionData & { rewardIcon?: string | null; boardImage?: string | null }) | null) ?? null
  const levels = data?.levels ?? []
  // games, loot boxes, exchanges; each from the smallest to the biggest
  const tasks = [...(data?.tasks ?? [])].sort((a, b) => taskGroup(a) - taskGroup(b) || (a.count ?? taskNum(a)) - (b.count ?? taskNum(b)))
  const board = data?.board ?? []
  const [flipped, setFlipped] = useState(false)
  const pic = (v: unknown) => (typeof v === 'string' && /^https:\/\//.test(v) ? rcImg(v) : null)
  const icon = pic(data?.rewardIcon)
  const boardImage = pic(data?.boardImage)
  const IconImg = ({ cls }: { cls: string }) => icon ? <img src={icon} alt="" className={`${cls} object-contain`} /> : <PuzzleIcon className={`${cls} text-slate-300`} />

  if (!data || (!levels.length && !tasks.length && !board.length)) {
    return <p className="text-sm text-slate-400">The levels and tasks for this puzzle event aren't added yet.</p>
  }

  return (
    <div className="space-y-4">
      {event.end && !(typeof (data as any)?.banner === 'string' && /^https:\/\//.test((data as any).banner)) && (
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-2 rounded-lg bg-tint-2a2140 border border-slate-700 px-3 py-1 text-xs font-bold text-white">
            ENDS <Clock className="h-3.5 w-3.5 text-slate-300" /> <span className="tabular-nums">{countdown(new Date(event.end).getTime() - now)}</span>
          </span>
        </div>
      )}

      {/* level track: across the whole box; each level's XP, its reward and what it is */}
      {levels.length > 0 && (
        <div className="rounded-xl border border-slate-700 bg-tint-1d1730 px-3 pt-3 pb-3">
          <div className="relative grid gap-2" style={{ gridTemplateColumns: `36px repeat(${levels.length}, minmax(0, 1fr))` }}>
            {/* the line from the start icon to the last reward (which sits at the right end), through the boxes */}
            <div className="absolute left-4 right-4 top-[58px] h-1.5 rounded-full bg-slate-600/70" />
            <div className="relative flex flex-col items-center pt-[46px]"><IconImg cls="h-7 w-7" /></div>
            {levels.map(l => {
              const r = l.rewards[0]
              return (
                // each level sits at the end of its stretch of the line, so the last reward ends the track
                <div key={l.level} className="relative flex justify-end min-w-0">
                  <div className="flex flex-col items-center gap-1 w-full max-w-[120px] min-w-0 text-center">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-300 tabular-nums h-5" title={`Level ${l.level}: ${l.xp} XP`}>
                      <IconImg cls="h-4 w-4" />{l.xp}
                    </span>
                    <span title={`Level ${l.level}`} className="grid place-items-center h-[68px] w-full max-w-[120px] rounded-lg border border-slate-600 bg-tint-2b2541">
                      {r ? <LevelReward r={r} /> : null}
                    </span>
                    {r && (
                      <span className="text-[11px] leading-tight text-slate-200 line-clamp-2">
                        {r.miner ? r.miner.name : r.label}
                        {r.miner && <span className="block text-[10px] text-slate-400 tabular-nums">{formatHashrate(r.miner.power)} | <span className="text-cyan-300">{r.miner.bonus.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</span></span>}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {tasks.length > 0 && (
          <div className="rounded-xl border border-slate-700 bg-tint-1d1730 p-4">
            <h4 className="font-display font-bold text-white text-lg mb-3 pb-3 border-b border-slate-700">Tasks</h4>
            <ul className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
              {tasks.map(t => {
                const Icon = taskIcon(t)
                return (
                  <li key={t.id} className="flex items-center gap-2 rounded-lg border border-slate-700 bg-tint-2a2140 px-3 py-2.5 text-sm font-semibold text-white">
                    <Icon className="h-4 w-4 text-slate-200 shrink-0" />{t.title}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {board.length > 0 && (
          // flips over (the button at the top right) to the board's totals, then back
          <div className="relative [perspective:1600px]">
            <button type="button" onClick={() => setFlipped(f => !f)} title={flipped ? 'Show the board' : 'Show the totals'} aria-pressed={flipped}
              className="absolute -top-2 -right-2 z-20 grid h-8 w-8 place-items-center rounded-full border border-yellow-300/70 bg-tint-1d1730 text-yellow-200 shadow-lg hover:bg-tint-2a2140">
              <Repeat2 className="h-4 w-4" />
            </button>
            <div className={`relative transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : ''}`}>
              <div className="relative overflow-hidden rounded-xl border border-slate-700 bg-tint-1d1730 p-2 [backface-visibility:hidden]">
                {boardImage && <img src={boardImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-90" onError={e => { e.currentTarget.style.display = 'none' }} />}
                <div className="relative grid grid-cols-3 gap-1">
                  {board.map(t => <Tile key={t.id} t={t} />)}
                </div>
              </div>
              <div className="absolute inset-0 overflow-hidden rounded-xl border border-yellow-300/40 bg-tint-1d1730 [backface-visibility:hidden] [transform:rotateY(180deg)]">
                {boardImage && <img src={boardImage} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
                <div className="relative h-full overflow-y-auto p-3">
                  <h4 className="font-display font-bold text-white mb-2">Total rewards on the board</h4>
                  <BoardTotals board={board} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* everything the event gives: the levels' rewards, and everything on the board */}
      {(levels.length > 0 || board.length > 0) && (
        <TotalsCard sections={[
          ...(levels.length ? [{ title: 'Level rewards', chips: levelTotals(levels.flatMap(l => l.rewards)) }] : []),
          ...(board.length ? [{ title: 'Board', chips: boardTotals(board) }] : []),
        ]} />
      )}
    </div>
  )
}
