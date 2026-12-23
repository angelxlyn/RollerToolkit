import { Clock, Trophy, Gift, ExternalLink } from 'lucide-react'
import racePoints from '../../../assets/icons/race_points.png'
import { formatHashrate } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { RarityIcon, RarityCorner } from '../../../components/RarityIcon'
import { raceTaskTitle, raceTaskPoints, type RaceEvent, type RacePlace, type RaceReward, type RaceTask } from '../../../lib/rcRace'
import type { DetailProps } from '../eventTypes'
import { useElementWidth } from '../../../hooks/useElementWidth'

/**
 * Race tournament: the qualification goal (points needed, and until when) and the rewards for
 * each finishing place. Everything comes from the admin's paste (tournament + all-rewards).
 */

const REWARD_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']

function left(ms: number) {
  if (ms <= 0) return 'closed'
  const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d ? `${d}d ${h}h ${m % 60}m` : h ? `${h}h ${m % 60}m` : `${m}m ${Math.floor(ms / 1000) % 60}s`
}
const dateText = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`
const PLACE_TINT: Record<number, string> = { 1: 'from-yellow-300 to-amber-500 text-amber-950', 2: 'from-slate-200 to-slate-400 text-slate-900', 3: 'from-orange-300 to-amber-700 text-amber-950' }

function RewardTile({ r, compact }: { r: RaceReward; compact?: boolean }) {
  const coin = r.type === 'money' ? REWARD_ICONS[(r.label.split(' ').pop() ?? '').toLowerCase()] : undefined
  const src = (r.image ? rcImg(r.image) : null) ?? coin
  return (
    <div className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md border border-slate-600 bg-tint-2a2140 text-center h-full ${compact ? 'min-h-[76px] px-1 py-1' : 'min-h-[84px] px-2 py-1.5'}`}>
      {src ? (
        <span className="relative inline-block">
          <img src={src} alt="" loading="lazy" className={`${r.miner ? (compact ? 'h-8' : 'h-10') : (compact ? 'h-7' : 'h-8')} max-w-full object-contain`} style={{ imageRendering: r.miner ? 'pixelated' : undefined }}
            onError={e => { e.currentTarget.style.display = 'none' }} />
          {r.miner && <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />}
        </span>
      ) : <Gift className="h-7 w-7 text-amber-300" />}
      {/* narrow: a long name is cut to two lines (whole words, full name on hover); the bonus goes under the power */}
      <p title={r.label} className={`max-w-full font-semibold text-white leading-tight ${compact ? 'line-clamp-2 text-[10px]' : 'text-[11px]'}`}>{r.label}</p>
      {r.miner && (compact ? (
        <p className="text-[9.5px] leading-tight tabular-nums text-slate-300">
          <span className="whitespace-nowrap">{formatHashrate(r.miner.power)}</span><br />
          <span className="text-cyan-300">{r.miner.bonus.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</span>
        </p>
      ) : (
        <p className="text-[10px] text-slate-300 leading-tight tabular-nums">
          {formatHashrate(r.miner.power)} | <span className="text-cyan-300">{r.miner.bonus.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</span>
        </p>
      ))}
    </div>
  )
}

const Points = ({ n, size = 'h-4 w-4' }: { n: number; size?: string }) => (
  <span className="inline-flex items-center gap-1 font-bold text-white tabular-nums">
    <img src={racePoints} alt="" className={`${size} object-contain`} />{n.toLocaleString()}
  </span>
)

function TaskList({ tasks }: { tasks: RaceTask[] }) {
  return (
    <ul className="space-y-1">
      {tasks.map(t => (
        <li key={t.id} className="flex items-center justify-center gap-2 text-sm">
          <Points n={raceTaskPoints(t.title, t.points)} />
          <span className="text-purple-300">{raceTaskTitle(t.title, null)}</span>
          {t.link && <a href={t.link} target="_blank" rel="noreferrer" title="Open on RollerCoin" className="text-slate-500 hover:text-sky-300"><ExternalLink className="h-3.5 w-3.5" /></a>}
        </li>
      ))}
    </ul>
  )
}

export default function RaceDetail({ event, now }: DetailProps) {
  // narrow windows keep the same rows, just tighter: a smaller place badge, less padding, smaller text
  const [root, rootW] = useElementWidth<HTMLDivElement>()
  const compact = rootW > 0 && rootW < 480
  const ev = (event.data as RaceEvent | null) ?? null
  const need = ev?.requiredPoints ?? null
  const until = ev?.qualifyUntil ? new Date(ev.qualifyUntil).getTime() : null
  const open = until !== null && until > now
  const places = ev?.rewards ?? []
  // the race's tasks give the same points for qualifying and during the race: show them once
  const tasks = ev?.qualificationTasks?.length ? ev.qualificationTasks : ev?.tournamentTasks ?? []

  if (!ev || (need === null && !places.length && !tasks.length)) {
    return <p className="text-sm text-slate-400">The details for this race aren't added yet.</p>
  }

  const raceName = /race\s*$/i.test(event.name) ? event.name : `${event.name} Race`
  // one column per kind of reward (miners, then RST/coins, then parts and the rest), so each kind lines up
  // down the list even when a place has fewer rewards; a place with two of one kind falls back to filling in order
  const kindOf = (r: RaceReward) => (r.miner ? 0 : r.type === 'money' ? 1 : 2)
  const kinds = [0, 1, 2].filter(k => places.some(p => p.rewards.some(r => kindOf(r) === k)))
  const fitsKinds = places.every(p => new Set(p.rewards.map(kindOf)).size === p.rewards.length)
  const cols = fitsKinds ? Math.max(1, kinds.length) : Math.max(1, ...places.map(p => p.rewards.length))
  const rowOf = (p: RacePlace): (RaceReward | undefined)[] =>
    fitsKinds ? kinds.map(k => p.rewards.find(r => kindOf(r) === k)) : Array.from({ length: cols }, (_, i) => p.rewards[i])

  return (
    <div ref={root} className="mx-auto w-full max-w-2xl space-y-4">
      {need !== null && (
        <div className="rounded-xl border border-slate-700 bg-tint-2a2442 px-5 py-4 space-y-3">
          <div className="text-center space-y-1">
            <h4 className="flex flex-wrap items-center justify-center gap-x-1.5 text-lg font-bold text-white">
              <span>Get</span><Points n={need} size="h-6 w-6" /><span>to join {raceName}</span>
            </h4>
            {until !== null && (
              <p className={`flex flex-wrap items-center justify-center gap-x-1 text-center text-xs ${open ? 'text-sky-200' : 'text-slate-500'}`}>
                {/* the countdown and the date each stay on one line: on a narrow box the date moves under it whole */}
                <span className="inline-flex items-center gap-1 whitespace-nowrap"><Clock className="h-3.5 w-3.5" />{open ? `Qualification closes in ${left(until - now)}` : 'Qualification closed'}</span>
                <span className="whitespace-nowrap">{open ? `· ${dateText(ev.qualifyUntil!)}` : dateText(ev.qualifyUntil!)}</span>
              </p>
            )}
          </div>
          {tasks.length > 0 && <TaskList tasks={tasks} />}
        </div>
      )}

      {places.length > 0 && (
        <div className={`rounded-xl border border-slate-800 bg-tint-1d1730 ${compact ? 'p-2' : 'p-4'}`}>
          <h4 className="flex items-center gap-2 font-semibold text-white mb-3"><Trophy className="h-4 w-4 text-amber-300" />Rewards</h4>
          <div className={`grid items-stretch ${compact ? 'gap-1' : 'gap-1.5'}`} style={{ gridTemplateColumns: `${compact ? '2.25rem' : '3rem'} repeat(${cols}, minmax(0, 1fr))` }}>
            {places.map(p => [
              <span key={`p${p.place}`} className={`self-center grid place-items-center rounded-lg font-bold ${compact ? 'h-7 w-9 text-[11px]' : 'h-9 w-12 text-sm'} ${PLACE_TINT[p.place] ? `bg-gradient-to-br ${PLACE_TINT[p.place]}` : 'bg-slate-700 text-white'}`}>
                {ordinal(p.place)}
              </span>,
              ...rowOf(p).map((r, i) => r ? <RewardTile key={`${p.place}-${i}`} r={r} compact={compact} /> : <span key={`${p.place}-${i}`} />),
            ])}
          </div>
        </div>
      )}
    </div>
  )
}
