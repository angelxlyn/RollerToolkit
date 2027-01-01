import { useMemo, useState, type ReactNode } from 'react'
import trophyRaw from '../../assets/icons/achievements/trophy.svg?raw'
import { Search, Gift, ChevronRight, ChevronLeft, Check } from 'lucide-react'
import { formatHashrate } from '../../lib/utils'
import { rcImg, rcImgOpt } from '../../lib/rcImage'
import { RarityIcon, RarityCorner } from '../../components/RarityIcon'
import { countText, type Achievement, type AchievementLevel, type AchievementReward } from '../../lib/rcAchievements'
import { useAchievementCatalog } from '../../hooks/useAchievementCatalog'
import { ErrorState } from '../../components/ui/ErrorState'
import { Spinner } from '../../components/ui/Spinner'

/**
 * Achievements: every RollerCoin achievement and its levels, what each level asks for and gives.
 * The shared catalog is loaded from Supabase. Players mark levels they've reached themselves;
 * progress stays in this browser, and the totals split into claimed and still to earn.
 */

const REWARD_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
// tab icons: src/assets/icons/achievements/<category>.svg (all.svg for All)
const TAB_ICONS = Object.fromEntries(Object.entries(import.meta.glob('../../assets/icons/achievements/*.{svg,png,webp}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII']
const fmt = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 })
// the trophy's shape at full strength (the file is drawn faint), painted gold for claimed levels and grey for the rest
const TROPHY = `data:image/svg+xml;utf8,${encodeURIComponent(trophyRaw.replace(/\sopacity="[^"]*"/g, ''))}`
const LS_PROGRESS = 'rollertoolkit_achievements_progress'   // { "games:game_by_number_crypto_hex": 3 } = levels reached
type Progress = Record<string, number>
const readProgress = (): Progress => { try { return JSON.parse(localStorage.getItem(LS_PROGRESS) || '{}') } catch { return {} } }
const keyOf = (a: Achievement) => `${a.category}:${a.type}`

const minerImage = (filename: string) => rcImg(`https://static.rollercoin.com/static/img/market/miners/${filename}.gif`)

type Totals = { RLT: number; RST: number; miners: number; batteries: number; power: number; bonus: number }
/** everything some levels give, added up */
function totalsOf(levels: AchievementLevel[]): Totals {
  const t = { RLT: 0, RST: 0, miners: 0, batteries: 0, power: 0, bonus: 0 }
  for (const l of levels) {
    const r = l.reward
    if (!r) continue
    if (r.type === 'money' && (r.currency === 'RLT' || r.currency === 'RST')) t[r.currency] += r.amount
    else if (r.miner) { t.miners++; t.power += r.miner.power; t.bonus += r.miner.bonus }
    else if (r.type === 'battery') t.batteries += r.amount
  }
  return t
}

function RewardIcon({ r, size = 28 }: { r: AchievementReward; size?: number }) {
  if (r.miner?.filename) {
    return (
      <span className="relative inline-block shrink-0">
        <img src={minerImage(r.miner.filename)} alt="" loading="lazy" decoding="async" style={{ height: size, maxWidth: size * 2.2, imageRendering: 'pixelated' }} className="object-contain" />
        <RarityCorner rarity={RARITY_BY_LEVEL[r.miner.level] ?? 'common'} />
      </span>
    )
  }
  const src = r.type === 'money' ? REWARD_ICONS[(r.currency ?? '').toLowerCase()] : REWARD_ICONS[r.type]
  return src ? <img loading="lazy" decoding="async" src={src} alt="" style={{ height: size, width: size }} className="object-contain shrink-0" /> : <Gift className="text-amber-300 shrink-0" style={{ height: size * 0.8, width: size * 0.8 }} />
}

/** one total; `sub` (the miners' power and bonus) goes on the same line, or under it when the panel is narrow */
function TotalChip({ icon, value, label, sub }: { icon?: string; value: string; label: string; sub?: ReactNode }) {
  return (
    <span className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-lg bg-black/30 px-2.5 py-1.5 text-sm">
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        {icon && <img loading="lazy" decoding="async" src={icon} alt="" className="h-5 w-5 object-contain" />}
        <b className="text-white tabular-nums">{value}</b><span className="text-slate-400">{label}</span>
      </span>
      {sub && <span className="whitespace-nowrap tabular-nums text-slate-400"><span className="mr-1.5 text-slate-500">·</span>{sub}</span>}
    </span>
  )
}

const hasAny = (t: Totals) => t.RLT > 0 || t.RST > 0 || t.miners > 0 || t.batteries > 0

function TotalChips({ t }: { t: Totals }) {
  return (
    <div className="flex flex-wrap justify-center gap-1.5">
      {t.RLT > 0 && <TotalChip icon={REWARD_ICONS.rlt} value={fmt(t.RLT)} label="RLT" />}
      {t.RST > 0 && <TotalChip icon={REWARD_ICONS.rst} value={fmt(t.RST)} label="RST" />}
      {t.batteries > 0 && <TotalChip icon={REWARD_ICONS.battery} value={fmt(t.batteries)} label={t.batteries === 1 ? 'battery' : 'batteries'} />}
      {/* miners last: how many, their power and their bonus */}
      {t.miners > 0 && <TotalChip value={`${t.miners}`} label={`miner${t.miners === 1 ? '' : 's'}`} sub={<><b className="text-white">{formatHashrate(t.power)}</b><span className="mx-1.5 text-slate-500">|</span><b className="text-white">{fmt(t.bonus)}%</b> bonus</>} />}
    </div>
  )
}

/** total rewards as rows (front of a card): coins, batteries, then miners */
function TotalRows({ t, levels, dim = false }: { t: Totals; levels: AchievementLevel[]; dim?: boolean }) {
  const rows: { key: string; icon?: string | null; minerFile?: string | null; minerRarity?: string; text: ReactNode }[] = []
  if (t.RLT > 0) rows.push({ key: 'rlt', icon: REWARD_ICONS.rlt, text: <>{fmt(t.RLT)} RLT</> })
  if (t.RST > 0) rows.push({ key: 'rst', icon: REWARD_ICONS.rst, text: <>{fmt(t.RST)} RST</> })
  if (t.batteries > 0) rows.push({ key: 'bat', icon: REWARD_ICONS.battery, text: <>{fmt(t.batteries)} {t.batteries === 1 ? 'Battery' : 'Batteries'}</> })
  if (t.miners > 0) {
    const firstReward = levels.find(l => l.reward?.miner)?.reward
    const first = firstReward?.miner
    // just one miner: name it (with its rarity on the picture); several: say how many
    const one = t.miners === 1 && first
    rows.push({
      key: 'miners', minerFile: first?.filename ?? null,
      minerRarity: one ? RARITY_BY_LEVEL[first.level] ?? 'common' : undefined,
      text: one
        ? <><span className="block truncate">{firstReward?.label}</span><span className="font-semibold text-yellow-300">{formatHashrate(t.power)} | {fmt(t.bonus)}%</span></>
        : <>{t.miners} miners <span className="font-semibold text-yellow-300">{formatHashrate(t.power)} | {fmt(t.bonus)}%</span></>,
    })
  }
  return (
    <ul className="space-y-0.5">
      {rows.map(r => (
        <li key={r.key} className={`flex items-center gap-2 text-sm font-bold ${dim ? 'text-slate-400' : 'text-white'}`}>
          <span className="flex h-8 w-14 shrink-0 items-center justify-center">
            {r.icon ? <img loading="lazy" decoding="async" src={r.icon} alt="" className="h-5 w-5 object-contain" />
              : r.minerFile ? (
                <span className="relative inline-block">
                  <img loading="lazy" decoding="async" src={minerImage(r.minerFile)} alt="" className="h-8 max-w-[56px] object-contain" style={{ imageRendering: 'pixelated' }} />
                  {r.minerRarity && <RarityCorner rarity={r.minerRarity} />}
                </span>
              ) : <Gift className="h-4 w-4 text-amber-300" />}
          </span>
          <span className="min-w-0 leading-tight">{r.text}</span>
        </li>
      ))}
    </ul>
  )
}

/** a level's goal as just its number, since the card already says what it is: "50", "25 RLT", "1 Ph/s" */
const shortGoal = (a: Achievement, count: number) =>
  `${countText(a, count)}${a.unit === 'rlt' ? ' RLT' : a.unit === 'percent' ? '%' : ''}`

/** one trophy per level: gold up to the level reached; click one to set your level (click your top one to undo it) */
function Trophies({ a, done, setDone }: { a: Achievement; done: number; setDone: (n: number) => void }) {
  return (
    <div className="flex items-center justify-center gap-1">
      {a.levels.map((l, i) => {
        const on = i < done
        return (
          <button key={l.level} type="button" title={on && i === done - 1 ? `Unmark level ${ROMAN[l.level] ?? l.level}` : `I've reached level ${ROMAN[l.level] ?? l.level}`}
            onClick={e => { e.stopPropagation(); setDone(i + 1 === done ? i : i + 1) }}
            className="grid h-6 w-6 place-items-center rounded hover:bg-white/10">
            <span aria-hidden className={`h-5 w-5 ${on ? 'bg-amber-400' : 'bg-slate-600'}`}
              style={{ WebkitMask: `url("${TROPHY}") center / contain no-repeat`, mask: `url("${TROPHY}") center / contain no-repeat` }} />
          </button>
        )
      })}
    </div>
  )
}

/** a card like RollerCoin's: picture, name, your level, the rewards still to earn; click to flip to every level */
function AchievementCard({ a, done, setDone }: { a: Achievement; done: number; setDone: (n: number) => void }) {
  const [flipped, setFlipped] = useState(false)
  const complete = done >= a.levels.length
  const next = a.levels[done]
  // the picture of the level you're working on (it changes as you tick levels off); the last one once all are done
  const top = next ?? a.levels[a.levels.length - 1]
  const claimed = totalsOf(a.levels.slice(0, done)), left = totalsOf(a.levels.slice(done))
  const face = `absolute inset-0 flex flex-col rounded-xl border bg-tint-1d1730 p-3 [backface-visibility:hidden] ${complete ? 'border-amber-400/40' : 'border-slate-700/70'}`
  return (
    <div role="button" tabIndex={0} aria-pressed={flipped} title={flipped ? 'Back to the rewards' : 'Show every level'}
      onClick={() => setFlipped(f => !f)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFlipped(f => !f) } }}
      className="relative h-[430px] cursor-pointer select-none [perspective:1400px] focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 rounded-xl">
      <div className={`relative h-full transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* front: picture, name, your level, rewards */}
        <div className={face}>
          <ChevronRight className="absolute right-2.5 top-2.5 h-4 w-4 text-slate-500" aria-hidden />
          <div className={`flex h-36 shrink-0 items-center justify-center ${complete ? 'opacity-60' : ''}`}>
            {rcImgOpt(top?.image) && <img key={top.image} src={rcImgOpt(top?.image)!} alt="" loading="lazy" decoding="async" className="max-h-36 max-w-[90%] object-contain" style={{ imageRendering: 'pixelated' }} onError={e => { e.currentTarget.style.display = 'none' }} />}
          </div>
          <p className="mt-1 shrink-0 text-center text-base font-bold leading-snug text-white line-clamp-2">{a.name}</p>
          <div className="mt-1.5 shrink-0"><Trophies a={a} done={done} setDone={setDone} /></div>
          <p className="mt-1 h-4 shrink-0 truncate text-center text-[11px]">
            {complete ? <span className="font-semibold text-amber-300">Complete ✓</span>
              : next && <span className="text-slate-400">Current: <span className="text-sky-200">{shortGoal(a, next.count)}</span>{next.reward ? <> → <span className="text-slate-200">{next.reward.label}</span></> : null}</span>}
          </p>
          <div className="my-2 shrink-0 border-t border-white/10" />
          {/* nothing claimed yet: the total; some: what's left, then what's claimed; all: what was claimed */}
          {done === 0 || complete ? <>
            <p className="mb-1 text-sm text-purple-200/80">{complete ? 'Claimed:' : 'Total rewards:'}</p>
            <TotalRows t={complete ? claimed : left} levels={a.levels} dim={complete} />
          </> : <>
            <p className="mb-1 text-sm text-purple-200/80">Remaining:</p>
            <TotalRows t={left} levels={a.levels.slice(done)} />
            {hasAny(claimed) && <p className="mt-auto pt-1.5 text-[11px] leading-snug text-slate-500">Claimed: {claimedText(claimed)}</p>}
          </>}
        </div>
        {/* back: each level's goal and reward; click a level to mark it reached */}
        <div className={`${face} [transform:rotateY(180deg)]`}>
          <div className="mb-2 flex items-center gap-2">
            <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400" />
            <p className="min-w-0 text-sm font-semibold leading-tight text-white line-clamp-2">{a.name}</p>
          </div>
          <ul className="min-h-0 flex-1 space-y-1">
            {a.levels.map((l, i) => {
              const on = i < done
              return (
                <li key={l.level} role="button" title={on && i === done - 1 ? 'Click to unmark this level' : `${l.title} · click if you've reached it`}
                  onClick={e => { e.stopPropagation(); setDone(i + 1 === done ? i : i + 1) }}
                  className={`flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors ${on ? 'bg-amber-400/10 ring-1 ring-amber-400/30' : 'bg-black/25 hover:bg-white/10'}`}>
                  <span className={`grid h-5 w-6 shrink-0 place-items-center rounded text-[10px] font-bold ${on ? 'bg-amber-400 text-amber-950' : 'bg-purple-500/25 text-purple-200'}`}>
                    {on ? <Check className="h-3 w-3" /> : ROMAN[l.level] ?? l.level}
                  </span>
                  <span className={`shrink-0 text-xs font-semibold tabular-nums ${on ? 'text-amber-200' : 'text-sky-200'}`}>{shortGoal(a, l.count)}</span>
                  {l.reward ? (
                    <span className={`ml-auto flex min-w-0 items-center justify-end gap-1.5 text-right ${on ? 'opacity-70' : ''}`}>
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-xs font-bold text-white">{l.reward.label}</span>
                        {l.reward.miner && <span className="block text-[10px] font-semibold tabular-nums text-yellow-300">{formatHashrate(l.reward.miner.power)} | {fmt(l.reward.miner.bonus)}%</span>}
                      </span>
                      <span className="flex w-14 shrink-0 justify-center"><RewardIcon r={l.reward} size={l.reward.miner ? 30 : 20} /></span>
                    </span>
                  ) : <span className="ml-auto text-slate-600">—</span>}
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-center text-[10px] text-slate-500">Click a level you've reached</p>
        </div>
      </div>
    </div>
  )
}

/** "1,000 RST · 2 miners" for the small claimed line */
function claimedText(t: Totals) {
  return [t.RLT && `${fmt(t.RLT)} RLT`, t.RST && `${fmt(t.RST)} RST`, t.batteries && `${fmt(t.batteries)} batteries`,
  t.miners && `${t.miners} miner${t.miners === 1 ? '' : 's'}`].filter(Boolean).join(' · ')
}

export default function AchievementsApp() {
  const { categories, achievements, loading, error, refetch } = useAchievementCatalog()
  const [cat, setCat] = useState<string>('all')
  const [q, setQ] = useState('')
  const [progress, setProgress] = useState<Progress>(readProgress)
  const categoryLabels = Object.fromEntries(categories.map(category => [category.id, category.label]))
  const setDone = (a: Achievement, n: number) => setProgress(prev => {
    const next = { ...prev }
    if (n > 0) next[keyOf(a)] = n; else delete next[keyOf(a)]
    try { localStorage.setItem(LS_PROGRESS, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const doneOf = (a: Achievement) => Math.min(progress[keyOf(a)] ?? 0, a.levels.length)
  const counts = useMemo(() => Object.fromEntries(categories.map(category => [
    category.id,
    achievements.filter(achievement => achievement.category === category.id).length,
  ])), [achievements, categories])
  const inTab = useMemo(() => {
    const s = q.trim().toLowerCase()
    return achievements.filter(a => (cat === 'all' || a.category === cat) &&
      (!s || a.name.toLowerCase().includes(s) || a.levels.some(l => l.reward?.label.toLowerCase().includes(s))))
  }, [achievements, cat, q])
  // the cards, almost done first: the most of their levels reached (fewest left on a tie); finished ones last.
  // With nothing marked yet they keep RollerCoin's order.
  const shown = useMemo(() => {
    const share = (a: Achievement) => (doneOf(a) >= a.levels.length ? -1 : doneOf(a) / a.levels.length)
    return [...inTab].sort((x, y) => share(y) - share(x) || (share(x) > 0 ? (x.levels.length - doneOf(x)) - (y.levels.length - doneOf(y)) : 0))
  }, [inTab, progress]) // eslint-disable-line react-hooks/exhaustive-deps
  // the bar adds up everything in this tab (finished ones too): claimed and still to earn
  const claimedAll = totalsOf(inTab.flatMap(a => a.levels.slice(0, doneOf(a))))
  const leftAll = totalsOf(inTab.flatMap(a => a.levels.slice(doneOf(a))))
  const everything = totalsOf(inTab.flatMap(a => a.levels))

  if (loading) return <Spinner size="lg" label="Loading achievements..." className="py-12" />
  if (error) return <ErrorState title="Could not load achievements" message={error} onRetry={() => { refetch() }} />

  return (
    <div className="h-full overflow-y-auto p-4 space-y-3 text-slate-200">
      {/* tabs and search on one row; on a narrow window the tabs scroll sideways */}
      <div className="flex items-start gap-1.5">
        <div role="tablist" className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:thin]">
          {['all', ...categories.map(category => category.id)].map(c => (
            <button key={c} type="button" role="tab" aria-selected={cat === c} onClick={() => setCat(c)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 px-3 rounded-lg text-sm font-semibold border whitespace-nowrap transition ${cat === c ? 'bg-purple-500/25 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
              {/* the icon's shape, painted violet (the files have their own colors) */}
              {TAB_ICONS[c] && (
                <span aria-hidden className={`h-5 w-5 shrink-0 transition-colors ${cat === c ? 'bg-violet-300' : 'bg-violet-400/70'}`}
                  style={{ WebkitMask: `url("${TAB_ICONS[c]}") center / contain no-repeat`, mask: `url("${TAB_ICONS[c]}") center / contain no-repeat` }} />
              )}
              {c === 'all' ? 'All' : categoryLabels[c] ?? c}
              <span className="text-xs text-slate-500">{c === 'all' ? achievements.length : counts[c]}</span>
            </button>
          ))}
        </div>
        <label className="relative min-w-[160px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search" title="Search achievements or rewards"
            className="h-10 w-full rounded-lg border border-slate-700 bg-tint-0f0b17 pl-8 pr-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-purple-500 focus:outline-none" />
        </label>
      </div>

      {/* what everything shown here gives, all levels */}
      <div className="flex flex-col items-center gap-2 rounded-xl border border-amber-400/30 bg-amber-500/5 px-3 py-2.5">
        <span className="text-xs font-semibold uppercase tracking-wide text-amber-200">Total Rewards</span>
        {hasAny(claimedAll) ? <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-center text-[11px] font-semibold uppercase tracking-wide text-amber-200">Total</span>
            <TotalChips t={everything} />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-300">Remaining</span>
            <TotalChips t={leftAll} />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 opacity-75">
            <span className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">Claimed</span>
            <TotalChips t={claimedAll} />
          </div>
        </> : <TotalChips t={leftAll} />}
      </div>

      {shown.length ? (
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
          {shown.map(a => <AchievementCard key={keyOf(a)} a={a} done={doneOf(a)} setDone={n => setDone(a, n)} />)}
        </div>
      ) : <p className="text-sm text-slate-400">{q ? `No achievement matches "${q}".` : 'Every achievement here is complete.'}</p>}
    </div>
  )
}
