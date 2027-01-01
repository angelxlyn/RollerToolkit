import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Ticket, Clock, Gift, Package, RotateCcw } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { LOCAL_ADMIN, localRows } from '../../lib/localAdmin'
import { serverNow } from '../../lib/serverTime'
import { formatHashrate, RC } from '../../lib/utils'
import { rcImg, rcImgOpt } from '../../lib/rcImage'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../../constants'
import { RarityIcon, RarityCorner } from '../../components/RarityIcon'
import { levelTotals } from '../events/details/RewardTotals'
import { tidyRewardLabels, type EventReward } from '../../lib/rcEvents'
import {
  groupSeasonRewardsByLevel,
  fixOldSeason,
  type SeasonPassData,
  type SeasonReward,
} from '../../lib/rcSeasonPass'
import { APP_ICON_URL } from '../../desktop/assets'
import { SellIcon, useSellable } from '../../components/SellIcon'
import { useOptionalWindowManager } from '../../desktop/windowStore'
import { sendToApp } from '../../lib/appTarget'
import { loadHamsterDb } from '../../lib/hamsterStore'
import type { Hamster } from '../../lib/rcHamsters'

/** the banner opens the Season Pass page on RollerCoin */
const SEASON_PASS_URL = 'https://rollercoin.com/game/season/season-pass'


interface SavedSeasonRow {
  id: string
  type: string
  name: string
  start_date: string | null
  end_date: string | null
  data?: SeasonPassData          // loaded only for the season shown (each is ~35 KB of rewards)
  updated_at: string
}

/** `daily`: the streak day the player picked, and the day (UTC day number) they picked it, when it differs from the
 *  automatic one (e.g. they missed a login); `dailyDay` is the old manual pick, no longer used */
type Plan = { dailyDay?: string; daily?: { day: number; at: number } }
const LS_PLAN = 'rollertoolkit_season_pass_plan'
const EMPTY_PLAN: Plan = {}
const DAILY_BONUS_XP = [8, 12, 16, 20, 24, 28, 32]
const DAY_MS = 86_400_000
/** the UTC day a moment falls on (RollerCoin's daily reset is at 00:00 UTC) */
const utcDay = (ms: number) => Math.floor(ms / DAY_MS)

const REWARD_ICONS = Object.fromEntries(
  Object.entries(import.meta.glob('../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
    .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]),
)
const COIN_ICONS = Object.fromEntries(
  Object.entries(import.meta.glob('../../assets/coins/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
    .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]),
)
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']

const readJson = <T,>(k: string, fallback: T): T => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback } catch { return fallback }
}
const writeJson = (k: string, v: unknown) => {
  try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ }
}
const fmt = (x: number) => (Number.isInteger(x) ? x : Math.round(x * 100) / 100).toLocaleString()
const num = (s: string) => { const x = Number(String(s).replace(/,/g, '')); return Number.isFinite(x) && x > 0 ? x : 0 }

const dateText = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

function countdown(ms: number) {
  if (ms <= 0) return '0s'
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60
  if (d) return `${d}d ${h}h ${m}m ${sec}s`
  if (h) return `${h}h ${m}m ${sec}s`
  return `${m}m ${sec}s`
}

function imageOf(r: SeasonReward): string | null {
  if (r.image) return rcImg(r.image)
  if (r.miner) return r.miner.filename || r.itemId ? RC.minerImage(r.miner.filename || r.itemId!) : null
  if (r.rack && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/racks/${r.itemId}.png`)
  if (r.type === 'mutation_component' && r.itemId) return RC.partImage(r.itemId)
  if (r.type === 'utility_item' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/utility_items/${r.itemId}.gif`)
  if (r.type === 'battery' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/batteries/${r.itemId}.png`)
  if (r.type === 'hat' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/hats/${r.itemId}.png`)
  if (r.type === 'appearance' && r.itemId) return rcImg(`https://static.rollercoin.com/static/img/market/appearances/v2/${r.itemId}.png`)
  if (r.type === 'money') { const c = (r.label.split(' ').pop() ?? '').toLowerCase(); return REWARD_ICONS[c] ?? COIN_ICONS[c] ?? null }
  if (r.type === 'season_pass_xp' || r.type === 'season_xp') return REWARD_ICONS.season_xp ?? null
  if (r.type === 'battery') return REWARD_ICONS.battery ?? null
  if (r.type === 'power') return REWARD_ICONS.power ?? null
  return null
}

function labelOf(r: SeasonReward): string {
  const part = r.type === 'mutation_component' && r.itemId ? PART_IDS[r.itemId] : null
  if (part) return `${r.amount.toLocaleString()} ${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}`
  if (r.type === 'power') return 'Bonus power'
  return r.label
}

function subOf(r: SeasonReward): string | null {
  if (r.miner) return `${formatHashrate(r.miner.power)} | ${fmt(r.miner.bonus)}%`
  if (r.rack) {
    const bits = [r.rack.cells ? `${r.rack.cells} cells` : '', r.rack.bonus ? `+${fmt(r.rack.bonus)}%` : ''].filter(Boolean)
    return bits.length ? bits.join(' · ') : null
  }
  if (r.type === 'power') {
    const days = r.label.match(/for ([\d.]+) days?/)?.[1]
    return `${formatHashrate(r.amount)}${days ? ` · ${days} day${days === '1' ? '' : 's'}` : ''}`
  }
  return null
}

function PetStats({ pet }: { pet: NonNullable<SeasonReward['pet']> }) {
  const stats = [
    ['health', 'Health', pet.health],
    ['strength', 'Strength', pet.strength],
    ['luck', 'Luck', pet.luck],
  ] as const

  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs font-bold tabular-nums text-amber-300">
      {stats.filter(([, , value]) => value != null).map(([key, label, value]) => (
        <span key={key} className="inline-flex items-center gap-1">
          <img
            src={rcImg(`https://rollercoin.com/static/img/expeditions/${key}.png?v=1.0.0`)}
            alt={label}
            title={label}
            width={14}
            height={14}
            loading="lazy"
            decoding="async"
            className="object-contain"
            style={{ imageRendering: 'pixelated' }}
          />
          {value}
        </span>
      ))}
    </p>
  )
}

function toEventReward(r: SeasonReward): EventReward {
  return {
    type: r.type,
    label: labelOf(r),
    amount: r.amount,
    itemId: r.itemId,
    image: imageOf(r),
    miner: r.miner,
    rack: r.rack ? { name: r.rack.name, cells: r.rack.cells } : undefined,
    box: r.box,
  }
}

/**
 * Reward names that open their page: a miner opens Miner Collection on it, a hamster its page in Expedition (a window
 * beside this one on desktop, the app on phones). Only miners and hamsters already in the database link, so a new
 * season's ones stay plain until they're added in admin.
 */
type RewardLinks = { miner: (name: string) => (() => void) | null; hamster: (r: SeasonReward) => (() => void) | null }
const LinkCtx = createContext<RewardLinks>({ miner: () => null, hamster: () => null })

function useRewardLinks(rewards: SeasonReward[] | undefined): RewardLinks {
  const wm = useOptionalWindowManager()
  const minerKey = [...new Set((rewards ?? []).flatMap(r => (r.miner ? [r.miner.name] : [])))].sort().join('\u0000')
  const hasPets = (rewards ?? []).some(r => r.pet)
  const [miners, setMiners] = useState<Set<string>>(new Set())
  const [hamsters, setHamsters] = useState<Record<string, Hamster>>({})
  useEffect(() => {
    const list = minerKey ? minerKey.split('\u0000') : []
    if (!list.length) return
    let alive = true
    if (LOCAL_ADMIN) {
      setMiners(new Set(localRows<{ name: string; deleted_at?: string | null }>('miners').filter(m => !m.deleted_at && list.includes(m.name)).map(m => m.name)))
      return
    }
    supabase.from('miners').select('name').in('name', list).is('deleted_at', null)
      .then(({ data }) => { if (alive && data) setMiners(new Set((data as { name: string }[]).map(m => m.name))) }, () => {})
    return () => { alive = false }
  }, [minerKey])
  useEffect(() => {
    if (!hasPets) return
    let alive = true
    loadHamsterDb().then(db => { if (alive) setHamsters(db.hamsters) }, () => {})
    return () => { alive = false }
  }, [hasPets])
  return useMemo(() => {
    const byName = new Map(Object.values(hamsters).map(h => [h.name.trim().toLowerCase(), h.id]))
    return {
      miner: name => (wm && miners.has(name) ? () => { sendToApp('miners', { name }); wm.open('miners') } : null),
      hamster: r => {
        const id = (r.itemId && hamsters[r.itemId] ? r.itemId : null) ?? byName.get((r.pet?.name ?? r.label).trim().toLowerCase()) ?? null
        return wm && id ? () => { sendToApp('hamsters', { id }); wm.open('hamsters') } : null
      },
    }
  }, [wm, miners, hamsters])
}

/** a reward's card: the whole card is a button that opens its page when it has one, a plain box otherwise */
function LinkCard({ open, what, className = '', title, children }: { open: (() => void) | null; what: string; className?: string; title?: string; children: ReactNode }) {
  if (!open) return <div className={className} title={title}>{children}</div>
  return (
    <button type="button" onClick={open} title={`Open in ${what}`}
      className={`${className} cursor-pointer text-left transition hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-purple-400`}>
      {children}
    </button>
  )
}

function RewardPic({ r }: { r: SeasonReward }) {
  const src = imageOf(r)
  const pixel = !!(r.miner || r.rack)
  return (
    <span className="relative flex h-12 w-14 shrink-0 items-center justify-center">
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" className="max-h-12 max-w-14 object-contain" style={{ imageRendering: pixel ? 'pixelated' : undefined }}
          onError={e => { e.currentTarget.style.display = 'none' }} />
      ) : r.box ? <Package className="h-6 w-6 text-amber-300" /> : <Gift className="h-6 w-6 text-amber-300" />}
      {r.miner && <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />}
    </span>
  )
}

function RewardCell({ rewards }: { rewards: SeasonReward[] }) {
  const links = useContext(LinkCtx)
  if (!rewards.length) return <span className="text-slate-600">—</span>
  return (
    <div className="flex h-full flex-wrap items-center gap-2">
      {rewards.map(r => {
        const sub = subOf(r)
        return (
          <LinkCard key={r.id} open={r.miner ? links.miner(r.miner.name) : r.pet ? links.hamster(r) : null}
            what={r.miner ? 'Miner Collection' : 'Expedition'} className="-m-1 flex min-w-[120px] flex-1 items-center gap-2 rounded-lg p-1">
            <RewardPic r={r} />
            <div className="min-w-0 leading-tight">
              <p className="text-sm font-semibold text-slate-100" title={labelOf(r)}>{labelOf(r)}</p>
              {r.pet ? <PetStats pet={r.pet} />
                : r.miner ? (
                  // like the events: the power light, the bonus in cyan
                  <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-200"><span className="whitespace-nowrap">{formatHashrate(r.miner.power)} |</span> <span className="whitespace-nowrap text-cyan-300">{fmt(r.miner.bonus)}%</span></p>
                ) : sub && <p className="mt-0.5 text-xs font-bold tabular-nums text-slate-300">{sub}</p>}
            </div>
          </LinkCard>
        )
      })}
    </div>
  )
}

/** whether an element is at least `min` px wide (follows the window's size, not the screen's) */
function useWide(min: number) {
  const [el, setEl] = useState<HTMLDivElement | null>(null)   // a callback ref: the element can appear after loading
  const [wide, setWide] = useState(false)
  useEffect(() => {
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= min))
    ro.observe(el)
    return () => ro.disconnect()
  }, [el, min])
  return [setEl, wide] as const
}

export default function SeasonPassApp() {
  const [seasons, setSeasons] = useState<SavedSeasonRow[]>([])
  const [splitRef, wide] = useWide(860)   // level rewards and totals side by side
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [now, setNow] = useState(serverNow())
  const [plans, setPlans] = useState<Record<string, Plan>>(() => readJson(LS_PLAN, {}))

  const load = async () => {
    setLoading(true)
    setError(null)
    try {
      if (LOCAL_ADMIN) {
        const rows = localRows<SavedSeasonRow>('event_data')
          .filter(r => r.type === 'season_pass')
          .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
        setSeasons(rows.map(r => ({ ...r, data: tidyRewardLabels(fixOldSeason(r.data!)) })))
      } else {
        // every season's name and dates (not their rewards: only the shown one's are loaded, below)
        const { data, error: err } = await supabase
          .from('event_data')
          .select('id, type, name, start_date, end_date, updated_at')
          .eq('type', 'season_pass')
          .order('end_date', { ascending: false, nullsFirst: true })
        if (err) throw err
        setSeasons((data as SavedSeasonRow[] | null) ?? [])
      }
    } catch (e: any) {
      setError(e.message ?? 'Could not load Season Pass')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
    const t = setInterval(() => setNow(serverNow()), 1000)
    return () => clearInterval(t)
  }, [])

  const season = useMemo(() => {
    if (!seasons.length) return null
    return seasons.find(s => s.end_date && new Date(s.end_date).getTime() > now) ?? seasons[0]
  }, [seasons, Math.floor(now / 60000)]) // eslint-disable-line react-hooks/exhaustive-deps

  // the shown season's rewards: loaded when it's first shown (also when the season changes while the page is open)
  const [loaded, setLoaded] = useState<Record<string, SeasonPassData>>({})
  const [dataError, setDataError] = useState<string | null>(null)
  useEffect(() => {
    if (!season || season.data || loaded[season.id]) return
    let alive = true
    setDataError(null)
    supabase.from('event_data').select('data').eq('id', season.id).maybeSingle()
      .then(({ data, error: err }) => {
        if (!alive) return
        if (err || !data) { setDataError(err?.message ?? 'Could not load this season'); return }
        setLoaded(m => ({ ...m, [season.id]: tidyRewardLabels(fixOldSeason((data as { data: SeasonPassData }).data)) }))
      }, () => { if (alive) setDataError('Could not load this season') })
    return () => { alive = false }
  }, [season, loaded])
  const d = season ? season.data ?? loaded[season.id] : undefined
  const groups = useMemo(() => groupSeasonRewardsByLevel(d?.rewards ?? []), [d?.rewards])
  const links = useRewardLinks(d?.rewards)

  const planKey = season?.id ?? 'default'
  const plan = { ...EMPTY_PLAN, ...(plans[planKey] ?? {}) }
  const setPlanField = <K extends keyof Plan>(k: K, v: Plan[K]) =>
    setPlans(prev => {
      const next = { ...prev, [planKey]: { ...EMPTY_PLAN, ...(prev[planKey] ?? {}), [k]: v } }
      writeJson(LS_PLAN, next)
      return next
    })

  // the daily bonus streak: today's day moves on by itself at each reset (00:00 UTC), counted from the season's start
  // (day 1 on its first day, then round the 7 days again); a day the player picks (they missed a login) is where it
  // counts on from instead, until they pick it again to go back to automatic
  const today = utcDay(now)
  const seasonStartDay = season?.start_date ? utcDay(new Date(season.start_date).getTime()) : null
  const autoDay = seasonStartDay != null && today >= seasonStartDay ? ((today - seasonStartDay) % 7) + 1 : 0
  const pickedDay = plan.daily ? ((((plan.daily.day - 1 + today - plan.daily.at) % 7) + 7) % 7) + 1 : 0
  // a pick that comes out the same as automatic counts as none (so no "back to automatic" icon)
  const dailyPick = plan.daily && pickedDay !== autoDay ? plan.daily : undefined
  const streakDay = dailyPick ? pickedDay : autoDay
  // tapping today's automatic day goes back to automatic; any other day is where it counts on from
  const pickDay = (day: number) => setPlanField('daily', day === autoDay ? undefined : { day, at: today })

  const endMs = season?.end_date ? new Date(season.end_date).getTime() : null
  const msLeft = endMs != null ? Math.max(0, endMs - now) : null

  if (loading || (season && !d && !dataError)) {
    return (
      <div className="h-full flex items-center justify-center p-8 text-sm text-slate-400">
        Loading Season Pass…
      </div>
    )
  }

  if (error || dataError) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="text-sm text-amber-300">{error ?? dataError}</p>
        <button type="button" onClick={load} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-white hover:bg-slate-700">
          Retry
        </button>
      </div>
    )
  }

  if (!season || !d) {
    const icon = APP_ICON_URL.season_pass
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-8 text-center">
        {icon && <img src={icon} alt="" className="h-20 w-20 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]" />}
        <h2 className="font-display text-2xl font-bold text-white">Season Pass</h2>
        <p className="max-w-sm text-sm text-slate-400">
          No Season Pass data has been added yet. Paste <code>event-config</code> and <code>user-rewards</code> in Admin → Season Pass.
        </p>
      </div>
    )
  }

  const active = endMs != null && endMs > now
  const banner = d.banner && /^https?:\/\//.test(d.banner) ? rcImgOpt(d.banner) : null
  // autocomplete price with RLT (set in admin): the total at level 1, then the per-level price less for each level after.
  // Extra levels can't be bought.
  const total = d.totalPrice != null && d.totalPrice > 0 ? d.totalPrice : null
  const per = d.levelPrice ?? 0
  const rltAt = (level: number, extra: boolean) => (total == null || extra ? null : Math.max(0, total - (level - 1) * per))
  const when = (
    <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-lg bg-black/60 backdrop-blur-sm border border-white/15 px-3 py-1 text-xs text-white">
      {season.start_date && season.end_date && <span className="text-slate-200">{dateText(season.start_date)} → {dateText(season.end_date)}</span>}
      {endMs != null && <span className="inline-flex items-center gap-1 font-bold"><Clock className="h-3.5 w-3.5" />{active ? countdown(msLeft!) : 'ended'}</span>}
    </span>
  )

  return (
    <LinkCtx.Provider value={links}>
    <div className="h-full overflow-y-auto p-4 space-y-4 text-slate-200">
      {/* banner with the dates and time left on top (like the events); no description */}
      {banner ? (
        <a href={SEASON_PASS_URL} target="_blank" rel="noopener noreferrer" title="Open the Season Pass on RollerCoin"
          className="relative block overflow-hidden rounded-xl border border-slate-800 transition hover:border-slate-600 hover:brightness-110">
          {/* at least 120px tall: in a narrow window the picture is cropped from its middle instead of shrinking */}
          <img src={banner} alt={season.name} className="block h-auto min-h-[120px] w-full max-h-56 object-cover object-center" />
          <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center">{when}</div>
        </a>
      ) : (
        <a href={SEASON_PASS_URL} target="_blank" rel="noopener noreferrer" title="Open the Season Pass on RollerCoin"
          className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-800 bg-tint-1d1730 px-4 py-3 transition hover:border-slate-600">
          <Ticket className="h-5 w-5 text-fuchsia-400" />
          <h2 className="font-display text-lg font-bold text-white">{season.name}</h2>
          {when}
        </a>
      )}

      {/* Daily Bonus XP */}
      <div className="relative rounded-xl border border-slate-800 bg-tint-1d1730 p-4 space-y-3">
        <div className="text-center space-y-0.5">
          <h3 className="font-display text-base font-bold text-cyan-400">Daily Bonus</h3>
        </div>
        {/* a day picked by hand: back to counting from the season's start */}
        {dailyPick && (
          <button type="button" onClick={() => setPlanField('daily', undefined)} title="Back to automatic (counted from the season's start)"
            aria-label="Back to automatic" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-cyan-300">
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        {/* the 7 days keep a minimum width and scroll sideways in a narrow window */}
        <div className="overflow-x-auto pb-1">
        <div className="grid min-w-[560px] grid-cols-7 gap-2">
          {DAILY_BONUS_XP.map((xp, idx) => {
            const day = idx + 1
            const activeDay = streakDay
            const isCurrent = activeDay === day
            const isPast = activeDay > 0 && day < activeDay
            const isDimmed = activeDay > 0 && day > activeDay
            return (
              <button
                key={day}
                type="button"
                onClick={() => pickDay(day)}
                title={`Day ${day}: +${xp} XP${isCurrent ? '' : ' (click if today is this day for you)'}`}
                className={`flex flex-col items-center gap-1.5 text-center transition ${isDimmed ? 'opacity-45 hover:opacity-80' : ''}`}
              >
                <span className={`text-xs font-semibold ${isDimmed ? 'text-slate-400' : 'text-white'}`}>Day {day}</span>
                <div
                  className={`w-full rounded-lg border px-1.5 py-2.5 flex flex-col items-center justify-center gap-1 bg-tint-0f0b17 transition ${
                    isCurrent ? 'border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.35)]' : isPast ? 'border-slate-700' : 'border-slate-800 hover:border-slate-600'
                  }`}
                >
                  {REWARD_ICONS.season_xp
                    ? <img src={REWARD_ICONS.season_xp} alt="XP" loading="lazy" decoding="async" className="h-10 w-10 object-contain" />
                    : <span className="text-lg font-black tracking-tight text-cyan-400">XP</span>}
                  <span className="text-sm font-bold text-white tabular-nums">+{xp}</span>
                </div>
              </button>
            )
          })}
        </div>
        </div>
      </div>

      {/* level rewards, and beside them the totals */}
      {/* side by side only when this window is wide enough (not the screen: windows can be narrow) */}
      <div ref={splitRef} className={`grid gap-4 items-stretch ${wide ? 'grid-cols-2' : ''}`}>
        {/* each reward needs ~120px, so the table keeps a minimum width and scrolls sideways in a narrow window */}
        <div className="max-h-[640px] overflow-auto rounded-2xl border border-slate-800/90 bg-[#17172c] p-2 sm:p-3">
          {groups.length ? (
            <div className="min-w-[470px]">
              <div className="sticky top-[-.75rem] z-20 mb-2 grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1fr)_80px] gap-1.5 bg-[#17172c] pb-2 pt-1">
                <div className="grid place-items-center rounded-lg border border-slate-700 bg-[#24244a] py-2 text-[11px] font-black tracking-wide text-slate-200">LVL</div>
                <div className="rounded-lg bg-gradient-to-r from-yellow-400 via-amber-300 to-yellow-500 py-2 text-center text-xs font-black tracking-wide text-[#241500]">GOLD PASS</div>
                <div className="rounded-lg bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 py-2 text-center text-xs font-black tracking-wide text-[#08233d]">FREE PASS</div>
                {/* the autocomplete price at each level */}
                <div className="grid place-items-center rounded-lg border border-slate-700 bg-[#24244a] py-2 text-[11px] font-black tracking-wide text-slate-200" title="RLT to autocomplete the pass">RLT</div>
              </div>
              <div className="space-y-2">
                {(() => { const lastLevel = Math.max(0, ...groups.filter(x => !x.isExtra).map(x => x.level)); return groups.map(g => {
                  // at the last regular level there's nothing left to autocomplete, so no price
                  const rlt = g.level >= lastLevel ? null : rltAt(g.level, g.isExtra)
                  return (
                    <div key={g.level} className="grid grid-cols-[40px_minmax(0,1fr)_minmax(0,1fr)_80px] items-stretch gap-1.5">
                      <div className="grid place-items-center rounded-lg border border-slate-700 bg-[#24244a] px-1 py-1 text-center text-sm font-bold text-slate-200">
                        <span>{g.level}{g.isExtra && <span className="block mt-1 text-[8px] uppercase text-amber-300">Extra</span>}</span>
                      </div>
                      <div className="min-h-[68px] rounded-lg border border-amber-500/35 bg-gradient-to-br from-amber-500/10 via-tint-24203a to-[#17243d] px-2 py-1">
                        {g.pass.length ? <RewardCell rewards={g.pass} /> : <span className="grid h-full place-items-center text-slate-600">—</span>}
                      </div>
                      <div className="min-h-[68px] rounded-lg border border-sky-500/25 bg-gradient-to-br from-sky-500/8 via-[#20243b] to-[#17243d] px-2 py-1">
                        {g.free.length ? <RewardCell rewards={g.free} /> : <span className="grid h-full place-items-center text-slate-600">—</span>}
                      </div>
                      <div className="flex items-center justify-center gap-1 rounded-lg border border-slate-700/70 bg-[#1f1f3a] px-1 text-center">
                        {rlt != null ? <>
                          {REWARD_ICONS.rlt && <img src={REWARD_ICONS.rlt} alt="" loading="lazy" decoding="async" className="h-4 w-4 object-contain" />}
                          <span className="text-sm font-bold tabular-nums text-white">{fmt(rlt)}</span>
                        </> : <span className="text-slate-600">—</span>}
                      </div>
                    </div>
                  )
                }) })()}
              </div>
            </div>
          ) : (
            <p className="p-6 text-center text-sm text-slate-400">No rewards added for this season yet.</p>
          )}
        </div>

        {/* total rewards: everything, the free track or the gold pass */}
        {d.rewards?.length ? <SeasonTotals rewards={d.rewards} scroll={wide} /> : null}
      </div>
    </div>
    </LinkCtx.Provider>
  )
}

/* ── Total rewards ─────────────────────────────── */

type Track = 'all' | 'free' | 'gold'
const TRACKS: [Track, string][] = [['all', 'Total'], ['free', 'Free Pass'], ['gold', 'Gold Pass']]

/**
 * The season's total rewards, for everything or one track: the miners first (each miner with how many of
 * each rarity, weakest first), then everything else as tidy rows (picture, amount, name).
 */
function SeasonTotals({ rewards, scroll }: { rewards: SeasonReward[]; scroll: boolean }) {
  const links = useContext(LinkCtx)
  const [track, setTrack] = useState<Track>('all')
  const list = track === 'all' ? rewards : rewards.filter(r => (track === 'free') === r.isFree)
  const miners = list.filter(r => r.miner)
  const power = miners.reduce((a, r) => a + r.miner!.power * (r.amount || 1), 0)
  const count = miners.reduce((a, r) => a + (r.amount || 1), 0)
  const byMinerRarity = new Map<string, {
    name: string
    image: string | null
    level: number
    count: number
    power: number
    bonus: number
    sellable?: boolean
  }>()
  for (const r of miners) {
    const m = r.miner!
    const key = JSON.stringify([m.name, m.level])
    const group = byMinerRarity.get(key) ?? {
      name: m.name, image: imageOf(r), level: m.level, count: 0, power: m.power, bonus: m.bonus, sellable: m.sellable,
    }
    group.count += r.amount || 1
    byMinerRarity.set(key, group)
  }
  // strongest first
  const minerRows = [...byMinerRarity.values()].sort((a, b) => b.power - a.power || b.bonus - a.bonus || a.name.localeCompare(b.name))
  const bonus = minerRows.reduce((total, miner) => total + miner.bonus, 0)
  const petByLabel = new Map(list.filter(r => r.pet).map(r => [r.label, r]))
  const others = levelTotals(list.filter(r => !r.miner).map(toEventReward), r => r.image ?? null, r => r.label)
  // sellable: what the paste says, else the miner database
  const dbSellable = useSellable('miners', 'name', miners.map(r => r.miner!.name))
  const minerSell = (m: { name: string; sellable?: boolean }) => m.sellable ?? dbSellable.get(m.name)
  // racks show as "item-<name>" chips: what the paste says, else the rack database (by rack id)
  const rackRewards = list.filter(r => r.rack)
  const dbRackSellable = useSellable('racks', 'id', rackRewards.map(r => r.itemId ?? '').filter(Boolean))
  const rackSell = new Map<string, boolean>()
  for (const r of rackRewards) {
    const v = r.rack!.sellable ?? (r.itemId ? dbRackSellable.get(r.itemId) : undefined)
    if (v != null) rackSell.set(`item-${r.label}`, v)
  }

  return (
    <div className={`rounded-xl border border-amber-400/30 bg-amber-500/5 p-4 space-y-4 ${scroll ? 'max-h-[640px] overflow-y-auto' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-display text-lg font-bold text-amber-200">Total Rewards</h4>
        <div className="ml-auto flex overflow-hidden rounded-lg border border-slate-700 text-sm font-semibold">
          {TRACKS.map(([t, label]) => (
            <button key={t} type="button" onClick={() => setTrack(t)} aria-pressed={track === t}
              className={`px-3.5 py-2 transition ${track === t ? (t === 'gold' ? 'bg-amber-400 text-[#241500]' : t === 'free' ? 'bg-sky-400 text-[#08233d]' : 'choice-on') : 'text-slate-400 hover:text-white'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {count > 0 && (
        <div className="space-y-3">
          <p className="flex flex-wrap items-baseline gap-x-2 text-base">
            <b className="text-white">{count} miner{count === 1 ? '' : 's'}</b>
            <span className="text-slate-500">·</span>
            <span className="tabular-nums text-slate-300"><span className="whitespace-nowrap"><b className="text-white">{formatHashrate(power)}</b> power |</span> <span className="whitespace-nowrap"><b className="text-cyan-300">{fmt(bonus)}%</b> bonus</span></span>
          </p>
          {/* as many columns as fit the panel (it can be narrow in a small window), each wide enough for name and stats */}
          <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
            {minerRows.map(miner => (
              <LinkCard key={`${miner.name}:${miner.level}`} open={links.miner(miner.name)} what="Miner Collection" className="flex min-w-0 items-center gap-2.5 rounded-lg bg-black/20 px-3 py-2.5">
                <span className="relative flex h-10 w-12 shrink-0 items-center justify-center">
                  {miner.image && <img src={miner.image} alt="" loading="lazy" decoding="async" className="max-h-10 max-w-12 object-contain" style={{ imageRendering: 'pixelated' }} />}
                  {/* rarity, and beside it whether the miner can be sold, on the miner's own top-left corner */}
                  {miner.image && <RarityCorner rarity={RARITY_BY_LEVEL[miner.level] ?? 'common'}
                    extra={minerSell(miner) != null ? <SellIcon sellable={minerSell(miner)!} size={11} /> : undefined} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-slate-100">
                    <span className="truncate" title={miner.name}>{miner.name}</span>
                    {miner.count > 1 && <span className="ml-auto shrink-0 text-slate-300">×{miner.count}</span>}
                  </p>
                  <p className="mt-0.5 whitespace-nowrap text-sm font-bold tabular-nums text-slate-200">
                    {formatHashrate(miner.power)} | <span className="text-cyan-300">{fmt(miner.bonus)}%</span>
                  </p>
                </div>
              </LinkCard>
            ))}
          </div>
        </div>
      )}

      {others.length > 0 && (
        <div className="grid gap-2" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {others.map(c => (
            <LinkCard key={c.key} open={petByLabel.has(c.label) ? links.hamster(petByLabel.get(c.label)!) : null} what="Expedition"
              className="flex min-w-0 items-center gap-2.5 rounded-lg bg-black/25 px-3 py-2" title={`${c.value} ${c.label}`}>
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center">
                {c.icon && <img src={c.icon} alt="" loading="lazy" decoding="async" className="max-h-8 max-w-8 object-contain" onError={e => { e.currentTarget.style.display = 'none' }} />}
                {/* whether the rack can be sold, on the picture's corner like the miners */}
                {rackSell.has(c.key) && <span className="absolute -left-1 -top-1"><SellIcon sellable={rackSell.get(c.key)!} size={11} /></span>}
              </span>
              <b className={`shrink-0 tabular-nums text-base ${c.cls ?? 'text-white'}`}>{c.value}</b>
              <span className="min-w-0 truncate text-base text-slate-300">{c.label}</span>
            </LinkCard>
          ))}
        </div>
      )}
      {!count && !others.length && <p className="text-xs text-slate-500">No rewards.</p>}
    </div>
  )
}
