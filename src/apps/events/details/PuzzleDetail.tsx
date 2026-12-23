import { useState } from 'react'
import { useElementWidth } from '../../../hooks/useElementWidth'
import { Gamepad2, ShoppingCart, Package, Clock, Puzzle as PuzzleIcon, Gift, Repeat2 } from 'lucide-react'
import { RC, formatHashrate } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { RarityIcon, RarityCorner } from '../../../components/RarityIcon'
import type { ProgressionData, EventReward, EventTask, BoardTile } from '../../../lib/rcEvents'
import type { DetailProps } from '../eventTypes'
import { RewardsBreakdown } from './RewardTotals'
import { toTiles } from './ProgressionDetail'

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
        <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />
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
            {t.miner && <RarityCorner rarity={RARITY_BY_LEVEL[t.miner.level] ?? 'common'} />}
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


export default function PuzzleDetail({ event, now }: DetailProps) {
  const data = (event.data as (ProgressionData & { rewardIcon?: string | null; boardImage?: string | null }) | null) ?? null
  const levels = data?.levels ?? []
  // games, loot boxes, exchanges; each from the smallest to the biggest
  const tasks = [...(data?.tasks ?? [])].sort((a, b) => taskGroup(a) - taskGroup(b) || (a.count ?? taskNum(a)) - (b.count ?? taskNum(b)))
  const board = data?.board ?? []
  const [flipped, setFlipped] = useState(false)
  // tasks and board side by side only when the window has room for both (by its width, not the screen's)
  const [rootRef, rootW] = useElementWidth<HTMLDivElement>()
  const sideBySide = rootW >= 760
  const [totalsOf, setTotalsOf] = useState<'board' | 'levels' | 'all'>('board')   // the back of the board: whose totals
  const pic = (v: unknown) => (typeof v === 'string' && /^https:\/\//.test(v) ? rcImg(v) : null)
  const icon = pic(data?.rewardIcon)
  const boardImage = pic(data?.boardImage)
  const IconImg = ({ cls }: { cls: string }) => icon ? <img src={icon} alt="" className={`${cls} object-contain`} /> : <PuzzleIcon className={`${cls} text-slate-300`} />

  if (!data || (!levels.length && !tasks.length && !board.length)) {
    return <p className="text-sm text-slate-400">The levels and tasks for this puzzle event aren't added yet.</p>
  }

  return (
    <div ref={rootRef} className="space-y-4">
      {event.end && !(typeof (data as any)?.banner === 'string' && /^https:\/\//.test((data as any).banner)) && (
        <div className="flex justify-center">
          <span className="inline-flex items-center gap-2 rounded-lg bg-tint-2a2140 border border-slate-700 px-3 py-1 text-xs font-bold text-white">
            ENDS <Clock className="h-3.5 w-3.5 text-slate-300" /> <span className="tabular-nums">{countdown(new Date(event.end).getTime() - now)}</span>
          </span>
        </div>
      )}

      {/* level track: across the whole box; each level's XP, its reward and what it is */}
      {levels.length > 0 && (
        // a small window scrolls the track sideways instead of squeezing the rewards together
        <div className="thin-scroll overflow-x-auto rounded-xl border border-slate-700 bg-tint-1d1730 px-3 pt-3 pb-3">
          <div className="relative grid gap-2" style={{ gridTemplateColumns: `36px repeat(${levels.length}, minmax(0, 1fr))`, minWidth: 36 + levels.length * 78 }}>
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
                      <span className="block max-w-full text-[11px] leading-tight text-slate-200">
                        <span className="line-clamp-2">{r.miner ? r.miner.name : r.label}</span>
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

      <div className={`grid gap-4 ${sideBySide ? 'grid-cols-2' : 'grid-cols-1'}`}>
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
            <button type="button" onClick={() => setFlipped(f => !f)} title={flipped ? 'Show the board' : 'Show the total rewards'} aria-pressed={flipped}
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
                  {/* title on the left; on the right, what to add up: the board, the levels, or both (Total) */}
                  <div className="mb-3 flex flex-wrap items-center gap-2 pr-5">
                    <h4 className="font-display font-bold text-white">Rewards</h4>
                    {levels.length > 0 && (
                      <div role="radiogroup" aria-label="Rewards of" className="ml-auto inline-flex shrink-0 overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
                        {([['board', 'Board'], ['levels', 'Levels'], ['all', 'Total']] as const).map(([id, label]) => (
                          <button key={id} type="button" role="radio" aria-checked={totalsOf === id} onClick={() => setTotalsOf(id)}
                            className={`whitespace-nowrap px-2.5 py-1.5 transition ${totalsOf === id ? 'bg-purple-500 text-white' : 'text-slate-400 hover:text-white'}`}>{label}</button>
                        ))}
                      </div>
                    )}
                  </div>
                  <RewardsBreakdown tiles={totalsOf === 'board' || !levels.length ? board
                    : totalsOf === 'levels' ? toTiles(levels.flatMap(l => l.rewards))
                    : [...board, ...toTiles(levels.flatMap(l => l.rewards)).map(t => ({ ...t, id: `lvl-${t.id}` }))]} />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

    </div>
  )
}
