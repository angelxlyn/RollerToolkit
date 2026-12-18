import { Clock, Flame, Gauge, Gift, Timer } from 'lucide-react'
import type { BurningData } from '../../../lib/rcBurning'
import type { DetailProps } from '../eventTypes'

const duration = (ms: number) => ms >= 3600000 ? `${ms / 3600000}h` : ms >= 60000 ? `${Math.round(ms / 60000)}m` : `${Math.round(ms / 1000)}s`
const titleCase = (value: string) => value.replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

export default function BurningDetail({ event }: DetailProps) {
  const data = event.data as BurningData | null
  if (!data) return <p className="text-sm text-slate-400">The Burning event details aren't added yet.</p>

  return (
    <div className="space-y-4">
      {data.files.background && (
        <div className="overflow-hidden rounded-xl border border-orange-500/20 bg-cover bg-center min-h-36" style={{ backgroundImage: `linear-gradient(90deg, rgba(15,11,23,.92), rgba(15,11,23,.45)), url("${data.files.background}")` }}>
          <div className="p-4 max-w-xl">
            {data.description && <p className="text-sm text-slate-100" dangerouslySetInnerHTML={{ __html: data.description }} />}
          </div>
        </div>
      )}

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-700 bg-black/20 p-3"><p className="flex items-center gap-2 text-xs text-slate-400"><Timer className="h-3.5 w-3.5 text-orange-300" />Processing time</p><p className="mt-1 font-bold text-white">{data.processingTimeMs ? duration(data.processingTimeMs) : '—'}</p></div>
        <div className="rounded-xl border border-slate-700 bg-black/20 p-3"><p className="flex items-center gap-2 text-xs text-slate-400"><Gauge className="h-3.5 w-3.5 text-orange-300" />Burn slots</p><p className="mt-1 font-bold text-white">{data.slots ?? '—'}</p></div>
        <div className="rounded-xl border border-slate-700 bg-black/20 p-3"><p className="flex items-center gap-2 text-xs text-slate-400"><Gift className="h-3.5 w-3.5 text-orange-300" />Reward currency</p><p className="mt-1 font-bold text-white">{data.rewardCurrency ?? '—'}</p></div>
        <div className="rounded-xl border border-slate-700 bg-black/20 p-3"><p className="flex items-center gap-2 text-xs text-slate-400"><Clock className="h-3.5 w-3.5 text-orange-300" />Sale type</p><p className="mt-1 font-bold text-white">{data.instantSale ? 'Instant' : 'Standard'}</p></div>
      </div>

      {data.speedup && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-sm text-amber-100">
          <Flame className="h-4 w-4 text-orange-400" />Speed up: {data.speedup.amount.toLocaleString()} {data.speedup.currency} per hour
        </div>
      )}

      {data.groupLimits.length > 0 && (
        <div className="rounded-xl border border-slate-700 bg-tint-1d1730 p-4">
          <h4 className="mb-3 font-semibold text-white">Item groups</h4>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.groupLimits.map(g => (
              <div key={g.itemType} className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2 text-sm">
                <span className="text-slate-300">{titleCase(g.itemType)}</span>
                <span className="font-bold text-white tabular-nums">{g.pointsLimitCount ? g.pointsLimitCount.toLocaleString() : 'Unlimited'}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
