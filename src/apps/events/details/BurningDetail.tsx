import { Clock, Flame, Gauge, Gift, Timer, Trophy } from 'lucide-react'
import { RC, formatHashrate } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { RarityCorner } from '../../../components/RarityIcon'
import type { EventReward } from '../../../lib/rcEvents'
import type { BurningData } from '../../../lib/rcBurning'
import type { DetailProps } from '../eventTypes'
import BurnEstimator from './BurnEstimator'

const duration = (ms: number) => ms >= 3600000 ? `${ms / 3600000}h` : ms >= 60000 ? `${Math.round(ms / 60000)}m` : `${Math.round(ms / 1000)}s`
/** RLT comes in millionths (1,000,000 = 1 RLT); other currencies as they are */
const speedupText = (sp: { amount: number; currency: string }) => {
  const amount = /^rlt$/i.test(sp.currency) ? sp.amount / 1e6 : sp.amount
  return `${amount.toLocaleString(undefined, { maximumFractionDigits: 6 })} ${sp.currency}`
}
const titleCase = (value: string) => value.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']
const pct = (x: number) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`

/** a level's reward picture, the miner's rarity on its corner */
function LevelReward({ r }: { r: EventReward }) {
  const file = r.miner ? r.miner.filename || r.itemId : null
  if (!file) return <Gift className="h-6 w-6 text-orange-300" />
  return (
    <span className="relative inline-block">
      <img src={RC.minerImage(file)} alt="" loading="lazy" className="h-10 max-w-[72px] object-contain" style={{ imageRendering: 'pixelated' }} />
      {r.miner && <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />}
    </span>
  )
}
/** 15,000 → 15K, 2,170,000 → 2.17M (twelve levels share one row) */
const short = (x: number) => x.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })

export default function BurningDetail({ event }: DetailProps) {
  const data = event.data as BurningData | null
  if (!data) return <p className="text-sm text-slate-400">The Burning event details aren't added yet.</p>
  const levels = data.progress?.levels ?? []
  // the event's own points icon (its reward coin), else a flame
  const icon = (data as BurningData & { rewardIcon?: string | null }).rewardIcon ?? data.files?.rewardIcon ?? null
  const PointsIcon = ({ cls }: { cls: string }) => icon ? <img src={rcImg(icon)} alt="" className={`${cls} object-contain`} /> : <Flame className={`${cls} text-orange-300`} />

  return (
    <div className="space-y-4">



      {/* the progress levels, as a track like the Puzzle event's: points to reach each level, its reward under it */}
      {levels.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-700 bg-tint-1d1730 p-3">
          {/* every level keeps room for its reward picture (like the Puzzle track); a small window scrolls sideways */}
          <div className="relative grid gap-2" style={{ gridTemplateColumns: `36px repeat(${levels.length}, minmax(0, 1fr))`, minWidth: 36 + levels.length * 86 }}>
            {/* the line from the start icon to the last reward, through the boxes */}
            <div className="absolute left-4 right-4 top-[58px] h-1.5 rounded-full bg-slate-600/70" />
            <div className="relative flex flex-col items-center pt-[46px]"><PointsIcon cls="h-7 w-7" /></div>
            {levels.map(l => {
              const r = l.rewards[0]
              return (
                <div key={l.level} className="relative flex min-w-0 justify-end">
                  <div className="flex w-full min-w-0 max-w-[120px] flex-col items-center gap-1 text-center">
                    <span className="inline-flex h-5 items-center gap-1 text-xs tabular-nums text-slate-300" title={`Level ${l.level}: ${l.xp.toLocaleString()} points`}>
                      <PointsIcon cls="h-4 w-4" />{short(l.xp)}
                    </span>
                    <span title={`Level ${l.level}`} className="grid h-[68px] w-full max-w-[120px] place-items-center rounded-lg border border-slate-600 bg-tint-2b2541">
                      {r ? <LevelReward r={r} /> : null}
                    </span>
                    {r && (
                      <span className="block max-w-full text-[11px] leading-tight text-slate-200">
                        <span className="line-clamp-2">{r.miner ? r.miner.name : r.label}</span>
                        {r.miner && <span className="block text-[10px] tabular-nums text-slate-400">{formatHashrate(r.miner.power)} | <span className="text-cyan-300">{pct(r.miner.bonus)}</span></span>}
                      </span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      <BurnEstimator start={data.start} end={data.end} slots={data.slots} burnMs={data.processingTimeMs} icon={icon} />
    </div>
  )
}
