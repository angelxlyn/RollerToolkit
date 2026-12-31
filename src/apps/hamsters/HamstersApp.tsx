import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useElementWidth } from '../../hooks/useElementWidth'
import { NumberStepper } from '../../components/NumberStepper'
import { hamsterIconUrl, hasLocalHamsterIcon } from '../../lib/hamsterIcons'

/** a debuff's own icon when we have one (negative_loot_percent), else its buff's icon */
const abilityIcon = (code: string) => hasLocalHamsterIcon(code) ? code : code.replace(/^negative_/, '')
import { X, Check, Filter, ChevronDown, RotateCcw, Search, ArrowUpDown, ArrowLeft, ArrowDownWideNarrow, Scale, Zap, Gift, Timer, Shield, Sparkles, Hourglass, Gamepad2, Tag, Share2, Users, Bed, ExternalLink, ChevronLeft, ChevronRight, Eraser } from 'lucide-react'
import {
  byRelease, releaseTime, fixedExtras,
  surviveChance, tripSeconds, isGoodBonus, pickedUltimate, changesMaps, setStatus, setBonusesAt, builderEffectsAtLevel, setBonusOf, bonusText, backgroundOf, baseSum, surviveMods, speedOf, survivalUltimate,
  builderEffects, builderValueAtLevel, relaxOf, relaxSeconds, RELAX_WIN_SECONDS, RELAX_LOSS_SECONDS, nonZeroExtras, ABILITY_BUILDER_ICON,
  STATS, STAT_MAX, ULT_LABEL, BONUS_LABEL, EMPTY_DB, luckyMultiplier, luckyAverage, PER_HOUR, ultBase, speedUpPerHour,
  type HamsterDb, type Hamster, type MyHamster, type PetSet, type SetReward, type Stats, type StatKey, type Expedition, type BuilderOption, type BuilderEffect, type BuilderSlot,
} from '../../lib/rcHamsters'
import hamsterIcon from '../../assets/hamsters/hamster.svg'
import hamsterSetIcon from '../../assets/hamsters/hamster_set.svg'
import expeditionIcon from '../../assets/hamsters/expedition.svg'
import { loadHamsterDb, readMine, writeMine, HAMSTER_DB_EVENT, hamsterDbChannel } from '../../lib/hamsterStore'
import { RC } from '../../lib/utils'
import { rcImg } from '../../lib/rcImage'
import { useAppTarget } from '../../lib/appTarget'
import { Floating } from '../../components/Floating'

/**
 * Expedition.
 *   Expeditions: every hamster (or only yours) with a level picker, base stats, total stats and survive toggles,
 *                and its survival chance on each expedition.
 *   Hamsters:    cards by generation; click one for its full details (in the window, not a pop-up).
 *   Sets:        the hamster sets and which members you have.
 * Shared data comes from the admin's pastes; your hamsters stay in this browser.
 */

type Tab = 'expeditions' | 'hamsters' | 'sets' | 'compare'

/** a hamster icon by name; shows the text instead if the picture can't load */
function HamIcon({ name, size = 14, alt = '' }: { name: string; size?: number; alt?: string }) {
  const [bad, setBad] = useState(false)
  if (bad) return alt ? <span className="text-[9px] uppercase">{alt}</span> : null
  return <img src={hamsterIconUrl(name)} alt={alt} title={alt || undefined} width={size} height={size} onError={() => setBad(true)}
    className="inline-block shrink-0 object-contain" style={{ imageRendering: 'pixelated' }} />
}

/** hamsters go up to level 100 (the Gym takes them past 50) */
const MAX_LEVEL = 100

/** a level box (the shared −/+ stepper), on the hamster pages' blue panels */
function LevelInput({ value, min = 1, max = MAX_LEVEL, onChange, size = 'md', disabled, label = 'Level' }: {
  value: number; min?: number; max?: number; onChange: (level: number) => void; size?: 'sm' | 'md'; disabled?: boolean; label?: string
}) {
  return <NumberStepper value={value} min={min} max={max} onChange={onChange} size={size} disabled={disabled} label={label} className="bg-[#13203a]" />
}

/** a small dropdown whose button and choices can show icons (a plain <select> can't) */
function IconSelect<T extends string | number>({ value, options, onChange, className = '', title }: {
  value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; className?: string; title?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = options.find(o => o.value === value) ?? options[0]
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" title={title} onClick={() => setOpen(o => !o)}
        className={`inline-flex items-center gap-1 h-6 rounded-full px-2 text-[10px] font-semibold ${className}`}>
        {current?.label}<ChevronDown className="h-3 w-3 opacity-70" />
      </button>
      {/* over the page (a table box or a card can't cut it off) */}
      <Floating anchor={ref} open={open} onClose={() => setOpen(false)} align="center" matchWidth maxHeight={280}
        className="overflow-y-auto rounded-lg border border-slate-600 bg-[#13203a] py-1 shadow-xl">
        {options.map(o => (
          <button key={String(o.value)} type="button" onClick={() => { onChange(o.value); setOpen(false) }}
            className={`flex w-full items-center gap-1 whitespace-nowrap px-2.5 py-1 text-[11px] text-white hover:bg-purple-500/25 ${o.value === value ? 'bg-purple-500/15' : ''}`}>
            {o.label}
          </button>
        ))}
      </Floating>
    </div>
  )
}
/** RollerCoin's own stat icons (the same pictures its hamster cards use) */
const StatIcon = ({ k, size = 14 }: { k: string; size?: number }) =>
  <img src={hamsterIconUrl(k)} alt={k} title={k} width={size} height={size} className="inline-block object-contain align-[-2px]" style={{ imageRendering: 'pixelated' }} />
const GEN_NAME = ['', '1st Generation', '2nd Generation', '3rd Generation']
const LS_TOGGLES = 'rollertoolkit_hamster_toggles' // { [rowKey]: { choices: { [slot]: optionIndex }, ult: boolean, ultIndex?: number, setHave?: number } }
const LS_LEVELS = 'rollertoolkit_hamster_levels'   // { [hamsterId]: level } for the all-hamsters view
const LS_EXTRA_STATS = 'rollertoolkit_hamster_extra_stats'   // { [hamsterId]: stat points gained from Smart Study }
/** hamsters whose ultimate (Smart Study) gives them extra stat points */
const hasSmartStudy = (s: Hamster) => s.ultimates.some(u => u.code === 'smart_study')

const readJson = <T,>(k: string, f: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : f } catch { return f } }
const writeJson = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } }
/** a duration as days, hours and minutes, leaving out the zero parts: "1d 6h", "24h", "18h 30m", "45m" */
const dur = (sec: number) => {
  const total = Math.round(sec / 60)
  // days only when there's more than whole days (30h → 1d 6h, but 24h and 48h stay as hours)
  const useDays = total >= 1440 && total % 1440 !== 0
  const d = useDays ? Math.floor(total / 1440) : 0, h = Math.floor((total - d * 1440) / 60), m = total % 60
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || '0m'
}
const pct = (x: number) => `${x.toFixed(x >= 99.995 ? 0 : 2)}%`
const chanceCls = (x: number) => (x >= 70 ? 'text-green-300' : x >= 55 ? 'text-lime-300' : x >= 40 ? 'text-yellow-300' : 'text-red-300')
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`

export default function HamstersApp() {
  const [db, setDb] = useState<HamsterDb>(EMPTY_DB)
  const [tab, setTab] = useState<Tab>('expeditions')
  const [mine, setMine] = useState<MyHamster[]>(readMine)
  const [detail, setDetail] = useState<string | null>(null)
  const [compareIds, setCompareIds] = useState<string[]>([])
  // opened from the taskbar search on one hamster: its page
  useAppTarget('hamsters', t => { setTab('hamsters'); setDetail(t.id) })

  useEffect(() => {
    const load = () => loadHamsterDb().then(setDb)
    load()
    window.addEventListener(HAMSTER_DB_EVENT, load)
    hamsterDbChannel?.addEventListener('message', load)   // saved in admin in another tab
    window.addEventListener('rt-local-db', load)
    return () => { window.removeEventListener(HAMSTER_DB_EVENT, load); window.removeEventListener('rt-local-db', load); hamsterDbChannel?.removeEventListener('message', load) }
  }, [])

  const hamsterFor = (id: string): Hamster | undefined =>
    db.hamsters[id] ?? (id.startsWith('slug:') ? Object.values(db.hamsters).find(s => s.slug === id.slice(5)) : undefined)
  const owned = useMemo(() => new Set(mine.map(h => hamsterFor(h.hamsterId)?.id).filter(Boolean) as string[]), [mine, db]) // eslint-disable-line react-hooks/exhaustive-deps
  const saveMine = (next: MyHamster[]) => { setMine(next); writeMine(next) }
  const empty = !Object.keys(db.hamsters).length && !db.expeditions.length

  return (
    <div className="h-full overflow-y-auto p-4 space-y-4 text-slate-200">
      {/* tabs like Achievements': one row of pills; in a narrow window it scrolls sideways */}
      <div role="tablist" className="mx-auto flex w-max max-w-full gap-1.5 overflow-x-auto [scrollbar-width:thin]">
        {([['expeditions', 'Expeditions', expeditionIcon], ['hamsters', 'Hamsters', hamsterIcon], ['sets', 'Sets', hamsterSetIcon], ['compare', 'Compare', null]] as const).map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setDetail(null) }}
            className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold transition ${tab === id ? 'bg-purple-500/25 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
            {icon
              ? <span aria-hidden className={`h-5 w-5 shrink-0 transition-colors ${tab === id ? 'bg-violet-300' : 'bg-violet-400/70'}`} style={{ WebkitMask: `url("${icon}") center / contain no-repeat`, mask: `url("${icon}") center / contain no-repeat` }} />
              : <Scale className={`h-5 w-5 shrink-0 ${tab === id ? 'text-violet-300' : 'text-violet-400/70'}`} />}
            {label}
          </button>
        ))}
      </div>

      {empty && <p className="text-sm text-slate-400 text-center">The hamster list and expeditions haven't been added yet.</p>}
      {!empty && tab === 'expeditions' && <Expeditions db={db} mine={mine} saveMine={saveMine} owned={owned} openHamster={id => { setTab('hamsters'); setDetail(id) }} />}
      {!empty && tab === 'hamsters' && (detail && db.hamsters[detail]
        ? <HamsterDetail key={detail} db={db} s={db.hamsters[detail]} owned={owned} onBack={() => setDetail(null)} onOpen={setDetail} />
        : <HamsterGrid db={db} owned={owned} onOpen={setDetail} />)}
      {!empty && tab === 'sets' && <SetsList db={db} onOpen={id => { setTab('hamsters'); setDetail(id) }} />}
      {!empty && tab === 'compare' && <HamsterCompare db={db} owned={owned} selectedIds={compareIds} onChange={setCompareIds} />}
    </div>
  )
}

/* ── Expeditions ─────────────────────────────── */

// ultIndex: an ultimate tier picked on the hamster's page (its place in the hamster's ultimates), used on the maps
interface Toggle { choices: Record<number, number>; ult: boolean; ultIndex?: number; setHave?: number }
interface Row { key: string; sp: Hamster; name: string; level: number; sum: number | null; mine: MyHamster | null }

function Expeditions({ db, mine, saveMine, owned, openHamster }: {
  db: HamsterDb; mine: MyHamster[]; saveMine: (v: MyHamster[]) => void
  owned: Set<string>; openHamster: (id: string) => void
}) {
  const [levels, setLevels] = useState<Record<string, number>>(() => readJson(LS_LEVELS, {}))
  const [extraStats, setExtraStats] = useState<Record<string, number>>(() => readJson(LS_EXTRA_STATS, {}))
  const setExtra = (id: string, points: number) => {
    const next = { ...extraStats, [id]: points }
    if (!points) delete next[id]
    setExtraStats(next); writeJson(LS_EXTRA_STATS, next)
  }
  const [toggles, setToggles] = useState<Record<string, Toggle>>(() => {
    const saved = readJson<Record<string, Partial<Toggle>>>(LS_TOGGLES, {})
    return Object.fromEntries(Object.entries(saved).map(([key, value]) => [key, {
      choices: value.choices ?? {}, ult: value.ult ?? false, ...(value.ultIndex != null ? { ultIndex: value.ultIndex } : {}),
      ...(value.setHave != null ? { setHave: value.setHave } : {}),
    }]))
  })
  // survive chance ranks hamsters almost the same on every expedition (difficulty shifts everyone equally, except Local Expert)
  const [sortBy, setSortBy] = useState<'chance' | 'newest' | 'oldest'>('chance')
  const [search, setSearch] = useState('')
  // a sideways scrollbar only when the table is really wider than the window (not for a pixel or two of borders)
  const tableBox = useRef<HTMLDivElement>(null)
  // scrolled sideways: the pinned hamster column gets compact (the picture with the name on it), so the numbers
  // have room; back at the start it's full again. It shrinks a little way in and widens only at the very start, so it
  // doesn't flicker while the table moves. Only when the table is much wider than its box: if just a column or so is
  // cut off (a wide screen), shrinking would make it fit and jump back, so it stays full there
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const box = tableBox.current
    if (!box) return
    const on = () => setCompact(c => (c ? box.scrollLeft > 0 : box.scrollLeft > 24 && box.scrollWidth - box.clientWidth > 240))
    box.addEventListener('scroll', on, { passive: true })
    return () => box.removeEventListener('scroll', on)
  })
  const [scrollX, setScrollX] = useState(false)
  // the table also fits the window's height: it scrolls inside its own box, so its sideways scrollbar is
  // always on screen and the header row and hamster column stay put
  const [boxMaxH, setBoxMaxH] = useState<number | null>(null)
  useEffect(() => {
    const box = tableBox.current
    if (!box) return
    let parent: HTMLElement | null = box.parentElement
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement
    const check = () => {
      const table = box.querySelector('table')
      setScrollX(!!table && table.scrollWidth - box.clientWidth > 4)
      if (parent) {
        const top = box.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop
        const pad = parseFloat(getComputedStyle(parent).paddingBottom) || 0
        setBoxMaxH(Math.max(280, Math.floor(parent.clientHeight - top - pad - 4)))
      }
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(box)
    if (parent) ro.observe(parent)
    const table = box.querySelector('table')
    if (table) ro.observe(table)
    return () => ro.disconnect()
  }, [db.expeditions.length])
  const exps = db.expeditions

  const setOf = (sp: Hamster) => (sp.setId ? db.sets.find(x => x.id === sp.setId) ?? null : null)
  /** how many of the hamster's set count: what was picked for this row, else what you own (this one counts once you pick it) */
  const setHaveFor = (r: Row) => {
    const set = setOf(r.sp)
    if (!set) return 0
    const picked = toggles[r.key]?.setHave
    return Math.max(1, picked ?? (owned.has(r.sp.id) ? setStatus(set, owned).have : 1))
  }
  const setBonus = (r: Row, type: string) => {
    const set = setOf(r.sp)
    if (!set) return 0
    return setBonusOf(set, setHaveFor(r), type)
  }

  const rows: Row[] = useMemo(() => {
    return Object.values(db.hamsters).map(sp => {
      const level = levels[sp.id] ?? sp.baseLevel
      const b = baseSum(sp)
      const extra = hasSmartStudy(sp) ? extraStats[sp.id] ?? 0 : 0
      return { key: sp.id, sp, name: sp.name, level, sum: b == null ? null : Math.min(STAT_MAX * 3, b + Math.max(0, level - sp.baseLevel) + extra), mine: null }
    })
  }, [db, levels, extraStats]) // eslint-disable-line react-hooks/exhaustive-deps

  const chanceFor = (r: Row, e: Expedition) => {
    if (r.sum == null) return null
    const t = toggles[r.key] ?? { choices: {}, ult: false }
    const mods = surviveMods(r.sp, r.level, t.choices)
    const ult = pickedUltimate(r.sp, t)
    return surviveChance(r.sum, e.difficulty, { survive_percent: mods.fixed, local_expert: mods.localExpert ? 1 : 0 }, setBonus(r, 'survive_percent'), ult)
  }
  const avg = (r: Row) => { const xs = exps.map(e => chanceFor(r, e)?.total ?? -1); return xs.reduce((a, b) => a + b, 0) / (xs.length || 1) }
  const query = search.trim().toLowerCase()
  const sorted = rows.filter(r => !query || r.name.toLowerCase().includes(query) || r.sp.name.toLowerCase().includes(query)).sort((a, b) => {
    if (sortBy === 'chance') return avg(b) - avg(a) || byRelease(a.sp, b.sp)
    if (sortBy === 'newest') return byRelease(b.sp, a.sp) || a.name.localeCompare(b.name)
    return byRelease(a.sp, b.sp) || a.name.localeCompare(b.name)
  })

  const setLevel = (r: Row, level: number) => {
    if (r.mine) saveMine(mine.map(h => h.uid === r.key ? { ...h, level } : h))
    else { const next = { ...levels, [r.key]: level }; setLevels(next); writeJson(LS_LEVELS, next) }
  }
  const patchToggle = (key: string, patch: Partial<Toggle>) => {
    const cur = toggles[key] ?? { choices: {}, ult: false }
    const next = { ...toggles, [key]: { ...cur, ...patch } }; setToggles(next); writeJson(LS_TOGGLES, next)
  }
  const chooseBuilds = (key: string, choices: Record<number, number>) => patchToggle(key, { choices })
  const toggleUlt = (key: string) => {
    const cur = toggles[key] ?? { choices: {}, ult: false }
    // Boost Mode on or off (a tier picked on the hamster's page is taken off)
    const boosted = !!cur.ult && cur.ultIndex == null
    const next = { ...toggles, [key]: { ...cur, ult: !boosted, ultIndex: undefined } }; setToggles(next); writeJson(LS_TOGGLES, next)
  }

  return (
    <div className="space-y-3">
      {exps.length === 0 ? (
        <p className="text-sm text-slate-400">The expeditions haven't been added yet.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[150px] flex-1 sm:w-72 sm:flex-none">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 pointer-events-none" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search hamsters" aria-label="Search hamsters"
                className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-10 pr-9 py-2.5 focus:outline-none focus:border-purple-500 placeholder:text-slate-500" />
              {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>}
            </div>
            <label className="relative ml-auto flex items-center">
              <ArrowUpDown className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)} title="Sort"
                className="h-10 bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-8 pr-2 focus:outline-none focus:border-purple-500">
                <option value="chance" className="bg-tint-1a1328">Survive chance</option>
                <option value="newest" className="bg-tint-1a1328">Newest</option>
                <option value="oldest" className="bg-tint-1a1328">Oldest</option>
              </select>
            </label>
          </div>
          <div ref={tableBox} style={boxMaxH ? { maxHeight: boxMaxH } : undefined}
            className={`${scrollX ? 'overflow-x-auto' : 'overflow-x-hidden'} overflow-y-auto rounded-2xl border-4 border-slate-600/60 bg-[#1b2a44]`}>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#16233a] text-slate-200">
                  <th className={`text-center py-2 sticky left-0 top-0 z-30 bg-[#16233a] font-display tracking-widest uppercase ${compact ? 'px-1 text-[13px] w-[92px] min-w-[92px] max-w-[92px]' : 'px-3 text-[15px] min-w-[190px]'}`}>Hamster</th>
                  <th className="sticky top-0 z-20 bg-[#16233a] px-2 py-2 border-l border-slate-700/70 min-w-[96px] font-display tracking-widest uppercase text-[15px]">Level</th>
                  <th className="sticky top-0 z-20 bg-[#16233a] px-2 py-2 border-l border-slate-700/70 font-display tracking-widest uppercase text-[15px] min-w-[100px]">Base stats</th>
                  <th className="sticky top-0 z-20 bg-[#16233a] px-2 py-2 border-l border-slate-700/70 font-display tracking-widest uppercase text-[15px] min-w-[86px]">Total stats</th>
                  {exps.map(e => (
                    <th key={e.id} className="sticky top-0 z-20 bg-[#16233a] h-px p-0 border-l border-slate-700/70 min-w-[112px] align-top">
                      <div className="block h-full w-full text-left relative px-2 py-2.5"
                        style={e.image ? { backgroundImage: `linear-gradient(rgba(10,16,30,.45), rgba(10,16,30,.75)), url("${rcImg(e.image)}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
                        <span className="block font-display font-bold text-white uppercase tracking-wide text-[15px] drop-shadow">{e.name}</span>
                        <span className="block text-[11px] leading-tight text-slate-100 font-normal">Duration: {dur(e.seconds)}</span>
                        <span className="block text-[11px] leading-tight text-slate-100 font-normal">Difficulty: {e.difficulty}</span>
                        <span className="block text-[11px] leading-tight text-slate-100 font-normal">Reward value: {e.lootChance}</span>
                        <span className="block text-[11px] leading-tight text-slate-100 font-normal">Reward amount: {e.lootValue}</span>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map(r => {
                  const t = toggles[r.key] ?? { choices: {}, ult: false }
                  const mods = surviveMods(r.sp, r.level, t.choices)
                  const ult = survivalUltimate(r.sp)
                  // Boost Mode in use: from this switch or a Boost Mode tier picked on the hamster's page
                  const used = pickedUltimate(r.sp, t), boosted = !!used && /boost/i.test(used.code)
                  return (
                    <tr key={r.key} className="border-t border-slate-700/70 odd:bg-[#22334f] even:bg-[#1d2d48]">
                      <td className={`sticky left-0 z-10 h-px p-0 bg-inherit ${compact ? 'w-[92px] min-w-[92px] max-w-[92px]' : ''}`}>
                        {compact ? (
                          // scrolled sideways: the picture fills the column, the name on it at the bottom
                          <button type="button" onClick={() => openHamster(r.sp.id)} title={`${r.name}: hamster details`}
                            className="flex h-full min-h-16 w-full flex-col overflow-hidden bg-cover bg-center"
                            style={backgroundOf(r.sp) ? { backgroundImage: `url("${rcImg(backgroundOf(r.sp)!)}")`, imageRendering: 'pixelated' } : undefined}>
                            {/* the hamster stands right on top of the name, however tall the name gets */}
                            <span className="flex flex-1 items-end justify-center">
                              {r.sp.image && <img src={rcImg(r.sp.image)} alt="" className="h-12 w-12 object-contain" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
                            </span>
                            <span className="bg-gradient-to-t from-black/85 via-black/60 to-transparent px-1 pb-1 pt-1.5 text-center">
                              <span className="line-clamp-2 text-balance font-display text-[11px] font-bold uppercase leading-tight tracking-wide text-white drop-shadow">{r.name}</span>
                            </span>
                          </button>
                        ) : (
                        // the scene fills the row's full height, the hamster stands at its bottom
                        <span className="flex h-full items-center gap-2.5 pr-3">
                          <button type="button" onClick={() => openHamster(r.sp.id)} title="Hamster details"
                            className="h-full min-h-16 w-20 shrink-0 self-stretch bg-cover bg-center flex items-end justify-center pb-1"
                            style={backgroundOf(r.sp) ? { backgroundImage: `url("${rcImg(backgroundOf(r.sp)!)}")`, imageRendering: 'pixelated' } : undefined}>
                            {r.sp.image && <img src={rcImg(r.sp.image)} alt="" className="h-14 w-14 object-contain" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
                          </button>
                          <span className="min-w-0">
                            <span className="block font-display font-bold uppercase tracking-wide text-white text-[15px] leading-tight">{r.name}</span>
                            {r.mine && r.name !== r.sp.name && <span className="block text-[10px] text-slate-400">{r.sp.name}</span>}
                            {r.mine && <button type="button" onClick={() => saveMine(mine.filter(h => h.uid !== r.key))} title="Remove" className="text-slate-500 hover:text-white"><X className="h-3 w-3" /></button>}
                          </span>
                        </span>
                        )}
                      </td>
                      <td className="px-2 border-l border-slate-700/70 text-center">
                        <LevelInput value={r.level} min={r.sp.baseLevel} onChange={level => setLevel(r, level)} />
                      </td>
                      <td className="px-2 border-l border-slate-700/70 text-center">
                        {r.sp.base ? (
                          <span className="flex flex-col items-center gap-0.5">
                            {STATS.map(k => (
                              <span key={k} className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white" title={k}>
                                <StatIcon k={k} size={16} /> {r.sp.base![k]}
                              </span>
                            ))}
                          </span>
                        ) : <span className="text-slate-500">?</span>}
                      </td>
                      <td className="px-2 py-2.5 border-l border-slate-700/70 text-center">
                        {/* Boost Mode: every stat at its max for this expedition */}
                        <span className="block text-base font-bold text-white tabular-nums"
                          title={boosted && r.sum != null ? `Boost Mode: all stats ${STAT_MAX} (normally ${r.sum})` : undefined}>
                          {boosted && r.sum != null ? STAT_MAX * 3 : r.sum ?? '?'}
                        </span>
                        <div className="mt-1.5 flex flex-col items-center gap-1.5 empty:hidden">
                          {hasSmartStudy(r.sp) && r.sp.base && (() => {
                            // stat points Smart Study has added: they go on top of the level's points, up to the 450 cap
                            const extra = extraStats[r.sp.id] ?? 0
                            const withoutExtra = (baseSum(r.sp) ?? 0) + Math.max(0, r.level - r.sp.baseLevel)
                            return (
                              <span className="inline-flex items-center gap-1" title="Smart Study: stat points this hamster has gained from its ultimate">
                                <HamIcon name="smart_study" alt="Smart Study" />
                                <LevelInput value={extra} min={0} max={Math.max(extra, STAT_MAX * 3 - withoutExtra)} label="Smart Study stat points" size="sm"
                                  onChange={points => setExtra(r.sp.id, points)} />
                              </span>
                            )
                          })()}
                          {(() => {
                            // survive chance from abilities; Ability Builder hamsters pick the build here
                            const options = surviveBuilds(r.sp, r.level)
                            const base = surviveMods(r.sp, r.level, {}).fixed
                            const pill = 'inline-flex items-center gap-1 h-6 rounded-full bg-slate-700/80 px-2 text-[10px] font-semibold text-purple-200'
                            if (options.length < 2) {
                              return mods.fixed !== 0 ? <span className={pill} title="Survive chance from abilities"><HamIcon name="survive_percent" />{signed(mods.fixed)}</span> : null
                            }
                            const current = mods.fixed - base
                            const picked = options.find(o => o.delta === current) ?? options.find(o => o.delta === 0) ?? options[0]
                            return (
                              <IconSelect value={picked.key} title="Survive chance: pick the Ability Builder build"
                                onChange={key => chooseBuilds(r.key, options.find(o => o.key === key)?.choices ?? {})}
                                className="bg-slate-700/80 text-purple-100"
                                options={options.map(o => ({
                                  value: o.key,
                                  label: <>
                                    <HamIcon name={o.delta === 0 ? 'survive_percent' : 'ability_builder'} />
                                    {o.delta !== 0 && <HamIcon name="survive_percent" />}
                                    {base + o.delta === 0 ? '0%' : signed(base + o.delta)}
                                  </>,
                                }))} />
                            )
                          })()}
                          {(() => {
                            // set bonus: pick how many of the set you have
                            // only sets that give survive chance
                            const set = setOf(r.sp)
                            if (!set || !set.levels.some(l => l.bonuses.some(b => b.type === 'survive_percent'))) return null
                            const have = setHaveFor(r)
                            const surviveAt = (count: number) => setBonusOf(set, count, 'survive_percent')
                            return (
                              <IconSelect value={have} title={`${set.name}: how many of its ${set.members.length} hamsters you have`}
                                // the count is the same for every hamster in the set
                                onChange={count => setToggles(patchToggles([...set.members, r.key], { setHave: count }) as Record<string, Toggle>)}
                                className="bg-sky-900/40 text-sky-100"
                                options={Array.from({ length: set.members.length }, (_, i) => i + 1).map(count => ({
                                  value: count,
                                  label: <>
                                    <HamIcon name="hamster_set" alt="Set" />{count}/{set.members.length}
                                    {surviveAt(count) !== 0 && <><HamIcon name="survive_percent" />{signed(surviveAt(count))}</>}
                                  </>,
                                }))} />
                            )
                          })()}
                          {ult && (
                            <label className={`inline-flex items-center gap-1 h-6 whitespace-nowrap rounded-full px-2 text-[10px] font-semibold cursor-pointer ${boosted ? 'bg-purple-500/30 text-purple-100' : 'bg-slate-700/60 text-slate-300'}`}
                              title={ULT_LABEL[ult.code] ?? ult.code}>
                              <input type="checkbox" checked={boosted} onChange={() => toggleUlt(r.key)} className="accent-purple-400 h-3 w-3" />
                              <HamIcon name={ult.code} />
                              {(ULT_LABEL[ult.code] ?? ult.code).replace(/\s*\(.*\)$/, '')}
                            </label>
                          )}
                        </div>
                      </td>
                      {exps.map(e => {
                        const c = chanceFor(r, e)
                        if (!c) return <td key={e.id} className="border-l border-slate-700/70 text-center text-slate-500">?</td>
                        const time = tripSeconds(e.seconds, { speed_percent: speedOf(r.sp, r.level, t.choices) }, setBonus(r, 'speed_percent'), pickedUltimate(r.sp, t))
                        return (
                          <td key={e.id} className="border-l border-slate-700/70 text-center"
                            title={`${c.sure ? 'Sure Win: guaranteed' : `Stats ${c.basic.toFixed(2)}% · difficulty ${c.difficulty >= 0 ? '+' : ''}${c.difficulty.toFixed(2)}%${c.ability ? ` · abilities ${signed(c.ability)}` : ''}${c.set ? ` · set ${signed(c.set)}` : ''}`} · trip ${dur(time)}`}>
                            <span className={`text-lg font-bold tabular-nums ${chanceCls(c.total)}`}>{pct(c.total)}</span>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {sorted.length === 0 && <p className="p-6 text-center text-sm text-slate-400">No hamster matches "{search}".</p>}
          </div>
        </>
      )}
      {rows.some(r => r.sum == null) && <p className="text-[11px] text-slate-500">"?" = this hamster's stats haven't been added yet.</p>}

    </div>
  )
}

/* ── Hamsters: cards by generation ───────────── */

function StatPills({ s }: { s: Hamster }) {
  if (s.base) return (
    <span className="flex justify-center gap-1.5">
      {STATS.map(k => <span key={k} className="px-2 py-0.5 rounded-full bg-[#2a3b58] text-xs font-semibold text-white"><StatIcon k={k} size={15} /> {s.base![k]}</span>)}
    </span>
  )
  const b = baseSum(s)
  return <span className="block text-center text-[11px] text-slate-400">{b != null ? `Base total ${b}` : 'Stats not added yet'}</span>
}

/**
 * The survive chance totals a hamster's Ability Builder can give, each with the builds that give it:
 * per slot either no survive build or one of the builds that changes survive chance.
 */
function surviveBuilds(sp: Hamster, level: number): { key: string; delta: number; choices: Record<number, number> }[] {
  const surviveOf = (choices: Record<number, number>) => surviveMods(sp, level, choices).fixed - surviveMods(sp, level, {}).fixed
  let combos: Record<number, number>[] = [{}]
  for (const slot of sp.builder) {
    const picks = slot.options.map((_, index) => index).filter(index => surviveOf({ [slot.slot]: index }) !== 0)
    if (!picks.length) continue
    combos = combos.flatMap(c => [c, ...picks.map(index => ({ ...c, [slot.slot]: index }))])
  }
  const byDelta = new Map<number, Record<number, number>>()
  for (const choices of combos) {
    const delta = Math.round(surviveOf(choices) * 100) / 100
    if (!byDelta.has(delta)) byDelta.set(delta, choices)
  }
  return [...byDelta].sort((a, b) => b[0] - a[0]).map(([delta, choices]) => ({ key: String(delta), delta, choices }))
}

/** when each passive ability first came to a hamster: its rank in release order (Relax Time −50% and +10% are the
 *  same ability). A hamster's passives are listed oldest ability first, so a newer one like Remote Power goes last */
const passiveRanks = new WeakMap<HamsterDb, Map<string, number>>()
const baseAbility = (code: string) => code.replace(/^negative_/, '')
function passiveFirstSeen(db: HamsterDb): Map<string, number> {
  let ranks = passiveRanks.get(db)
  if (ranks) return ranks
  ranks = new Map()
  Object.values(db.hamsters).sort(byRelease).forEach((h, i) => {
    for (const code of Object.keys(nonZeroExtras(fixedExtras(h)))) if (!ranks!.has(baseAbility(code))) ranks!.set(baseAbility(code), i)
  })
  passiveRanks.set(db, ranks)
  return ranks
}

/** a hamster's own abilities for filtering: always-on passives, Ability Builder buffs and ultimates (no debuffs) */
function abilityCodes(s: Hamster): string[] {
  const codes = new Set<string>()
  for (const [code, value] of Object.entries(nonZeroExtras(s.extras))) if (isGoodBonus(code, value) && !code.startsWith('negative_')) codes.add(code)
  for (const slot of s.builder) for (const option of slot.options) for (const effect of builderEffects(option)) {
    if (effect.code && !effect.code.startsWith('negative_')) codes.add(effect.code)
  }
  for (const ult of s.ultimates) if (ult.code) codes.add(ult.code)
  if (s.builder.length) codes.add('ability_builder')   // so "Ability Builder" hamsters can be picked out too
  return [...codes]
}
/** what an ultimate does, in a few words */
const ULT_DOES: Record<string, string> = {
  boost_mode: 'All stats become 150',
  sure_win: 'The expedition always succeeds',
  rest_relay: 'Cuts the rest time of all hamsters',
  // RollerCoin's blog: activated before an expedition; rewards, XP, survival chance and rest time stay the same
  fast_track: 'Shortens the next expedition (rewards and XP unchanged)',
  // RollerCoin's blog (Lady Minerra): activated for an expedition; which rewards and how much RLT depend on the chests
  loot_conversion: 'Turns expedition\'s rewards into RLT',
  // RollerCoin's blog (Davy Coins): after a successful expedition, each reward you choose has a 50% chance to be tripled
  // or lost; the hamster then skips its rest
  pirate_luck: 'After a successful expedition, each chosen reward has a 50% chance to triple or vanish; skips the rest after',
}
/** Title Case, leaving small words like "of" and "the" lowercase (but not the first word): "Skips the Rest of 3 Hamsters" */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'per', 'the', 'to', 'with'])
const titleCase = (text: string) => text.replace(/[A-Za-z][\w']*/g, (word, at: number) =>
  at > 0 && SMALL_WORDS.has(word.toLowerCase()) ? word.toLowerCase() : word[0].toUpperCase() + word.slice(1))
/** what an ultimate's effect number means, in RollerCoin's own words where there are some */
function ultEffect(u: { code: string; effect?: number; targetCount?: number }): string | null {
  // Rest Relay (Overcharged Ultimate): saved in seconds like the passive one (600 = 10 min/h)
  if (ultBase(u.code) === 'rest_relay') return u.effect ? PER_HOUR.rest_relay(u.effect) : null
  const text = ultEffectText(u)
  return text ? titleCase(text) : null
}
function ultEffectText(u: { code: string; effect?: number; targetCount?: number }): string | null {
  const e = u.effect ?? 0
  switch (u.code) {
    case 'ultimate_remote_bonus': return `(Stats Sum) × ${e}%`
    case 'ultimate_remote_power': return `Miners Power × ${e}`
    case 'ultimate_rest_skipper': return `Skips the rest of ${e} hamster${e === 1 ? '' : 's'}`
    // RollerCoin's blog: "3 rewards ×3" (the next 3 chests give 3 times their reward)
    case 'chests_multiplier': return u.targetCount ? `${u.targetCount} Rewards ×${e}` : `Rewards ×${e}`
    // the blog: doubles the next expedition's rewards (XP too), makes it 1.5x as long, and skips the rest after it
    case 'high_risk_high_reward': return `Rewards ×${e}${u.targetCount ? ` · Expedition Time ×${u.targetCount}` : ''} · Skips Rest`
    case 'loot_percent': return `+${e}%`   // its name already says Extra Loot
    case 'fast_track': return `Expedition Time ${e < 0 ? '−' : '+'}${Math.abs(e)}%`
    // the blog: Tier I converts 2 rewards, II 3, III 5 (the RLT each gives depends on the chest)
    case 'loot_conversion': return u.targetCount ? `Converts ${u.targetCount} reward${u.targetCount === 1 ? '' : 's'} into RLT` : null
    // the blog: +1 stat point per successful expedition, and no rest after it
    case 'smart_study': return `${e ? `+${e} stat point${e === 1 ? '' : 's'} · ` : ''}Skips Rest`
    case 'sure_win': case 'boost_mode': case 'pirate_luck': return null
    default:
      // a chest it gives (common_parts_chest, speed_ups_chest…): "+1", like the passive chests
      // (a single one needs no number)
      if (/_chest$/.test(u.code)) return e > 1 ? `+${e}` : null
      return e > 1 ? `×${e}` : null
  }
}
/** the charge an ultimate needs: the charging points icon and the number */
function Charge({ energy, size = 14 }: { energy: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" title={`${energy} charging points`}>
      <HamIcon name="charging_points" size={size} />{energy}
    </span>
  )
}
const TIER = ['I', 'II', 'III', 'IV', 'V']
/** a hamster's ultimates, one entry per ability with its tiers (RollerCoin's Tier I / II / III) */
function groupUltimates<T extends { code: string }>(ultimates: T[]): { code: string; tiers: T[] }[] {
  const groups: { code: string; tiers: T[] }[] = []
  for (const u of ultimates) {
    const group = groups.find(g => g.code === u.code)
    if (group) group.tiers.push(u); else groups.push({ code: u.code, tiers: [u] })
  }
  return groups
}
const ultName = (code: string) => (ULT_LABEL[code] ?? abilityName(code)).replace(/\s*\(.*\)$/, '')
const ultDoes = (code: string) => {
  const text = ULT_DOES[ultBase(code)] ?? (ULT_LABEL[code] ?? '').match(/\((.*)\)$/)?.[1]
  return text ? titleCase(text) : null
}
/** an ability's name with each word capitalised ("Remote Power", "Rest Speed-Up Chest", "Extra XP") */
const abilityName = (code: string) => {
  const name = (BONUS_LABEL[code] ?? ULT_LABEL[code] ?? code.replace(/^ultimate_/, '').replace(/_/g, ' ')).replace(/\s*\(.*\)$/, '').toLowerCase()
  return name.replace(/(^|[\s-])([a-z])/g, (_, gap: string, letter: string) => gap + letter.toUpperCase())
    .replace(/\b(xp|rlt)\b/gi, m => m.toUpperCase())
}


function CheckPill({ on, onClick, children, title, className = '' }: { on: boolean; onClick: () => void; children: ReactNode; title?: string; className?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} title={title}
      className={`inline-flex items-center gap-1.5 text-xs transition ${on ? 'text-white' : 'text-slate-400 hover:text-white'} ${className}`}>
      <span className={`grid place-items-center h-3.5 w-3.5 shrink-0 rounded-[4px] border ${on ? 'bg-purple-500 border-purple-400' : 'border-slate-500'}`}>
        {on && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
      </span>
      {children}
    </button>
  )
}
const toggled = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }

/** the hamster list with its search, sort and filters; `picked` marks hamsters already chosen (the compare picker) */
function HamsterGrid({ db, owned, onOpen, picked, chosen }: {
  db: HamsterDb; owned: Set<string>; onOpen: (id: string) => void
  /** already being compared (can't be picked again) */
  picked?: Set<string>
  /** ticked in the picker, to add together */
  chosen?: Set<string>
}) {
  const all = Object.values(db.hamsters)
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'oldest' | 'newest' | 'name'>('oldest')
  const [showFilters, setShowFilters] = useState(false)
  const [gens, setGens] = useState<Set<number>>(new Set())
  const [sets, setSets] = useState<Set<string>>(new Set())
  const [abilities, setAbilities] = useState<Set<string>>(new Set())
  // abilities: show hamsters with any one of the ticked ones, or only those with all of them
  const [matchAll, setMatchAll] = useState(false)
  const anyFilter = gens.size > 0 || sets.size > 0 || abilities.size > 0
  const filterRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!showFilters) return
    const close = (e: MouseEvent) => { if (!filterRef.current?.contains(e.target as Node)) setShowFilters(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [showFilters])

  // every ability some hamster has (passive, build or ultimate), by name; the same name is one filter
  const abilityList = useMemo(() => {
    const byName = new Map<string, Set<string>>()
    for (const s of all) for (const code of abilityCodes(s)) {
      const name = abilityName(code)
      byName.set(name, (byName.get(name) ?? new Set()).add(code))
    }
    return [...byName].sort((a, b) => a[0].localeCompare(b[0])).map(([name, codes]) => ({ name, codes: [...codes] }))
  }, [db]) // eslint-disable-line react-hooks/exhaustive-deps
  const codesFor = (name: string) => abilityList.find(a => a.name === name)?.codes ?? []

  const q = query.trim().toLowerCase()
  const shown = all.filter(s => (!q || s.name.toLowerCase().includes(q))
    && (!gens.size || (s.gen != null && gens.has(s.gen)))
    && (!sets.size || (s.setId != null && sets.has(s.setId)))
    // abilities: a hamster with any one of the ticked abilities is shown (with All: only one that has every one of them)
    && (!abilities.size || [...abilities][matchAll ? 'every' : 'some'](name => codesFor(name).some(code => abilityCodes(s).includes(code)))))
  const order = (a: Hamster, b: Hamster) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'newest' ? byRelease(b, a) : byRelease(a, b))
  const groups: [number | null, Hamster[]][] = [1, 2, 3, null].map(g => [g, shown.filter(s => s.gen === g).sort(order)] as [number | null, Hamster[]]).filter(([, l]) => l.length)
  const label = 'text-[11px] font-bold uppercase tracking-wider text-slate-400'
  const clearFilters = () => { setGens(new Set()); setSets(new Set()); setAbilities(new Set()) }

  return (
    <div className="space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[150px] flex-1 sm:w-72 sm:flex-none">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 pointer-events-none" />
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search hamsters" aria-label="Search hamsters"
              className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-10 pr-9 py-2.5 focus:outline-none focus:border-purple-500 placeholder:text-slate-500" />
            {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>}
          </div>
          <label className="relative ml-auto flex items-center">
            <ArrowUpDown className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
            <select value={sort} onChange={e => setSort(e.target.value as typeof sort)} title="Sort"
              className="h-10 bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-8 pr-2 focus:outline-none focus:border-purple-500">
              <option value="oldest" className="bg-tint-1a1328">Oldest</option>
              <option value="newest" className="bg-tint-1a1328">Newest</option>
              <option value="name" className="bg-tint-1a1328">Name</option>
            </select>
          </label>
          <div ref={filterRef} className="relative">
            <button type="button" onClick={() => setShowFilters(v => !v)} title="Filters" aria-label="Filters" aria-expanded={showFilters}
              className={`relative h-10 w-10 grid place-items-center rounded-xl border transition ${showFilters || anyFilter ? 'bg-slate-700 border-slate-600 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
              <Filter className="h-4 w-4" />
              {anyFilter && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-purple-400" />}
            </button>
            {showFilters && (
              // never taller than most of the screen: the rest scrolls inside it
              <div className="absolute right-0 top-full z-30 mt-2 max-h-[70vh] w-[min(640px,calc(100vw-3rem))] overflow-y-auto rounded-xl border border-slate-700 bg-tint-1a1328 p-4 shadow-2xl space-y-4">
                <div className="flex flex-wrap items-start gap-x-10 gap-y-4 pr-6">
                  <div className="flex flex-col gap-1.5">
                    <span className={label}>Generation</span>
                    <div className="flex h-7 items-center gap-3.5 whitespace-nowrap">
                      {[1, 2, 3].map(g => <CheckPill key={g} on={gens.has(g)} onClick={() => setGens(v => toggled(v, g))}>{['', '1st', '2nd', '3rd'][g]}</CheckPill>)}
                    </div>
                  </div>
                  {db.sets.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      <span className={label}>Set</span>
                      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2">
                        {db.sets.map(st => <CheckPill key={st.id} on={sets.has(st.id)} onClick={() => setSets(v => toggled(v, st.id))}>{st.name.replace(/\s+Set$/i, '')}</CheckPill>)}
                      </div>
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <span className={label}>Abilities</span>
                    {/* any of the ticked abilities, or all of them */}
                    <div role="radiogroup" aria-label="Match" className="flex overflow-hidden rounded-lg border border-slate-700 text-[11px] font-semibold">
                      {([[false, 'Any'], [true, 'All']] as const).map(([v, text]) => (
                        <button key={text} type="button" role="radio" aria-checked={matchAll === v} onClick={() => setMatchAll(v)}
                          title={v ? 'Only hamsters that have every ticked ability' : 'Hamsters that have any of the ticked abilities'}
                          className={`px-2.5 py-0.5 transition ${matchAll === v ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'}`}>{text}</button>
                      ))}
                    </div>
                  </div>
                  {/* neat columns: two on a phone (a long name is cut short, its full name on hover), as many as fit when
                      wider (one per row made a long list, wrapping them made a ragged one) */}
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 sm:[grid-template-columns:repeat(auto-fill,minmax(175px,1fr))]">
                    {abilityList.map(({ name, codes }) => (
                      <CheckPill key={name} on={abilities.has(name)} onClick={() => setAbilities(v => toggled(v, name))} title={name} className="min-w-0 text-left">
                        <span className="shrink-0"><HamIcon name={codes[0]} size={16} /></span><span className="min-w-0 truncate">{name}</span>
                      </CheckPill>
                    ))}
                  </div>
                </div>
                {/* clear all: an eraser in the top-right corner, only while some filter is on */}
                {anyFilter && (
                  <button type="button" onClick={clearFilters} title="Clear all filters" aria-label="Clear all filters"
                    className="absolute right-2 top-2 p-1.5 text-slate-400 transition hover:text-red-300">
                    <Eraser className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {groups.length === 0 && <p className="py-10 text-center text-sm text-slate-400">No hamster matches{q ? ` "${query}"` : ''}{anyFilter ? ' with these filters' : ''}.</p>}
      {groups.map(([g, list]) => (
        <section key={String(g)} className="space-y-3">
          {/* a centred divider: lines fade in from both sides toward the generation and its count */}
          <div className="flex items-center gap-3">
            <span className="h-[3px] flex-1 bg-gradient-to-l from-purple-400/60 to-transparent" />
            <h3 className="font-display text-base font-bold uppercase tracking-[0.15em] text-purple-200">{g ? GEN_NAME[g] : 'Generation not known yet'}</h3>
            <span className="text-xs text-slate-500">{list.length}</span>
            <span className="h-[3px] flex-1 bg-gradient-to-r from-purple-400/60 to-transparent" />
          </div>
          <div className="grid gap-3.5" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(208px, 1fr))' }}>
            {list.map(s => (
              <button key={s.id} type="button" onClick={() => onOpen(s.id)} disabled={picked?.has(s.id)}
                className={`relative text-left rounded-2xl border bg-[#1b2a44] p-2.5 transition ${picked?.has(s.id) ? 'border-slate-600 opacity-50 cursor-default' : chosen?.has(s.id) ? 'border-purple-400 ring-2 ring-purple-400/60' : 'border-slate-600/70 hover:border-purple-400/80'}`}>
                {picked?.has(s.id) && (
                  <span className="absolute right-4 top-4 z-10 inline-flex items-center gap-1 rounded-full bg-slate-600 px-2 py-0.5 text-[10px] font-semibold text-white"><Check className="h-3 w-3" />Comparing</span>
                )}
                {chosen && !picked?.has(s.id) && (
                  <span className={`absolute right-4 top-4 z-10 grid h-6 w-6 place-items-center rounded-md border-2 ${chosen.has(s.id) ? 'border-purple-400 bg-purple-500' : 'border-white/70 bg-black/40'}`}>
                    {chosen.has(s.id) && <Check className="h-4 w-4 text-white" strokeWidth={3} />}
                  </span>
                )}
                <div className="h-36 rounded-xl bg-cover bg-center flex items-end justify-center overflow-hidden"
                  style={backgroundOf(s) ? { backgroundImage: `url("${rcImg(backgroundOf(s)!)}")`, imageRendering: 'pixelated' } : { background: '#22334f' }}>
                  {s.image && <img src={rcImg(s.image)} alt="" className="h-24 w-24 object-contain mb-1" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
                </div>
                <div className="mt-2.5 rounded-xl bg-[#16233a] px-2 py-2.5 space-y-2">
                  <p className="text-center font-display font-bold uppercase tracking-wide text-white text-[15px]">
                    {s.name}{owned.has(s.id) && <span className="ml-1 text-[9px] align-middle px-1 rounded bg-green-500/25 text-green-200">yours</span>}
                  </p>
                  <StatPills s={s} />
                </div>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

/* ── Hamster details ── */

/** an expedition's road layout (RollerCoin's Tiled map, through /api/rollercoin/map-layout) */
interface MapLayout { width: number; height: number; tile: number; columns: number; image: string; layers: number[][] }
const layoutCache = new Map<string, Promise<MapLayout | null>>()
function loadLayout(id: string): Promise<MapLayout | null> {
  if (!layoutCache.has(id)) {
    layoutCache.set(id, fetch(`/api/rollercoin/map-layout?id=${encodeURIComponent(id)}`)
      .then(r => (r.ok ? r.json() : null)).catch(() => null))
  }
  return layoutCache.get(id)!
}
const loadImage = (src: string) => new Promise<HTMLImageElement | null>(resolve => {
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => resolve(null)
  img.src = rcImg(src)
})

/** the game's scene size: 992 × 320, the road drawn from 32 px tiles */
const SCENE_W = 992, SCENE_H = 320
/** where the hamster stands across the scene (share of its width), and how big its sprite frame is drawn */
const HAMSTER_X = 0.42, HAMSTER_FRAME = 256
/** how fast the camera moves along the road while the hamster walks (px a second, in the scene's 320 px height);
 *  measured on RollerCoin's own expedition screen: road ≈ 120 px/s, the scenery behind it about half that */
const WALK_SPEED = 135

/** the poses you can pick; jumping (when the ground changes) and tapping (click the scene) happen by themselves */
type Pose = 'walk' | 'take_chest' | 'sleep' | 'win_loop'
const POSES: { id: Pose; label: string }[] = [
  { id: 'walk', label: 'Walk' }, { id: 'take_chest', label: 'Take Chest' }, { id: 'sleep', label: 'Sleep' }, { id: 'win_loop', label: 'Win' },
]
/** what the hamster is doing right now; the sprite ones are strips of square frames in the skin's sprite/ folder
 *  (frame count = width ÷ height, 10 frames a second), idle and sleep are animated PNGs beside its idle.png */
type Action = 'walk' | 'jump' | 'tap_reaction' | 'take_chest' | 'go_sleep' | 'sleep' | 'win_loop' | 'idle'
const SPRITE_ACTIONS: Action[] = ['walk', 'jump', 'tap_reaction', 'take_chest', 'go_sleep', 'win_loop']
const actionUrl = (idle: string, action: Action) =>
  idle.replace(/\/idle\.png(\?.*)?$/, SPRITE_ACTIONS.includes(action) ? `/sprite/${action}.png` : `/${action}.png`)
const FRAME_MS = 80
/** a jump is quick: its frames (and the hop with them) go faster than the rest */
const frameMsFor = (a: Action) => (a === 'jump' ? 50 : FRAME_MS)
/** asleep: the last third of going to sleep (lying down) plays round and round, slowly */
const SLEEP_LOOP_SHARE = 1 / 3, SLEEP_FRAME_MS = 180
const CHEST_IMAGE = rcImg('https://rollercoin.com/static/img/expedition/chest.png')

/** a sprite strip, looping or played once (then it holds its last frame) */
function SpriteStrip({ url, frames, loop, frameMs = FRAME_MS, from = 0 }: { url: string; frames: number; loop: boolean; frameMs?: number; from?: number }) {
  // plays frames `from`…last (frame k sits at k ÷ (frames − 1) of the strip)
  const count = frames - from
  const start = frames > 1 ? (from / (frames - 1)) * 100 : 0
  const name = `rt-sprite-${frames}-${from}`
  return (
    <div className="h-full w-full" style={{
      backgroundImage: `url("${url}")`, backgroundSize: `${frames * 100}% 100%`, backgroundRepeat: 'no-repeat', imageRendering: 'pixelated',
      animation: `${name} ${count * frameMs / 1000}s steps(${count}, jump-none) ${loop ? 'infinite' : '1'} forwards`,
    }}>
      <style>{`@keyframes ${name} { from { background-position-x: ${start}% } to { background-position-x: 100% } }`}</style>
    </div>
  )
}

/**
 * The map like RollerCoin's expedition screen: its sky and scenery (layer0/layer1, drawn the scene's height and
 * repeated), then the road built from its tile sheet with RollerCoin's own layout (back layer, then front layer).
 * Walking, the camera moves along the road (round and round) and the hamster jumps when the ground changes;
 * Take Chest puts a chest on the next flat ground ahead for it to pick up; clicking the scene makes it react.
 * If the layout can't be loaded, RollerCoin's finished picture of the map (background.png) is shown instead.
 */
function MapScene({ expedition, idle, pose, chance, className = '' }: { expedition: Expedition | null; idle: string | null; pose: Pose; chance?: number | null; className?: string }) {
  // the box's size: the scene fills it (like a cover picture) and is cropped around the hamster, the way the game's phone version shows it
  const box = useRef<HTMLDivElement>(null)
  const [boxSize, setBoxSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setBoxSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el); setBoxSize({ w: el.clientWidth, h: el.clientHeight })
    return () => ro.disconnect()
  }, [])
  const zoom = boxSize.w && boxSize.h ? Math.max(boxSize.h / SCENE_H, boxSize.w / SCENE_W) : 0
  const stageW = SCENE_W * zoom, stageH = SCENE_H * zoom
  // the hamster in the middle, without running past either end of the scene
  const stageLeft = Math.min(0, Math.max(boxSize.w - stageW, boxSize.w / 2 - HAMSTER_X * stageW))
  const folder = expedition?.image?.replace(/\/preview\.png.*$/, '/') ?? null
  const id = folder?.match(/expeditions\/([0-9a-f]{24})\//i)?.[1] ?? null
  const canvas = useRef<HTMLCanvasElement>(null)
  const hamsterEl = useRef<HTMLDivElement>(null)
  const chestEl = useRef<HTMLImageElement>(null)
  const [state, setState] = useState<'loading' | 'drawn' | 'fallback'>('loading')
  const scene = useRef<{ sky: HTMLImageElement | null; scenery: HTMLImageElement | null; road: HTMLCanvasElement; front: number[]; cols: number; rows: number; tile: number } | null>(null)

  // how many frames each of this skin's sprites has
  const [frames, setFrames] = useState<Partial<Record<Action, number>>>({})
  useEffect(() => {
    if (!idle) return
    let off = false
    setFrames({})
    Promise.all(SPRITE_ACTIONS.map(async a => {
      const img = await loadImage(actionUrl(idle, a))
      return [a, img ? Math.max(1, Math.round(img.naturalWidth / img.naturalHeight)) : 0] as const
    })).then(list => { if (!off) setFrames(Object.fromEntries(list.filter(([, n]) => n > 0))) })
    return () => { off = true }
  }, [idle])
  const playMs = (a: Action) => (frames[a] ?? 8) * frameMsFor(a)

  // what's playing: [action, a counter so the same one-shot can play again]
  const [action, setAction] = useState<[Action, number]>(['walk', 0])
  const play = (a: Action) => setAction(([, n]) => [a, n + 1])
  // the moving parts, kept out of React so they can change every frame
  const sim = useRef({ camera: 0, y: 0.3, jump: null as null | { from: number; to: number; start: number; ms: number }, chest: null as number | null, busyUntil: 0, base: 'walk' as Action })

  /** the ground (share of the height, from the bottom) at a spot along the road: the highest tile of the front layer */
  const groundAt = (worldX: number) => {
    const sc = scene.current
    if (!sc) return 0.25
    const col = ((Math.floor(worldX / sc.tile) % sc.cols) + sc.cols) % sc.cols
    let row = 0
    while (row < sc.rows && !sc.front[row * sc.cols + col]) row++
    return row < sc.rows ? (sc.rows - row) * sc.tile / SCENE_H : 0.25
  }
  /** a chest on the next flat ground ahead: the first one walks a little way, later ones come in from the right edge */
  const placeChest = () => {
    const sc = scene.current
    if (!sc) return
    const first = sim.current.chest == null && actionRef.current !== 'take_chest'
    const from = Math.floor((sim.current.camera + (first ? SCENE_W * HAMSTER_X + 6 * sc.tile : SCENE_W)) / sc.tile) + 1
    for (let c = from; c < from + sc.cols; c++) {
      if (groundAt(c * sc.tile) === groundAt((c + 1) * sc.tile)) { sim.current.chest = (c + 1) * sc.tile; return }
    }
    sim.current.chest = (from + 2) * sc.tile
  }

  // the pose picked: what plays, and whether the camera moves
  useEffect(() => {
    const now = performance.now()
    sim.current.jump = null
    sim.current.chest = null
    if (pose === 'sleep') {
      // goes to sleep once, then sleeps until another pose is picked
      sim.current.base = 'sleep'
      sim.current.busyUntil = now + playMs('go_sleep')
      play('go_sleep')
    } else {
      sim.current.base = pose === 'take_chest' ? 'walk' : pose
      sim.current.busyUntil = 0
      if (pose === 'take_chest') placeChest()
      play(sim.current.base)
    }
  }, [pose, state]) // eslint-disable-line react-hooks/exhaustive-deps

  /** draw the scene with the camera `x` px along the road; the sky and scenery move slower, for depth */
  const draw = () => {
    const sc = scene.current, ctx = canvas.current?.getContext('2d')
    if (!sc || !ctx) return
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, SCENE_W, SCENE_H)
    const x = sim.current.camera
    for (const [img, speed] of [[sc.sky, 0.25], [sc.scenery, 0.5]] as const) {
      if (!img) continue
      const w = Math.round(img.naturalWidth * SCENE_H / img.naturalHeight)
      const shift = Math.floor(x * speed) % w
      for (let dx = -shift; dx < SCENE_W; dx += w) ctx.drawImage(img, dx, 0, w, SCENE_H)
    }
    // the road wraps: past its end, its start follows straight on
    const L = sc.road.width, rx = Math.floor(x) % L
    const first = Math.min(SCENE_W, L - rx)
    ctx.drawImage(sc.road, rx, 0, first, SCENE_H, 0, 0, first, SCENE_H)
    for (let dx = first; dx < SCENE_W; dx += L) ctx.drawImage(sc.road, 0, 0, Math.min(L, SCENE_W - dx), SCENE_H, dx, 0, Math.min(L, SCENE_W - dx), SCENE_H)
  }

  // load the map: its layout, sky, scenery and tile sheet; the road is built once at its full length
  useEffect(() => {
    let off = false
    setState('loading')
    scene.current = null
    sim.current.camera = 0
    if (!folder || !id) { setState('fallback'); return }
    ; (async () => {
      const layout = await loadLayout(id)
      if (off) return
      if (!layout?.layers.length) { setState('fallback'); return }
      const [sky, scenery, sheet] = await Promise.all([loadImage(`${folder}layer0.png`), loadImage(`${folder}layer1.png`), loadImage(`${folder}${layout.image}`)])
      if (off) return
      if (!sheet) { setState('fallback'); return }
      const t = layout.tile
      const road = document.createElement('canvas')
      road.width = layout.width * t
      road.height = SCENE_H
      const rc = road.getContext('2d')!
      rc.imageSmoothingEnabled = false
      const top = SCENE_H - layout.height * t
      for (const cells of layout.layers) {
        for (let row = 0; row < layout.height; row++) {
          for (let col = 0; col < layout.width; col++) {
            const gid = cells[row * layout.width + col]
            if (!gid) continue
            const i = gid - 1
            rc.drawImage(sheet, (i % layout.columns) * t, Math.floor(i / layout.columns) * t, t, t, col * t, top + row * t, t, t)
          }
        }
      }
      scene.current = { sky, scenery, road, front: layout.layers[layout.layers.length - 1], cols: layout.width, rows: layout.height, tile: t }
      sim.current.y = groundAt(SCENE_W * HAMSTER_X)
      draw()
      setState('drawn')
    })()
    return () => { off = true }
  }, [folder, id]) // eslint-disable-line react-hooks/exhaustive-deps

  // every frame: move the camera while walking, jump at steps, reach the chest, end one-shot animations
  const actionRef = useRef(action[0])
  actionRef.current = action[0]
  useEffect(() => {
    if (state !== 'drawn') return
    let raf = 0, last = performance.now()
    const tick = (now: number) => {
      const m = sim.current, dt = now - last
      last = now
      // a one-shot animation finished: back to what the pose does
      if (m.busyUntil && now >= m.busyUntil && !(m.jump && actionRef.current === 'jump')) {
        m.busyUntil = 0
        if (actionRef.current === 'take_chest') { m.chest = null; placeChest() }
        play(m.base)
      }
      const walking = m.base === 'walk' && (actionRef.current === 'walk' || actionRef.current === 'jump' || actionRef.current === 'tap_reaction')
      if (walking) {
        m.camera += dt * WALK_SPEED / 1000
        draw()
        const x = m.camera + SCENE_W * HAMSTER_X
        // reached the chest: stop and pick it up
        if (m.chest != null && x >= m.chest - 18 && !m.jump && actionRef.current !== 'tap_reaction') {
          m.busyUntil = now + playMs('take_chest')
          play('take_chest')
        } else {
          // the ground changes just ahead: take off early enough to land as it gets there
          const lead = WALK_SPEED * playMs('jump') / 1000 * 0.35
          const target = groundAt(x + lead)
          if (!m.jump && Math.abs(target - m.y) > 0.001) {
            m.jump = { from: m.y, to: target, start: now, ms: playMs('jump') }
            if (actionRef.current !== 'tap_reaction') play('jump')
          }
        }
      }
      if (m.jump) {
        const p = Math.min(1, (now - m.jump.start) / m.jump.ms)
        // along a small arc, a little higher than the higher end
        m.y = m.jump.from + (m.jump.to - m.jump.from) * p + 4 * 0.08 * p * (1 - p)
        if (p >= 1) { m.y = m.jump.to; m.jump = null; if (m.base === 'walk' && actionRef.current === 'jump') play('walk') }
      }
      if (hamsterEl.current) hamsterEl.current.style.bottom = `${m.y * 100}%`
      if (chestEl.current) {
        const c = m.chest
        chestEl.current.style.display = c == null || actionRef.current === 'take_chest' && now > m.busyUntil - playMs('take_chest') / 2 ? 'none' : ''
        if (c != null) {
          chestEl.current.style.left = `${((c - m.camera) / SCENE_W) * 100}%`
          chestEl.current.style.bottom = `${groundAt(c) * 100}%`
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [state, frames]) // eslint-disable-line react-hooks/exhaustive-deps

  /** click the scene: the hamster reacts, then carries on */
  const tap = () => {
    const m = sim.current
    if (!idle || !frames.tap_reaction || actionRef.current === 'take_chest' || actionRef.current === 'go_sleep') return
    m.busyUntil = performance.now() + playMs('tap_reaction')
    play('tap_reaction')
  }

  const [now, key] = action
  const sprite = SPRITE_ACTIONS.includes(now)
  const once = now === 'jump' || now === 'tap_reaction' || now === 'take_chest' || now === 'go_sleep'
  const fallback = state === 'fallback'
  return (
    <div ref={box} onClick={tap} title="Click to make it react"
      className={`relative w-full cursor-pointer select-none overflow-hidden rounded-xl bg-[#22334f] ${className}`}>
      <div className="absolute bottom-0" style={{ left: stageLeft, width: stageW, height: stageH, visibility: zoom ? 'visible' : 'hidden' }}>
      <canvas ref={canvas} width={SCENE_W} height={SCENE_H} className={`absolute inset-0 h-full w-full ${fallback ? 'hidden' : ''}`} style={{ imageRendering: 'pixelated' }} />
      {fallback && folder && (
        <div aria-hidden className="absolute inset-0"
          style={{ backgroundImage: `url("${rcImg(`${folder}background.png`)}")`, backgroundSize: 'cover', backgroundPosition: 'center bottom', imageRendering: 'pixelated', filter: 'brightness(1.5) saturate(1.1)' }} />
      )}
      {/* the chest to pick up (Take Chest) */}
      <img ref={chestEl} src={CHEST_IMAGE} alt="" draggable={false} className="absolute -translate-x-1/2" style={{ display: 'none', height: `${64 / SCENE_H * 100}%`, imageRendering: 'pixelated' }} />
      {state !== 'loading' && idle && (
        // the hamster at the game's size (its 128 px frame drawn twice as big), standing on the ground
        <div ref={hamsterEl} className="absolute -translate-x-1/2" style={{ left: `${HAMSTER_X * 100}%`, bottom: `${(fallback ? 0.25 : sim.current.y) * 100}%`, height: `${HAMSTER_FRAME / SCENE_H * 100}%`, aspectRatio: '1 / 1' }}>
          {now === 'sleep' && frames.go_sleep
            // asleep: the end of going to sleep, lying down, round and round (not every skin has a separate sleep picture)
            ? <SpriteStrip url={rcImg(actionUrl(idle, 'go_sleep'))} frames={frames.go_sleep} loop from={Math.max(0, Math.round(frames.go_sleep * (1 - SLEEP_LOOP_SHARE)))} frameMs={SLEEP_FRAME_MS} />
            : sprite
              ? (frames[now] ? <SpriteStrip key={`${now}-${key}`} url={rcImg(actionUrl(idle, now))} frames={frames[now]!} loop={!once} frameMs={frameMsFor(now)} /> : null)
              : <img src={rcImg(actionUrl(idle, now))} alt="" className="h-full w-full object-contain" style={{ imageRendering: 'pixelated' }} draggable={false} />}
        </div>
      )}
      </div>
      {expedition && (
        <div className={`absolute right-3 rounded-lg bg-black/55 px-2.5 py-1 text-right backdrop-blur-sm ${boxSize.w && boxSize.w < 520 ? 'bottom-3' : 'top-3'}`}>
          <p className="font-display text-xs font-bold uppercase tracking-wide text-white">{expedition.name}</p>
          {chance != null && <p className={`text-sm font-bold tabular-nums ${chanceCls(chance)}`}>{pct(chance)} <span className="text-[10px] font-normal text-slate-300">survive</span></p>}
        </div>
      )}
    </div>
  )
}

/** a stat bar you can drag: base part purple, added points pink, a handle at the end */
function StatSlider({ base, value, max, onChange }: { base: number; value: number; max: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const pick = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const v = Math.round(((clientX - r.left) / r.width) * STAT_MAX)
    onChange(Math.max(base, Math.min(max, v)))
  }
  return (
    <div ref={ref} className="relative flex-1 h-5 cursor-pointer touch-none select-none"
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e.clientX) }}
      onPointerMove={e => { if (e.buttons === 1) pick(e.clientX) }}>
      <div className="absolute inset-x-0 top-1/2 h-2.5 -translate-y-1/2 rounded-full bg-white/10 overflow-hidden">
        <div className="absolute inset-y-0 left-0 bg-purple-500/90" style={{ width: `${(base / STAT_MAX) * 100}%` }} />
        <div className="absolute inset-y-0 bg-fuchsia-300/80" style={{ left: `${(base / STAT_MAX) * 100}%`, width: `${((value - base) / STAT_MAX) * 100}%` }} />
        {/* how far it can go with the points left */}
        <div className="absolute inset-y-0 bg-white/10" style={{ left: `${(value / STAT_MAX) * 100}%`, width: `${((max - value) / STAT_MAX) * 100}%` }} />
      </div>
      <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-fuchsia-400 shadow"
        style={{ left: `${(value / STAT_MAX) * 100}%` }} />
    </div>
  )
}

function HamsterDetail({ db, s, owned, onBack, onOpen }: { db: HamsterDb; s: Hamster; owned: Set<string>; onBack: () => void; onOpen: (id: string) => void }) {
  const [topRow, topW] = useElementWidth<HTMLDivElement>()
  const set = db.sets.find(x => x.id === s.setId) ?? null
  const b = baseSum(s)
  // the level is shared with the Expeditions table, so both show the same survive chance
  const [level, setLevelState] = useState(() => readJson<Record<string, number>>(LS_LEVELS, {})[s.id] ?? s.baseLevel)
  const setLevel = (lv: number) => {
    setLevelState(lv)
    writeJson(LS_LEVELS, { ...readJson<Record<string, number>>(LS_LEVELS, {}), [s.id]: lv })
  }
  const [skinLevel, setSkinLevel] = useState<number | null>(null)
  // the skin follows the level (the highest one unlocked), unless switched off
  const [pose, setPose] = useState<Pose>('walk')
  const [setOpen, setSetOpen] = useState(false)
  const setRef = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!setOpen) return
    const close = (e: MouseEvent) => { if (!setRef.current?.contains(e.target as Node)) setSetOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [setOpen])
  const [mapId, setMapId] = useState<string | null>(db.expeditions[0]?.id ?? null)
  const map = db.expeditions.find(e => e.id === mapId) ?? db.expeditions[0] ?? null
  // oldest ability first (by when it first came to any hamster); the same age keeps RollerCoin's order
  const firstSeen = passiveFirstSeen(db)
  const passives = Object.entries(nonZeroExtras(fixedExtras(s)))
    .map((entry, i) => ({ entry, i, rank: firstSeen.get(baseAbility(entry[0])) ?? Infinity }))
    .sort((a, b) => a.rank - b.rank || a.i - b.i).map(x => x.entry)

  // Smart Study points: shared with the Expeditions table
  const [extraStats, setExtraStats] = useState<Record<string, number>>(() => readJson(LS_EXTRA_STATS, {}))
  const smart = hasSmartStudy(s) ? extraStats[s.id] ?? 0 : 0
  const setSmart = (points: number) => {
    const next = { ...extraStats, [s.id]: points }
    if (!points) delete next[s.id]
    setExtraStats(next); writeJson(LS_EXTRA_STATS, next)
  }

  // stat points: one per level after its starting level, plus Smart Study. Like in RollerCoin, you place them
  // yourself: none are spent until you move a stat (only the Expeditions table assumes they're all used)
  const points = Math.max(0, level - s.baseLevel) + smart
  const [manual, setManual] = useState<Stats>({ health: 0, strength: 0, luck: 0 })
  const alloc: Stats | null = (() => {
    if (!s.base) return null
    // keep a hand-made spread inside the stat caps and the points there are (trimmed from the last stat first)
    const a: Stats = { ...manual }
    for (const k of STATS) a[k] = Math.max(0, Math.min(a[k], STAT_MAX - s.base[k]))
    let over = STATS.reduce((sum, k) => sum + a[k], 0) - points
    for (const k of [...STATS].reverse()) { if (over <= 0) break; const cut = Math.min(a[k], over); a[k] -= cut; over -= cut }
    return a
  })()
  const spent = alloc ? STATS.reduce((sum, k) => sum + alloc[k], 0) : 0
  const left = alloc ? points - spent : 0
  const step = (k: StatKey, by: number) => {
    if (!alloc || !s.base) return
    const next = { ...alloc, [k]: alloc[k] + by }
    if (next[k] < 0 || s.base[k] + next[k] > STAT_MAX || (by > 0 && left <= 0)) return
    setManual(next)
  }
  /** drag a stat to a value: it can take the points left, up to 150 */
  const setStat = (k: StatKey, value: number) => {
    if (!alloc || !s.base) return
    const added = Math.max(0, Math.min(value - s.base[k], alloc[k] + left, STAT_MAX - s.base[k]))
    if (added !== alloc[k]) setManual({ ...alloc, [k]: added })
  }
  const total = s.base && alloc ? STATS.reduce((sum, k) => sum + s.base![k] + alloc[k], 0) : b == null ? null : Math.min(STAT_MAX * 3, b + points)

  // the build, set and Boost Mode picked for this hamster in Expeditions
  const [toggle, setToggle] = useState<Partial<Toggle>>(() => readJson<Record<string, Partial<Toggle>>>(LS_TOGGLES, {})[s.id] ?? {})
  const patchToggle = (patch: Partial<Toggle>) => {
    const all = readJson<Record<string, Partial<Toggle>>>(LS_TOGGLES, {})
    const next = { choices: {}, ult: false, ...all[s.id], ...patch }
    setToggle(next); writeJson(LS_TOGGLES, { ...all, [s.id]: next })
  }
  const buildOptions = surviveBuilds(s, level)
  /** a build picked in a slot's table (the same picks as Expeditions and Compare); picking it again takes it off */
  const pickBuild = (slot: number, index: number) => {
    const choices = { ...(toggle.choices ?? {}) }
    if (choices[slot] === index) delete choices[slot]; else choices[slot] = index
    patchToggle({ choices })
  }
  const boost = survivalUltimate(s)
  const mods = surviveMods(s, level, toggle.choices ?? {})
  const ult = pickedUltimate(s, toggle)
  const setHave = set ? Math.max(1, toggle.setHave ?? (owned.has(s.id) ? setStatus(set, owned).have : 1)) : 0
  const setSurvive = set ? setBonusOf(set, setHave, 'survive_percent') : 0
  // any set: how many of it you have (survive chance and expedition time show on the maps; its other bonuses in the list)
  const setPicker = !!set && set.levels.length > 0
  const chanceOn = (e: Expedition) => (total == null ? null : surviveChance(total, e.difficulty, { survive_percent: mods.fixed, local_expert: mods.localExpert ? 1 : 0 }, setSurvive, ult).total)

  // skins below its starting level can't be had: the one it starts with counts as its starting level's
  const skins = (() => {
    // no skins saved (they couldn't be found): its picture is its only look
    const sorted = (s.skins?.length ? [...s.skins] : s.image ? [{ level: 1, image: s.image }] : []).sort((x, y) => x.level - y.level)
    const start = [...sorted].reverse().find(k => k.level <= s.baseLevel)
    const list = [...(start ? [{ ...start, level: s.baseLevel }] : []), ...sorted.filter(k => k.level > s.baseLevel)]
    // a look that doesn't change from the level before is the same skin: only its first level is listed
    const same = (x: string, y: string) => x.replace(/\?.*$/, '') === y.replace(/\?.*$/, '')
    return list.filter((k, i) => i === 0 || !same(k.image, list[i - 1].image))
  })()
  const skinAt = (lv: number) => [...skins].reverse().find(k => k.level <= lv) ?? skins[0]
  const shownSkin = (skinLevel != null && skins.find(k => k.level === skinLevel)) || skinAt(level)
  const idle = shownSkin?.image ?? s.image
  const card = 'rounded-xl bg-[#16233a] p-3'
  const title = 'text-xs font-bold uppercase tracking-wider text-slate-400'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-slate-300 hover:text-white">
          <ArrowLeft className="h-4 w-4" />Hamster list
        </button>
        {/* the previous / next hamster: by generation, then oldest to newest */}
        {(() => {
          const order = Object.values(db.hamsters).sort((x, y) => (x.gen ?? 9) - (y.gen ?? 9) || byRelease(x, y))
          const i = order.findIndex(h => h.id === s.id)
          const prev = i > 0 ? order[i - 1] : null
          const next = i >= 0 && i < order.length - 1 ? order[i + 1] : null
          const arrow = 'grid h-8 w-8 place-items-center rounded-lg border border-slate-700 text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-30 disabled:hover:border-slate-700'
          return (
            <span className="ml-auto flex items-center gap-1.5">
              <button type="button" onClick={() => prev && onOpen(prev.id)} disabled={!prev} title={prev ? `Previous: ${prev.name}` : undefined} aria-label="Previous hamster" className={arrow}>
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => next && onOpen(next.id)} disabled={!next} title={next ? `Next: ${next.name}` : undefined} aria-label="Next hamster" className={arrow}>
                <ChevronRight className="h-4 w-4" />
              </button>
            </span>
          )
        })()}
      </div>

      {/* ── the scene (about three quarters) with its looks and the maps beside it ── */}
      {/* side by side when the window is wide enough (by the window, not the screen); the scene then matches the panel's height */}
      <div ref={topRow} className="grid gap-4" style={{ gridTemplateColumns: topW >= 820 ? 'minmax(0,1.35fr) minmax(340px,1fr)' : '1fr' }}>
        <div className="min-w-0">
          <div className={`relative ${topW >= 820 ? 'h-full max-h-[560px]' : ''}`}>
            <MapScene expedition={map} idle={idle} pose={pose} chance={map ? chanceOn(map) : null}
              className={topW >= 820 ? 'h-full min-h-[340px]' : 'h-[300px]'} />
            {/* its name and details on the scene's top left (kept outside the scene so the set pop-up isn't cut off) */}
            <div className={`absolute left-3 top-3 z-10 rounded-lg bg-black/55 px-2.5 py-1 backdrop-blur-sm ${topW >= 520 ? 'max-w-[60%]' : 'max-w-[calc(100%-1.5rem)]'}`}>
              <h2 className="flex min-w-0 items-center gap-1.5 font-display text-lg font-bold uppercase leading-tight tracking-wide text-white">
                <span className="truncate">{s.name}</span>
                {s.blog && (
                  <a href={s.blog} target="_blank" rel="noopener noreferrer" title="Blog post" aria-label={`${s.name} blog post`} className="text-sky-300 hover:text-sky-200">
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </h2>
              <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-300">
                <span>{s.gen ? GEN_NAME[s.gen] : 'Generation not known yet'}</span>
            {set && (
              <>
                <span>·</span>
                {/* the set opens as a pop-up */}
                <span ref={setRef} className="relative">
                  <button type="button" onClick={() => setSetOpen(o => !o)} aria-expanded={setOpen}
                    className="inline-flex items-center gap-1 text-purple-300 hover:text-purple-200">
                    <img src={hamsterSetIcon} alt="" className="h-4 w-4" />{set.name}<ChevronDown className={`h-3.5 w-3.5 transition ${setOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {setOpen && (
                    <div className="absolute left-0 top-full z-40 mt-2 w-[min(300px,calc(100vw-3rem))] shadow-2xl">
                      <SetCard db={db} set={set} current={s.id} onOpen={id => { if (id !== s.id) { setSetOpen(false); onOpen(id) } }} />
                    </div>
                  )}
                </span>
              </>
            )}
              </p>
            </div>
          </div>
        </div>
        {/* its looks and the map */}
          <div className={`${card} space-y-3`}>
            <div className="space-y-3">
              <div className="space-y-1.5">
                <span className={title}>Skin</span>
                <div className="flex flex-wrap gap-1">
                  {skins.map(k => (
                    // the level's skin shows unless one is picked; click the picked one again to follow the level
                    <button key={k.level} type="button" onClick={() => setSkinLevel(skinLevel === k.level ? null : k.level)} title={`Skin from level ${k.level}`}
                      className={`rounded-lg bg-[#1d2d48] p-0.5 border ${shownSkin?.level === k.level ? 'border-purple-400' : 'border-transparent hover:border-slate-500'}`}>
                      <img src={rcImg(k.image)} alt="" className="mx-auto h-8 w-8 object-contain" style={{ imageRendering: 'pixelated' }} loading="lazy" />
                      <span className="block w-9 text-[9px] text-slate-400">lvl {k.level}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className={title}>Pose</span>
                <div className="flex flex-wrap gap-1.5">
                  {POSES.map(p => (
                    <button key={p.id} type="button" onClick={() => setPose(p.id)}
                      className={`rounded-lg px-3 py-1 text-xs font-semibold border transition ${pose === p.id ? 'bg-purple-500/25 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            {db.expeditions.length > 0 && (
              <div className="space-y-1.5">
                {/* the rest after a trip is the same on every map (24 h after a win, 48 h after a loss, less its
                    Relax time), so it's shown once, beside the heading; only when it isn't the usual 24h / 48h */}
                {(() => {
                  const relax = relaxOf(s, level, toggle.choices ?? {})
                    + (set ? setBonusOf(set, setHave, 'cooldown_percent') + setBonusOf(set, setHave, 'negative_cooldown_percent') : 0)
                  if (Math.abs(relax) < 1e-9) return <p className={title}>Map</p>
                  return (
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className={title}>Map</span>
                      <span className="text-[11px] text-slate-400" title="How long it rests after a trip, on any map (its Relax Time counted in)">
                        Relax Time: Win: <b className="text-slate-200">{dur(relaxSeconds(RELAX_WIN_SECONDS, relax))}</b> · Loss: <b className="text-slate-200">{dur(relaxSeconds(RELAX_LOSS_SECONDS, relax))}</b>
                      </span>
                    </p>
                  )
                })()}
          <div className="grid grid-cols-3 gap-2">
            {db.expeditions.map(e => {
              const c = chanceOn(e)
              return (
                <button key={e.id} type="button" onClick={() => setMapId(e.id)}
                  className={`relative overflow-hidden rounded-lg border text-left transition ${map?.id === e.id ? 'border-purple-400 ring-1 ring-purple-400/60' : 'border-slate-700 hover:border-slate-500'}`}>
                  <div className="h-14 bg-cover bg-center" style={e.image ? { backgroundImage: `linear-gradient(rgba(10,16,30,.35), rgba(10,16,30,.75)), url("${rcImg(e.image)}")`, imageRendering: 'pixelated' } : { background: '#1d2d48' }} />
                  {/* the name across the top (the whole width, so it shows in full) with the trip under it; the chance at the bottom right */}
                  <span className="absolute inset-x-2 top-1.5 min-w-0">
                    <span className="block truncate font-display text-[11px] font-bold uppercase leading-tight text-white drop-shadow" title={e.name}>{e.name}</span>
                    <span className="block text-[10px] leading-tight text-slate-200 drop-shadow">{dur(tripSeconds(e.seconds, { speed_percent: speedOf(s, level, toggle.choices ?? {}) }, set ? setBonusOf(set, setHave, 'speed_percent') : 0, ult))}</span>
                  </span>
                  {c != null && <span className={`absolute bottom-1.5 right-2 text-sm font-bold leading-none tabular-nums drop-shadow ${chanceCls(c)}`}>{pct(c)}</span>}
                </button>
              )
            })}
          </div>
              </div>
            )}
          </div>
      </div>

      {/* ── the stats, and the abilities beside them with room for Ability Builder builds ── */}
      <div className="grid items-start gap-4" style={{ gridTemplateColumns: topW >= 820 ? 'minmax(300px,1fr) minmax(0,2fr)' : 'minmax(0,1fr)' }}>
        <div className={`${card} flex flex-col gap-3`}>
          <div className="flex items-center gap-2">
            <span className={title}>Level</span>
            <LevelInput value={level} min={s.baseLevel} onChange={setLevel} size="sm" />
            {s.base && alloc && (
              <>
                <span className="ml-auto text-xs text-slate-400">Points left <b className={`tabular-nums ${left > 0 ? 'text-amber-200' : 'text-white'}`}>{left}</b> / {points}</span>
                <button type="button" onClick={() => setManual({ health: 0, strength: 0, luck: 0 })} title="Reset to base stats" aria-label="Reset to base stats"
                  className="p-1 text-slate-400 hover:text-white"><RotateCcw className="h-4 w-4" /></button>
              </>
            )}
          </div>
          {/* what else counts for the survive chance (the same picks as in Expeditions) */}
          {(hasSmartStudy(s) || buildOptions.length > 1 || setPicker || boost) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {hasSmartStudy(s) && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-300" title="Smart Study: stat points this hamster has gained from its ultimate">
                  <HamIcon name="smart_study" alt="Smart Study" />
                  <LevelInput value={smart} min={0} max={STAT_MAX * 3} onChange={setSmart} size="sm" label="Smart Study stat points" />
                </span>
              )}
              {buildOptions.length > 1 && (() => {
                const baseFixed = surviveMods(s, level, {}).fixed
                const picked = buildOptions.find(o => o.delta === mods.fixed - baseFixed) ?? buildOptions.find(o => o.delta === 0) ?? buildOptions[0]
                return (
                  <IconSelect value={picked.key} title="Survive chance: pick the Ability Builder build"
                    onChange={key => {
                      // only the slots that change survive chance: picks in the other slots stay
                      const surviveSlots = new Set(buildOptions.flatMap(o => Object.keys(o.choices).map(Number)))
                      const kept = Object.fromEntries(Object.entries(toggle.choices ?? {}).filter(([k]) => !surviveSlots.has(Number(k))))
                      patchToggle({ choices: { ...kept, ...(buildOptions.find(o => o.key === key)?.choices ?? {}) } })
                    }}
                    className="bg-slate-700/80 text-purple-100"
                    options={buildOptions.map(o => ({
                      value: o.key,
                      label: <>
                        <HamIcon name={o.delta === 0 ? 'survive_percent' : 'ability_builder'} />
                        {o.delta !== 0 && <HamIcon name="survive_percent" />}
                        {baseFixed + o.delta === 0 ? '0%' : signed(baseFixed + o.delta)}
                      </>,
                    }))} />
                )
              })()}
              {setPicker && set && (
                <IconSelect value={setHave} title={`${set.name}: how many of its ${set.members.length} hamsters you have`}
                  onChange={count => { patchToggles(set.members, { setHave: count }); patchToggle({ setHave: count }) }}
                  className="bg-sky-900/40 text-sky-100"
                  options={Array.from({ length: set.members.length }, (_, i) => i + 1).map(count => ({
                    value: count,
                    label: <>
                      <HamIcon name="hamster_set" alt="Set" />{count}/{set.members.length}
                      {/* what the set gives with that many (every level reached, added up) */}
                      {setBonusesAt(set, count).map(b => <BonusValue key={b.type} code={b.type} value={b.value} />)}
                    </>,
                  }))} />
              )}
              {boost && (
                <label className={`inline-flex items-center gap-1 h-6 whitespace-nowrap rounded-full px-2 text-[10px] font-semibold cursor-pointer ${toggle.ult && toggle.ultIndex == null ? 'bg-purple-500/30 text-purple-100' : 'bg-slate-700/60 text-slate-300'}`}
                  title={ULT_LABEL[boost.code] ?? boost.code}>
                  <input type="checkbox" checked={!!toggle.ult && toggle.ultIndex == null} onChange={() => patchToggle({ ult: !(toggle.ult && toggle.ultIndex == null), ultIndex: undefined })} className="accent-purple-400 h-3 w-3" />
                  <HamIcon name={boost.code} />
                  {(ULT_LABEL[boost.code] ?? boost.code).replace(/\s*\(.*\)$/, '')}
                </label>
              )}
            </div>
          )}
          {s.base && alloc ? (
            <>
              <div className="space-y-2.5">
                {STATS.map(k => {
                  const value = s.base![k] + alloc[k]
                  return (
                    <div key={k} className="space-y-0.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-1.5 capitalize text-slate-200"><StatIcon k={k} size={15} />{k}</span>
                        <span className="tabular-nums text-white">{value} <span className="text-slate-500">/ {STAT_MAX}</span></span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" aria-label={`Lower ${k}`} onClick={() => step(k, -1)} disabled={alloc[k] <= 0}
                          className="h-6 w-6 shrink-0 rounded border border-slate-600 text-slate-300 hover:bg-white/5 disabled:opacity-30">−</button>
                        <StatSlider base={s.base![k]} value={value} max={Math.min(STAT_MAX, value + left)} onChange={v => setStat(k, v)} />
                        <button type="button" aria-label={`Raise ${k}`} onClick={() => step(k, 1)} disabled={left <= 0 || value >= STAT_MAX}
                          className="h-6 w-6 shrink-0 rounded border border-slate-600 text-slate-300 hover:bg-white/5 disabled:opacity-30">+</button>
                      </div>
                    </div>
                  )
                })}
              </div>
              <div className="mt-auto flex items-center justify-between border-t border-slate-700/60 pt-2 text-sm">
                <span className="text-slate-400">Base <b className="tabular-nums text-white">{b}</b></span>
                <span className="text-slate-400" title={ult && /boost/i.test(ult.code) ? `Boost Mode: all stats ${STAT_MAX} (normally ${total})` : undefined}>Total <b className="tabular-nums text-white">{ult && /boost/i.test(ult.code) ? STAT_MAX * 3 : total}</b></span>
              </div>
            </>
          ) : <p className="text-sm text-slate-400">{b != null ? `Total ${total} (each stat not added yet)` : 'Stats not added yet'}</p>}
        </div>
        {(passives.length > 0 || s.builder.length > 0 || s.ultimates.length > 0) && (
          <div className={`${card} min-w-0 space-y-3`}>
            {(passives.length > 0 || s.builder.length > 0) && (
              <div className="space-y-1.5">
                <p className={title}>Passive</p>
                {passives.length > 0 && (
                  // one passive per line, easier to read than side by side
                  <div className="flex flex-col items-start gap-1 text-sm">
                    {passives.map(([k, v]) => <BonusValue key={k} code={k} value={v} named flow />)}
                  </div>
                )}
                {s.builder.length > 0 && (
                  <div className="text-sm">
                    <p className="flex flex-wrap items-center gap-x-1 text-slate-300">
                      <img src={ABILITY_BUILDER_ICON} alt="" className="h-4 w-4 object-contain" />Ability Builder <span className="whitespace-nowrap text-xs text-slate-500">· {s.builder.every(sl => sl.kind === 'abilities') ? 'Choose 3 Passive Abilities' : 'Create Your Own Build'}</span>
                    </p>
                    <p className="text-[11px] text-slate-500">Pick one per slot to apply it to the maps.</p>
                    {/* all the slots scroll sideways together (one scrollbar), only when the card is too narrow */}
                    <div className="mt-1 overflow-x-auto">
                    {/* Create Your Own Build slots: one table for all of them, so their columns line up */}
                    {s.builder.every(sl => sl.kind !== 'abilities')
                      ? <BuildTables slots={s.builder} level={level} picked={toggle.choices ?? {}} onPick={pickBuild} />
                      : s.builder.every(sl => sl.kind === 'abilities')
                      ? <AbilityTables slots={s.builder} level={level} picked={toggle.choices ?? {}} onPick={pickBuild} />
                      : <ul className="space-y-1">{s.builder.map(sl => (
                      <li key={sl.slot}><span className="text-xs text-slate-400">{sl.title || `Slot ${sl.slot + 1}`}</span>
                        <div className="ml-3">{sl.kind === 'abilities'
                          ? <AbilityLevelTable slot={sl} level={level} colRem={abilityColRem(s.builder)} picked={toggle.choices?.[sl.slot]} onPick={i => pickBuild(sl.slot, i)} />
                          : <BuildTable slot={sl} level={level} picked={toggle.choices?.[sl.slot]} onPick={i => pickBuild(sl.slot, i)} />}</div>
                      </li>
                    ))}</ul>}
                    </div>
                  </div>
                )}
              </div>
            )}
            {s.ultimates.length > 0 && (
              <div className="space-y-1">
                <p className={title}>Ultimate</p>
                {/* each ultimate: its name, what it does, then its tiers (effect and charging points) */}
                {groupUltimates(s.ultimates).map(g => {
                  const does = ultDoes(g.code)
                  const single = g.tiers.length === 1
                  // an ultimate that changes the maps (Fast Track, Boost Mode, Sure Win, High Risk High Reward): pick a
                  // tier to see it on the maps (again to take it off), like the builds
                  const pickable = changesMaps(g.code)
                  const idx = (u: typeof g.tiers[number]) => s.ultimates.indexOf(u)
                  const on = (u: typeof g.tiers[number]) => pickable && toggle.ultIndex === idx(u)
                  const pick = (u: typeof g.tiers[number]) => patchToggle(on(u) ? { ultIndex: undefined, ult: false } : { ultIndex: idx(u), ult: false })
                  return (
                    <div key={g.code} className="space-y-1 text-sm">
                      {/* name — what it does, then (one tier) its effect and charge: one flowing line of text that wraps
                          like a sentence (as separate boxes, a long description jumped to its own line and the charge to
                          another) */}
                      <p className={`leading-relaxed ${pickable && single ? 'cursor-pointer' : ''}`} onClick={pickable && single ? () => pick(g.tiers[0]) : undefined}>
                        {/* overflow-hidden: the box sits on the text by its bottom edge, picked or not (else the dot
                            inside moved it down) */}
                        {pickable && single && <span className="mr-1.5 inline-block overflow-hidden align-[-2px]"><PickMark on={on(g.tiers[0])} /></span>}
                        <span className="mr-1.5 inline-block align-[1px]"><HamIcon name={g.code} size={16} /></span><b className="text-purple-200">{ultName(g.code)}</b>
                        {does && <span className="text-slate-300"> — {does}</span>}
                        {single && ultEffect(g.tiers[0]) && <><span className="text-slate-500"> · </span><b className="text-slate-100">{ultEffect(g.tiers[0])}</b></>}
                        {single && <><span className="text-slate-500"> · </span><span className="inline-block whitespace-nowrap align-[-2px] text-slate-300"><Charge energy={g.tiers[0].energy} /></span></>}
                      </p>
                      {!single && (
                        <div className={`inline-grid items-center gap-x-4 gap-y-0.5 rounded-lg bg-black/20 px-3 py-1.5 ${pickable ? 'grid-cols-[auto_auto_auto_auto]' : 'grid-cols-[auto_auto_auto]'}`}>
                          {/* a row per tier (a subgrid, so its cells keep the columns): the whole row picks it */}
                          {g.tiers.map((u, i) => (
                            <span key={i} role={pickable ? 'button' : undefined} aria-pressed={pickable ? on(u) : undefined}
                              title={pickable ? (on(u) ? 'Picked: click to take it off' : 'Use this tier on the maps') : undefined}
                              onClick={pickable ? () => pick(u) : undefined}
                              className={`col-span-full grid grid-cols-subgrid items-center rounded ${pickable ? 'cursor-pointer hover:bg-white/[0.05]' : ''}`}>
                              {pickable && <span className="grid place-items-center"><PickMark on={on(u)} /></span>}
                              <span className="text-xs font-semibold text-slate-400">Tier {TIER[i] ?? i + 1}</span>
                              <b className="text-slate-100">{ultEffect(u) ?? '-'}</b>
                              <span className="text-slate-300"><Charge energy={u.energy} /></span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * A hamster's abilities for comparing: its own (always on) plus the Ability Builder builds picked, at its level. An
 * ability and its debuff (Relax time −45% and +20%) count as one, what's left of them: so every hamster has one value
 * per ability, side by side.
 */
function abilitiesWith(s: Hamster, level: number, choices: Record<number, number>): Record<string, number> {
  const sum: Record<string, number> = { ...nonZeroExtras(fixedExtras(s)) }
  for (const [code, v] of Object.entries(builderEffectsAtLevel(s, level, choices))) sum[code] = (sum[code] ?? 0) + v
  const out: Record<string, number> = {}
  for (const code of Object.keys(sum)) {
    const base = code.replace(/^negative_/, '')
    if (base in out || `negative_${base}` in out) continue
    // values are signed, as shown: what's left of a buff and its debuff is their sum (Relax Time −45 and +20: −25)
    const net = (sum[base] ?? 0) + (sum[`negative_${base}`] ?? 0)
    if (Math.abs(net) > 1e-9) out[isGoodBonus(base, net) ? base : `negative_${base}`] = net
  }
  return out
}

/** the chance (%) of the picked builds' abilities that only happen by chance (Lucky Haul: 10% chance of loot ×5),
 *  by code; abilitiesWith keeps only the values */
function chancesWith(s: Hamster, choices: Record<number, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const slot of s.builder) {
    const option = slot.options[choices[slot.slot]]
    if (option) for (const e of builderEffects(option)) if (e.code && e.probability != null) out[e.code] = e.probability
  }
  return out
}

/** save picks for several hamsters at once (a set's count goes to every hamster in it); returns all picks */
function patchToggles(ids: string[], patch: Partial<Toggle>): Record<string, Partial<Toggle>> {
  const all = readJson<Record<string, Partial<Toggle>>>(LS_TOGGLES, {})
  for (const id of ids) all[id] = { choices: {}, ult: false, ...all[id], ...patch }
  writeJson(LS_TOGGLES, all)
  return all
}

/** how many hamsters can be compared side by side */
/** the narrowest a Compare column gets; past that the table scrolls sideways */
const COMPARE_COL_MIN = 170
/** the widest a Compare column gets: 4 hamsters fill the window like the other tabs; 1–3 don't stretch across it */
const COMPARE_COL_MAX = 440
const COMPARE_MAX = 4

/**
 * Compare up to four hamsters side by side, like Samsung's compare page: the hamsters across the top (change
 * or remove each), then every detail as a row with each hamster's value under it, in sections that fold away.
 * Each hamster's level and Smart Study (Stats), set count (Overview), Ability Builder builds and ultimate tier
 * (Abilities) are picked right in their rows (shared with its own page and Expeditions), so they're compared fairly
 * and the Expeditions rows follow them. "Differences" hides rows that are all the same.
 */
function HamsterCompare({ db, owned, selectedIds, onChange }: {
  db: HamsterDb; owned: Set<string>; selectedIds: string[]; onChange: (ids: string[]) => void
}) {
  const selected = selectedIds.map(id => db.hamsters[id]).filter((s): s is Hamster => !!s).slice(0, COMPARE_MAX)
  const ids = selected.map(s => s.id)
  const free = COMPARE_MAX - selected.length
  const [diffOnly, setDiffOnly] = useState(false)
  const [folded, setFolded] = useState<Set<string>>(new Set())
  // like the Expeditions table: one box that fits the window's height and scrolls inside itself, both ways, with
  // the hamsters pinned on top and the row names pinned on the left; columns keep a minimum width, so a narrow
  // window scrolls sideways (one scrollbar, at the bottom of the box) instead of squeezing them
  const [box, boxW] = useElementWidth<HTMLDivElement>()
  const scrollBox = useRef<HTMLDivElement | null>(null)
  const [boxMaxH, setBoxMaxH] = useState<number | null>(null)
  // the box's vertical scrollbar takes width from the columns: measured, so they never spill over sideways
  const [scrollbarW, setScrollbarW] = useState(0)
  useEffect(() => {
    const el = scrollBox.current
    if (!el) return
    const measure = () => setScrollbarW(Math.max(0, el.offsetWidth - el.clientWidth - 2))
    measure()
    const ro = new ResizeObserver(measure); ro.observe(el); if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    const el = scrollBox.current
    if (!el) return
    let parent: HTMLElement | null = el.parentElement
    while (parent && !/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) parent = parent.parentElement
    if (!parent) return
    const fit = () => {
      const top = el.getBoundingClientRect().top - parent!.getBoundingClientRect().top + parent!.scrollTop
      const pad = parseFloat(getComputedStyle(parent!).paddingBottom) || 0
      setBoxMaxH(Math.max(320, Math.floor(parent!.clientHeight - top - pad - 4)))
    }
    fit()
    const ro = new ResizeObserver(fit); ro.observe(parent)
    return () => ro.disconnect()
  }, [])
  // the picker: 'add' ticks several to add together; a number changes that column's hamster
  const [picking, setPicking] = useState<'add' | number | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const openPicker = (mode: 'add' | number) => { setChosen(new Set()); setPicking(mode) }
  useEffect(() => {
    if (picking == null) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicking(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [picking])
  const pick = (id: string) => {
    if (typeof picking === 'number') {   // change one column
      const next = [...ids]; next[picking] = id
      onChange(next); setPicking(null); return
    }
    setChosen(v => (v.has(id) ? toggled(v, id) : v.size < free ? toggled(v, id) : v))
  }
  const addChosen = () => { onChange([...ids, ...[...chosen].filter(id => !ids.includes(id))].slice(0, COMPARE_MAX)); setPicking(null) }
  const remove = (index: number) => onChange(ids.filter((_, i) => i !== index))

  // each hamster's level, Smart Study and picks: the same ones as on its own page and in Expeditions
  const [levels, setLevels] = useState(() => readJson<Record<string, number>>(LS_LEVELS, {}))
  const [extraStats, setExtraStats] = useState(() => readJson<Record<string, number>>(LS_EXTRA_STATS, {}))
  const [toggles, setToggles] = useState(() => readJson<Record<string, Partial<Toggle>>>(LS_TOGGLES, {}))
  const setLevel = (id: string, lv: number) => { const next = { ...readJson<Record<string, number>>(LS_LEVELS, {}), [id]: lv }; setLevels(next); writeJson(LS_LEVELS, next) }
  const setSmart = (id: string, points: number) => {
    const next = { ...readJson<Record<string, number>>(LS_EXTRA_STATS, {}), [id]: points }
    if (!points) delete next[id]
    setExtraStats(next); writeJson(LS_EXTRA_STATS, next)
  }
  const patchToggle = (id: string, patch: Partial<Toggle>) => setToggles(patchToggles([id], patch))
  // how many of a set you have is the same for every hamster in it
  const setHaveFor = (set: PetSet, count: number) => setToggles(patchToggles(set.members, { setHave: count }))

  const data = selected.map(s => {
    const level = Math.max(s.baseLevel, levels[s.id] ?? s.baseLevel)
    const t = toggles[s.id] ?? {}
    const choices = t.choices ?? {}
    const base = baseSum(s)
    const smart = hasSmartStudy(s) ? extraStats[s.id] ?? 0 : 0
    // every stat point counted as placed, so hamsters are compared at their full strength for the level
    const total = base == null ? null : Math.min(STAT_MAX * 3, base + Math.max(0, level - s.baseLevel) + smart)
    const set = s.setId ? db.sets.find(x => x.id === s.setId) ?? null : null
    const setHave = set ? Math.max(1, t.setHave ?? (owned.has(s.id) ? setStatus(set, owned).have : 1)) : 0
    // every set level reached adds its bonus (2/3 and 3/3 together at 3/3)
    const setBonuses = set ? setBonusesAt(set, setHave) : []
    const setBonus = (type: string) => setBonuses.filter(b => b.type === type).reduce((a, b) => a + b.value, 0)
    const mods = surviveMods(s, level, choices)
    const boost = survivalUltimate(s)
    const ult = pickedUltimate(s, t)
    const chances = db.expeditions.map(e => total == null ? null : surviveChance(total, e.difficulty, { survive_percent: mods.fixed, local_expert: mods.localExpert ? 1 : 0 }, setBonus('survive_percent'), ult).total)
    const times = db.expeditions.map(e => tripSeconds(e.seconds, { speed_percent: speedOf(s, level, choices) }, setBonus('speed_percent'), ult))
    // resting after the trip: the same on every map (24 h after a win, 48 h after a loss, less its Relax time)
    const relax = relaxOf(s, level, choices) + setBonus('cooldown_percent') + setBonus('negative_cooldown_percent')
    const rest = { win: relaxSeconds(RELAX_WIN_SECONDS, relax), loss: relaxSeconds(RELAX_LOSS_SECONDS, relax) }
    return {
      rest,
      s, level, smart, choices, base, total: ult && /boost/i.test(ult.code) && total != null ? STAT_MAX * 3 : total, boost, boosted: !!ult && /boost/i.test(ult.code),
      ultIndex: t.ultIndex,
      set, setHave, setBonuses, chances, times, passives: abilitiesWith(s, level, choices), chancesOf: chancesWith(s, choices),
    }
  })
  type D = (typeof data)[number]

  /** one row: its label, what each hamster has (key = what's compared, for "differences only"), and the best one */
  interface Row { label: ReactNode; cell: (d: D) => ReactNode; key: (d: D) => string | number | null; best?: 'high' | 'low'; control?: boolean; group?: string }
  // its abilities with the picked builds counted in (so a build's Relax time sits in the Relax time row with the others')
  // (by the ability: Relax time and its debuff are one row, each hamster showing what it has of it)
  const passiveCodes = [...new Set(data.flatMap(d => Object.keys(d.passives).map(c => c.replace(/^negative_/, ''))))]
    .sort((a, b) => abilityName(a).localeCompare(abilityName(b)))
  /** what a hamster has of an ability: the buff or what's left as a debuff */
  const abilityOf = (d: D, base: string): { code: string; value: number; probability?: number } | null => {
    const code = d.passives[base] ? base : d.passives[`negative_${base}`] ? `negative_${base}` : null
    // a chance ability keeps its chance (Lucky Haul "10% Chance · Loot ×5", not 100%)
    return code ? { code, value: d.passives[code], ...(d.chancesOf[code] != null ? { probability: d.chancesOf[code] } : {}) } : null
  }
  // shared by two or more of the chosen hamsters (a row each) or only one's own (listed together in one row)
  const holders = (code: string) => data.filter(d => abilityOf(d, code)).length
  const sharedCodes = passiveCodes.filter(code => holders(code) >= 2)
  const ownCodes = passiveCodes.filter(code => holders(code) < 2)
  const anyBuilder = selected.some(s => s.builder.length > 0)

  // a column for each chosen hamster, no empty ones
  // every part uses the same exact column width (the window's share, never under the minimum), so the
  // hamsters and each section stay lined up while they scroll
  const n = Math.max(1, selected.length)
  const colW = Math.min(COMPARE_COL_MAX, Math.max(COMPARE_COL_MIN, Math.floor((boxW - 2 - 24 - 12 * (n - 1) - scrollbarW) / n)))
  // narrow columns (a phone): the set levels and ultimate tiers stack (their number line, then the values under
  // it) instead of squeezing their columns side by side
  const narrowCols = boxW > 0 && colW < 260

  const sections: { id: string; title: string; rows: Row[] }[] = [
    {
      id: 'overview', title: 'Overview', rows: [
        { label: 'Generation', cell: d => (d.s.gen ? GEN_NAME[d.s.gen] : '-'), key: d => d.s.gen },
        {
          label: 'Set',
          cell: d => {
            if (!d.set) return '-'
            const levels = [...d.set.levels].sort((x, y) => x.level - y.level)
            const total = levels.reduce<Record<string, number>>((m, l) => { for (const b of l.bonuses) m[b.type] = (m[b.type] ?? 0) + b.value; return m }, {})
            const rewards = levels.flatMap(l => l.rewards ?? [])
            const rewardTotal = [...rewards.reduce((m, r) => { const k = r.currency ?? r.type; const cur = m.get(k); m.set(k, cur ? { ...cur, amount: cur.amount + r.amount } : { ...r }); return m }, new Map<string, SetReward>()).values()]
            return (
              <span className="block">
                <span className="block">{d.set.name}</span>
                {/* a grid: each kind of bonus and each reward in its own column, so they line up from row to row */}
                {(() => {
                  const types = Object.keys(total)
                  const rkey = (r: SetReward) => r.currency ?? r.type
                  const rkeys = rewardTotal.map(rkey)
                  const cells = (bonus: (t: string) => number | undefined, rewards: SetReward[] | undefined) => <>
                    {types.map(t => { const v = bonus(t); return <span key={t}>{v != null && <BonusValue code={t} value={v} />}</span> })}
                    {rkeys.map(k => { const r = rewards?.filter(x => rkey(x) === k) ?? []; return <span key={k}>{r.length > 0 && <RewardValues rewards={r} />}</span> })}
                  </>
                  if (narrowCols) return (
                    // a phone: each level's count, its bonuses under it
                    <span className="mt-0.5 block space-y-1 text-xs">
                      {levels.map(l => {
                        const pick = () => setHaveFor(d.set!, d.setHave === l.need ? Math.max(1, l.need - 1) : l.need)
                        return (
                          <span key={l.level} className={`block cursor-pointer ${d.setHave >= l.need ? 'text-slate-100' : 'text-slate-500'}`} onClick={pick}>
                            <span className="flex items-center gap-1.5"><PickMark on={d.setHave === l.need} />{l.need}/{d.set!.members.length}</span>
                            <span className="flex flex-wrap gap-x-3 whitespace-nowrap pl-5 [&>span:empty]:hidden">{cells(t => { const v = l.bonuses.filter(b => b.type === t); return v.length ? v.reduce((a, b) => a + b.value, 0) : undefined }, l.rewards)}</span>
                          </span>
                        )
                      })}
                      <span className="block text-fuchsia-300">
                        <span className="block">Total</span>
                        <span className="flex flex-wrap gap-x-3 whitespace-nowrap pl-5 [&>span:empty]:hidden">{cells(t => total[t], rewardTotal)}</span>
                      </span>
                    </span>
                  )
                  return (
                    <span className="mt-0.5 grid max-w-full items-center gap-x-3 gap-y-0.5 text-xs" style={{ gridTemplateColumns: `4rem repeat(${types.length + rkeys.length}, minmax(0, max-content))` }}>
                      {levels.map(l => {
                        // the level your count reaches is the one that's on; click a level to say you have that many
                        // of the set (its bonuses count on the maps below), again to take it off
                        const on = d.setHave >= l.need
                        const pick = () => setHaveFor(d.set!, d.setHave === l.need ? Math.max(1, l.need - 1) : l.need)
                        return (
                        <span key={l.level} className={`contents cursor-pointer ${on ? 'text-slate-100' : 'text-slate-500'}`} onClick={pick}>
                          <span className="inline-flex items-center gap-1.5"><PickMark on={d.setHave === l.need} />{l.need}/{d.set!.members.length}</span>
                          {cells(t => { const v = l.bonuses.filter(b => b.type === t); return v.length ? v.reduce((a, b) => a + b.value, 0) : undefined }, l.rewards)}
                        </span>
                        )
                      })}
                      <span className="contents text-fuchsia-300">
                        <span>Total</span>
                        {cells(t => total[t], rewardTotal)}
                      </span>
                    </span>
                  )
                })()}
              </span>
            )
          },
          key: d => (d.set ? `${d.set.id}:${d.setHave}` : null),
          control: data.some(d => d.set),   // picked here, so it stays with "Differences" on (when there's a set)
        },
        { label: 'Starts at level', cell: d => d.s.baseLevel, key: d => d.s.baseLevel },
      ],
    },
    {
      id: 'stats', title: 'Stats', rows: [
        // the level to compare them at (it adds stat points, and Ability Builder values change with it)
        { label: 'Level', control: true, key: d => d.level, cell: d => <LevelInput value={d.level} min={d.s.baseLevel} onChange={lv => setLevel(d.s.id, lv)} size="sm" /> },
        ...(selected.some(hasSmartStudy) ? [{
          label: <span className="inline-flex items-center gap-1.5"><HamIcon name="smart_study" size={14} />Smart Study points</span>, control: true,
          key: (d: D) => d.smart,
          cell: (d: D) => (hasSmartStudy(d.s) ? <LevelInput value={d.smart} min={0} max={STAT_MAX * 3} onChange={p => setSmart(d.s.id, p)} size="sm" label="Smart Study stat points" /> : '-'),
        }] : []),
        ...STATS.map(k => ({
          label: <span className="inline-flex items-center gap-1.5 capitalize"><StatIcon k={k} size={14} />{k}</span>,
          cell: (d: D) => (d.s.base ? (
            <span className="flex items-center gap-2">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10"><span className="block h-full bg-purple-500" style={{ width: `${(d.s.base[k] / STAT_MAX) * 100}%` }} /></span>
              <span className="w-8 text-right tabular-nums">{d.s.base[k]}</span>
            </span>
          ) : '-'),
          key: (d: D) => d.s.base?.[k] ?? null, best: 'high' as const,
        })),
        // the stat points in all: "Base: 220   Total: 268", Total only when it isn't the base (the level's points, Smart
        // Study or Boost Mode add to it); the best goes by what counts on the maps
        {
          label: 'Stats', key: d => d.total ?? d.base, best: 'high',
          cell: d => (d.base == null ? '-' : (
            <span className="flex flex-wrap items-baseline gap-x-6">
              <span><span className="text-slate-400">Base:</span> {d.base}</span>
              {d.total != null && d.total !== d.base && (
                <span><span className="text-slate-400">Total:</span> <b>{d.total}</b>{d.boosted && <span className="text-xs text-purple-300"> · Boost Mode</span>}</span>
              )}
            </span>
          )),
        },
      ],
    },
    {
      id: 'abilities', title: 'Abilities', rows: [
        // first, the Ability Builder (only for hamsters that have it): what they can pick in each slot, since the
        // builds picked count in the ability rows under it
        ...(anyBuilder ? [{
          label: <span className="inline-flex items-center gap-1.5"><img src={ABILITY_BUILDER_ICON} alt="" className="h-3.5 w-3.5 object-contain" />Ability Builder: pick a build</span>,
          cell: (d: D) => (d.s.builder.length ? (
            <span className="block space-y-1 text-xs">
              {d.s.builder.map(slot => (
                <span key={slot.slot} className="block">
                  <span className="block text-slate-400">{slot.title || `Slot ${slot.slot + 1}`}</span>
                  {/* each pick with the ability icons (hover one for its name), like the set bonuses */}
                  {/* click a build to use it (the same pick as on its page and in Expeditions);
                      click it again to take it off */}
                  {slot.options.map((option, oi) => {
                    const on = d.choices[slot.slot] === oi
                    return (
                      <button key={oi} type="button" aria-pressed={on} title={on ? 'Picked: click to take it off' : 'Use this build'}
                        onClick={() => {
                          const choices = { ...d.choices }
                          if (on) delete choices[slot.slot]; else choices[slot.slot] = oi
                          patchToggle(d.s.id, { choices })
                        }}
                        className={`ml-1 flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-left text-slate-300 transition hover:bg-white/[0.05]`}>
                        {/* fixed widths: the mark, the build's name and each effect, so the icons line up down the slot */}
                        <PickMark on={on} />
                        {/* a build's own name, if it has one ("Build 1" says nothing the pick mark doesn't) */}
                        {slot.kind !== 'abilities' && option.title && !/^build\s*\d+$/i.test(option.title.trim()) && <span className="w-14 shrink-0 truncate text-slate-500">{option.title}</span>}
                        <BuilderEffectValues option={option} level={d.level} short cellClass="min-w-[7.5rem]" />
                      </button>
                    )
                  })}
                </span>
              ))}
            </span>
          ) : '-'),
          key: (d: D) => (d.s.builder.length ? d.s.id : null),
          control: true,   // builds are picked here, so it stays with "Differences" on
        }] : []),
        // an ability two or more of them have: its own row, to compare the values side by side
        ...sharedCodes.map(code => ({
          label: <span className="inline-flex items-center gap-1.5"><HamIcon name={abilityIcon(code)} size={14} />{abilityName(code)}</span>,
          cell: (d: D) => { const a = abilityOf(d, code); return a ? <BonusValue code={a.code} value={a.value} probability={a.probability} /> : '-' },
          // the best of it wins: more of a buff, less of a debuff, none as 0 (shorter time, rest or buyback is the
          // good direction for those)
          key: (d: D) => { const a = abilityOf(d, code); return a ? (isGoodBonus(code, -1) ? -a.value : a.value) : 0 },
          best: 'high' as const,
        })),
        // the ones only one of them has: one row without a label, each hamster's own listed (with its name) in its
        // column (a row each made the list long and mostly empty)
        ...(ownCodes.length ? [{
          label: null,
          cell: (d: D) => {
            const mine = ownCodes.map(code => abilityOf(d, code)).filter((a): a is NonNullable<ReturnType<typeof abilityOf>> => !!a)
            return mine.length ? (
              <span className="flex flex-col gap-1">
                {/* flow: a long one (Lucky Charge) wraps like a sentence instead of splitting into two columns */}
                {mine.map(a => <BonusValue key={a.code} code={a.code} value={a.value} named flow probability={a.probability} />)}
              </span>
            ) : null
          },
          key: (d: D) => JSON.stringify(ownCodes.map(code => abilityOf(d, code))),
        }] : []),
        // only when one of them has an ultimate
        ...(selected.some(s => s.ultimates.length) ? [{
          label: 'Ultimate',
          cell: (d: D) => (d.s.ultimates.length ? (
            <span className="block space-y-0.5">
              {groupUltimates(d.s.ultimates).map(g => {
                // an ultimate that changes the maps: pick a tier to use it on the maps below (again to take it off),
                // the same pick as on the hamster's page
                const pickable = changesMaps(g.code)
                const idx = (u: typeof g.tiers[number]) => d.s.ultimates.indexOf(u)
                const on = (u: typeof g.tiers[number]) => pickable && d.ultIndex === idx(u)
                const pick = (u: typeof g.tiers[number]) => patchToggle(d.s.id, on(u) ? { ultIndex: undefined, ult: false } : { ultIndex: idx(u), ult: false })
                const single = g.tiers.length === 1
                return (
                  <span key={g.code} className="block">
                    {/* one tier: its charge beside the name (its effect, if any, under it); tiers: a grid below */}
                    <span className={`flex items-center gap-1.5 ${pickable && single ? 'cursor-pointer' : ''}`} onClick={pickable && single ? () => pick(g.tiers[0]) : undefined}>
                      {pickable && single && <PickMark on={on(g.tiers[0])} />}
                      <HamIcon name={g.code} size={14} /><b className="text-purple-200">{ultName(g.code)}</b>
                      {single && <span className="ml-1 text-xs text-slate-300"><Charge energy={g.tiers[0].energy} size={12} /></span>}
                    </span>
                    {single ? (ultEffect(g.tiers[0]) && <span className="block pl-5 text-xs font-bold text-slate-100">{ultEffect(g.tiers[0])}</span>) : narrowCols ? (
                      // a phone: each tier's line (pick, tier, charge), its effect under it
                      <span className="block space-y-1 pl-5 text-xs text-slate-300">
                        {g.tiers.map((u, i) => (
                          <span key={i} className={`block ${pickable ? 'cursor-pointer' : ''}`} onClick={pickable ? () => pick(u) : undefined}>
                            <span className="flex items-center gap-1.5">
                              {pickable && <PickMark on={on(u)} />}<span className="text-slate-500">Tier {TIER[i] ?? i + 1}</span><Charge energy={u.energy} size={12} />
                            </span>
                            {ultEffect(u) && <b className={`block text-slate-100 ${pickable ? 'pl-5' : ''}`}>{ultEffect(u)}</b>}
                          </span>
                        ))}
                      </span>
                    ) : (
                      // the tiers in a grid: (pick,) tier, effect and charge each in a column, so they line up
                      // only as wide as its content (a wide column spread tier, effect and charge far apart), and as wide as
                      // the column at most: the effect column takes what's left and wraps there (on a phone a long effect ran
                      // into the next hamster's column)
                      <span className="grid w-max max-w-full items-center gap-x-3 gap-y-0.5 pl-5 text-xs text-slate-300"
                        style={{ gridTemplateColumns: `${pickable ? 'auto ' : ''}auto ${g.tiers.some(u => ultEffect(u)) ? 'minmax(0, max-content) ' : ''}auto` }}>
                        {/* a row per tier (a subgrid, so its cells keep the columns): the whole row picks it */}
                        {g.tiers.map((u, i) => (
                          <span key={i} role={pickable ? 'button' : undefined} aria-pressed={pickable ? on(u) : undefined}
                            title={pickable ? (on(u) ? 'Picked: click to take it off' : 'Use this tier on the maps') : undefined}
                            onClick={pickable ? () => pick(u) : undefined}
                            className={`col-span-full grid grid-cols-subgrid items-center rounded ${pickable ? 'cursor-pointer hover:bg-white/[0.05]' : ''}`}>
                            {pickable && <span className="grid place-items-center"><PickMark on={on(u)} /></span>}
                            <span className="text-slate-500">Tier {TIER[i] ?? i + 1}</span>
                            {g.tiers.some(t => ultEffect(t)) && <b className="text-slate-100">{ultEffect(u) ?? '-'}</b>}
                            <Charge energy={u.energy} size={12} />
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                )
              })}
            </span>
          ) : '-'),
          key: (d: D) => (d.s.ultimates.length ? `${d.s.ultimates.map(u => u.code).join(',')}:${d.ultIndex ?? ''}` : null),
          control: true,   // a tier is picked here, so it stays with "Differences" on
        }] : []),
      ],
    },
    {
      // the rest after a trip first (the same on every map, so once), then each map: its name, the survive chance and
      // the trip. The rest and the trip only show when one of the hamsters changes them (an ability, a set, a build
      // pick): otherwise it's the usual 24h / 48h rest and the map's own time for everyone
      id: 'expeditions', title: 'Expeditions', rows: [
        ...(data.some(d => Math.round(d.rest.win) !== RELAX_WIN_SECONDS) ? [{
          label: 'Relax Time',
          cell: (d: D) => <>Win: {dur(d.rest.win)} <span className="text-slate-500">·</span> Loss: {dur(d.rest.loss)}</>,
          key: (d: D) => d.rest.win, best: 'low' as const,
        }] : []),
        ...db.expeditions.flatMap((e, i) => [
        {
          group: e.name,
          label: 'Survive Chance',
          cell: (d: D) => (d.chances[i] == null ? '-' : <span className={`font-bold ${chanceCls(d.chances[i]!)}`}>{pct(d.chances[i]!)}</span>),
          key: (d: D) => (d.chances[i] == null ? null : +d.chances[i]!.toFixed(2)), best: 'high' as const,
        },
        ...(data.some(d => Math.round(d.times[i]) !== Math.round(e.seconds)) ? [{
          group: e.name,
          label: 'Expedition Time',
          cell: (d: D) => dur(d.times[i]),
          key: (d: D) => d.times[i], best: 'low' as const,
        }] : []),
        ]),
      ],
    },
  ]

  // the rows you pick in (Level, Smart Study, Set, Ultimate) always show; the rest can be cut down to where the
  // hamsters differ
  const differs = (row: Row) => row.control || data.length < 2 || new Set(data.map(d => JSON.stringify(row.key(d)))).size > 1
  const bestOf = (row: Row) => {
    if (!row.best || data.length < 2) return null
    const vals = data.map(row.key).filter((v): v is number => typeof v === 'number')
    if (vals.length < 2 || new Set(vals).size < 2) return null
    return row.best === 'high' ? Math.max(...vals) : Math.min(...vals)
  }
  // (centred when the columns don't fill the width)
  const cols = { gridTemplateColumns: `repeat(${n}, ${boxW ? `${colW}px` : `minmax(${COMPARE_COL_MIN}px, ${COMPARE_COL_MAX}px)`})`, justifyContent: 'center' }
  // the section titles and row labels sit over the first column (not at the far left edge when the columns are
  // centred in a wide window)
  const lane = boxW ? { width: n * colW + 12 * (n - 1), marginInline: 'auto' } : undefined

  return (
    <div ref={box}>
        <div className="mx-auto mb-3 flex max-w-full flex-wrap items-center gap-x-3 gap-y-2" style={lane && selected.length ? { width: n * colW + 12 * (n - 1) + 26 + scrollbarW } : undefined}>
          {/* a quieter outlined button, so the hamsters stay the main thing on the page */}
          <button type="button" onClick={() => openPicker('add')} disabled={free === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-500/10 px-3 py-1.5 text-sm font-semibold text-purple-200 hover:border-purple-400 hover:bg-purple-500/20 hover:text-white disabled:opacity-40">
            + Add hamsters
          </button>
          {/* "4/4" on a phone, "4/4 chosen" when there's room */}
          <span className="text-xs text-slate-400">{selected.length}/{COMPARE_MAX}<span className="hidden sm:inline"> chosen</span></span>
          <span className="ml-auto flex items-center gap-3">
            {/* short, so the whole bar fits on one line on a phone (the full meaning is its tooltip) */}
            <CheckPill on={diffOnly} onClick={() => setDiffOnly(v => !v)} title="Show differences only: hide the rows where every hamster is the same">Differences</CheckPill>
            {selected.length > 0 && (
              <button type="button" onClick={() => onChange([])} title="Clear all" aria-label="Clear all" className="p-1 text-slate-400 hover:text-red-300">
                <Eraser className="h-4 w-4" />
              </button>
            )}
          </span>
        </div>
      <div ref={scrollBox} style={boxMaxH ? { maxHeight: boxMaxH } : undefined}
        className="mx-auto w-fit max-w-full overflow-auto rounded-xl border border-slate-700 bg-[#1b2a44] [scrollbar-width:thin]">
        <div className="w-max min-w-full">
          {/* the hamsters, pinned on top while the rows scroll */}
          <div className={`sticky top-0 z-10 bg-[#1b2a44] p-3 ${selected.length ? 'border-b border-slate-700' : ''}`}>
            <div className="grid gap-3" style={cols}>
              {selected.length === 0 ? (
                <button type="button" onClick={() => openPicker('add')}
                  className="flex h-[152px] flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-slate-600 text-sm text-slate-400 hover:border-purple-400 hover:text-white">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-slate-700/60 text-xl leading-none">+</span>
                  Choose up to {COMPARE_MAX} hamsters to compare their stats, abilities, set and expeditions
                </button>
              ) : selected.map((s, i) => (
                <div key={s.id} className="min-w-0">
                  <div className="relative flex h-28 items-end justify-center overflow-hidden rounded-lg bg-cover bg-center"
                    style={backgroundOf(s) ? { backgroundImage: `url("${rcImg(backgroundOf(s)!)}")`, imageRendering: 'pixelated' } : { background: '#22334f' }}>
                    {s.image && <img src={rcImg(s.image)} alt="" className="mb-1 h-20 w-20 object-contain" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
                    <button type="button" onClick={() => remove(i)} title={`Remove ${s.name}`} aria-label={`Remove ${s.name}`}
                      className="absolute right-1.5 top-1.5 rounded bg-black/50 p-1 text-slate-300 hover:bg-black/70 hover:text-white"><X className="h-3.5 w-3.5" /></button>
                  </div>
                  {/* the name works like a pull-down: click to swap in another hamster */}
                  <button type="button" onClick={() => openPicker(i)} title="Change hamster"
                    className="mt-2 flex w-full items-center justify-between gap-1 rounded-lg border border-slate-600 px-2.5 py-1.5 text-left hover:border-purple-400">
                    <span className="truncate font-display text-sm font-bold uppercase tracking-wide text-white">{s.name}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                  </button>
                </div>
              ))}
            </div>
          </div>
          {selected.length > 0 && sections.map(section => {
            const rows = section.rows.filter(row => !diffOnly || differs(row))
            if (!rows.length) return null
            const open = !folded.has(section.id)
            return (
              <section key={section.id} className="border-t border-slate-700/70 first:border-t-0">
                <button type="button" onClick={() => setFolded(v => toggled(v, section.id))} aria-expanded={open}
                  className="block w-full px-3 py-2.5 text-left hover:bg-white/[0.03]">
                  {/* stays in view while the columns scroll sideways */}
                  <span className="flex" style={lane}><span className="sticky left-3 flex items-center gap-2">
                    <span className="font-display text-base font-bold uppercase tracking-wider text-purple-200">{section.title}</span>
                    <ChevronDown className={`h-4 w-4 text-slate-400 transition ${open ? 'rotate-180' : ''}`} />
                  </span></span>
                </button>
                {open && (
                  <div className="pb-2">
                    {rows.map((row, ri) => {
                      const best = bestOf(row)
                      return (
                        <div key={ri} className="px-3 py-1.5"><div style={lane}>
                          {/* a map's name, above the first of its rows that's shown */}
                          {row.group && row.group !== rows[ri - 1]?.group && <p className="sticky left-3 mb-1 mt-2 w-fit font-display text-[15px] font-bold uppercase tracking-wide text-white">{row.group}</p>}
                          {row.label != null && <p className="sticky left-3 mb-1 w-fit text-[13px] font-semibold text-slate-300">{row.label}</p>}
                          <div className="grid gap-3 text-sm text-slate-100" style={cols}>
                            {data.map((d, i) => {
                              const isBest = best != null && row.key(d) === best
                              // the best one gets a green background across its whole cell (bars keep their width)
                              return <div key={i} className={`min-w-0 rounded px-1.5 py-0.5 ${isBest ? 'bg-emerald-500/15 text-emerald-300' : ''}`}>{row.cell(d)}</div>
                            })}
                          </div>
                        </div></div>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>

      {/* the picker: the Hamsters list with its search, sort and filters (kept, so they stay as you left them) */}
      <div className={`fixed inset-0 z-50 items-start justify-center bg-black/60 p-4 sm:p-8 ${picking == null ? 'hidden' : 'flex'}`}
        onMouseDown={e => { if (e.target === e.currentTarget) setPicking(null) }}>
        <div className="flex max-h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-tint-120e1c shadow-2xl">
          <div className="flex items-center gap-3 border-b border-slate-700 px-4 py-3">
            <h3 className="font-display text-base font-bold uppercase tracking-wide text-white">
              {typeof picking === 'number' ? `Change ${selected[picking]?.name ?? 'hamster'}` : 'Choose hamsters to compare'}
            </h3>
            <span className="ml-auto flex items-center gap-2">
              {picking === 'add' && (
                // the count is on the button ("Compare 2/4"), so the header stays one line on a phone
                <button type="button" onClick={addChosen} disabled={!chosen.size} title={`${chosen.size} of ${free} picked`}
                  className="whitespace-nowrap rounded-lg bg-purple-500 px-3 py-1.5 text-sm font-semibold text-white tabular-nums hover:bg-purple-400 disabled:opacity-40">
                  Compare {chosen.size}/{free}
                </button>
              )}
              <button type="button" onClick={() => setPicking(null)} aria-label="Close" className="p-1 text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
            </span>
          </div>
          <div className="overflow-y-auto p-4">
            <HamsterGrid db={db} owned={owned} picked={new Set(ids)} chosen={picking === 'add' ? chosen : undefined} onOpen={pick} />
          </div>
        </div>
      </div>
    </div>
  )
}

/* ── Sets ────────────────────────────────────── */

/** a bonus's icon (RollerCoin shows one per kind) and its value: "−10%", "+5" */
const BONUS_ICON: Record<string, typeof Zap> = {
  speed_percent: Timer, survive_percent: Shield, loot_percent: Gift, xp_percent: Sparkles, cooldown_percent: Hourglass,
  games_boost_percent: Gamepad2, buyback_discount: Tag, base_xp_share_percent: Share2, set_influencer: Users, rest_relay: Bed,
}
/** how a bonus's value reads: "−10%", "+5", "5 min", "stats sum × 1%" */
function bonusShown(code: string, value: number, short = false, probability?: number) {
  const base = code.replace(/^negative_/, '')
  // Lucky Haul: "10% · ×5" (a chance of multiplying the loot)
  if (base === 'lucky_haul') return short ? `${probability ?? 100}% · ×${luckyMultiplier(value)}` : `${probability ?? 100}% Chance · Loot ×${luckyMultiplier(value)}`
  const label = bonusText(code, value)
  if (base === 'local_expert') return short ? 'Difficulty max 5' : 'Difficulty above 5 counts as 5'
  // Lucky Charge: "15% · Full charge" (a chance of fully charging the ultimate after an expedition)
  if (base === 'lucky_charge') return value > 1 ? (short ? `${+value.toFixed(2)}% · Full charge` : `${+value.toFixed(2)}% Chance · Full Ultimate Charge`) : (short ? 'Full charge' : 'Chance of a Full Ultimate Charge')
  const v = +Math.abs(value).toFixed(2)
  // rest relay is in seconds: RollerCoin shows it as minutes ("5 MIN")
  // Remote Bonus and Remote Power multiply something (RollerCoin: "(Stats Sum) × 1%", "Miners Power × 3")
  // Speed Up Walk: short, per hour like the other walks (RollerCoin's 1 per 2h = 0.5/h); written out, as RollerCoin gives it:
  // so many per 2 full hours of a won expedition, and per 4 hours alive in a lost one
  if (base === 'speed_up_walk') { const n = +Math.abs(value).toFixed(3); return short ? `${speedUpPerHour(value)} Spd Up/h` : `${n} Speed Up/2h · Failed: ${n} Speed Up/4h Alive` }
  // Keep It Going: an on/off ability (its value doesn't matter)
  if (base === 'keep_it_going') return short ? 'No rest' : 'No Rest After a Win · 3× Rest After a Loss'
  // a single chest needs no number (two or more: "+2")
  if (/_chest$/.test(base) && Math.abs(value) === 1) return ''
  if (PER_HOUR[base]) return PER_HOUR[base](Math.abs(value))   // "5 min/h", "0.15 RLT/h"
  return base === 'rest_relay' ? `${+(value / 60).toFixed(1)} min`
    : base === 'remote_bonus' ? (short ? `×${v}%` : `(Stats Sum) × ${v}%`)
      : base === 'remote_power' ? (short ? `×${v}` : `Miners Power × ${v}`)
        : label.slice(label.search(/[+−]\d/))   // "−10%"
}

/**
 * An Ability Builder slot where you pick one ability that grows with level: each ability's value at every
 * level step, like RollerCoin's table, with the step the hamster is at now marked.
 */
/** a column width (rem) that fits the longest value in any of these slots' level tables, e.g. "10 min/h" */
function abilityColRem(slots: BuilderSlot[]): number {
  const longest = Math.max(0, ...slots.filter(sl => sl.kind === 'abilities').flatMap(sl => sl.options
    .map(option => builderEffects(option)[0]).filter((e): e is BuilderEffect => !!e?.code)
    .flatMap(e => (e.levelValues?.length ? e.levelValues.map(p => p.value) : [e.value]).map(v => bonusShown(e.code, v, true, e.probability).length))))
  return Math.max(4, longest * 0.42 + 1.2)
}

/** every Choose 3 Passive Abilities slot in one table: one header (Ability, Basic, Lvl 10 …), the slot's name, then a
 *  row per ability with its value at each level, the level you're at lit. As wide as its text, 20px between columns,
 *  nothing wraps (the card scrolls sideways when narrow) */
function AbilityTables({ slots, level, picked, onPick }: { slots: BuilderSlot[]; level: number; picked: Record<number, number>; onPick: (slot: number, i: number) => void }) {
  const rowsOf = (sl: BuilderSlot) => sl.options.map((option, index) => ({ e: builderEffects(option)[0], index })).filter((r): r is { e: BuilderEffect; index: number } => !!r.e?.code)
  const steps = [...new Set(slots.flatMap(sl => rowsOf(sl).flatMap(({ e }) => (e.levelValues ?? []).map(p => p.level))))].sort((a, b) => a - b)
  if (!steps.length) steps.push(1)
  const now = [...steps].reverse().find(step => step <= level) ?? steps[0]
  const at = (e: BuilderEffect, step: number) => e.levelValues?.find(p => p.level === step)?.value ?? (step === steps[0] ? e.value : null)
  const remote = slots.some(sl => rowsOf(sl).some(({ e }) => /remote_(bonus|power)$/.test(e.code)))
  return (
    <div>
      <table className="w-max whitespace-nowrap text-sm">
        {slots.map(sl => (
          <tbody key={sl.slot}>
            <tr><td colSpan={steps.length + 1} className="pb-0.5 pt-2.5 text-xs text-slate-400">{sl.title || `Slot ${sl.slot + 1}`}</td></tr>
            {/* each slot has its own heading row; every column's values sit at its right, with the gap after them */}
            <tr className="text-xs text-slate-400">
              <th className="py-1 pl-3 pr-5 text-left font-semibold">Ability</th>
              {steps.map((step, i) => (
                <th key={step} className={`py-1 text-right font-semibold ${i < steps.length - 1 ? 'pr-5' : ''} ${step === now ? 'text-purple-200' : ''}`}><span className="px-1.5">{step <= 1 ? 'Basic' : `Lvl ${step}`}</span></th>
              ))}
            </tr>
            {rowsOf(sl).map(({ e, index }) => (
              <tr key={index} onClick={() => onPick(sl.slot, index)} aria-selected={picked[sl.slot] === index}
                className="cursor-pointer border-t border-slate-700/50 hover:bg-white/[0.04]">
                <td className="py-1.5 pl-3 pr-5">
                  <span className="flex items-center gap-1.5 text-slate-200">
                    <PickMark on={picked[sl.slot] === index} />
                    <BonusIcon code={abilityIcon(e.code)} Fallback={BONUS_ICON[e.code.replace(/^negative_/, '')] ?? Zap} />{abilityName(e.code.replace(/^negative_/, ''))}
                  </span>
                </td>
                {steps.map((step, i) => {
                  const v = at(e, step)
                  return (
                    // no gap after the last column: the row's line ends where its text does
                    <td key={step} className={`py-1 text-right font-semibold tabular-nums ${i < steps.length - 1 ? 'pr-5' : ''}`}>
                      {/* the level you're at: lit around its value only (the gap after it stays clear) */}
                      <span className={`inline-block rounded px-1.5 py-0.5 ${step === now ? 'bg-purple-500/20 text-white' : 'text-slate-300'}`}>
                        {v == null ? '-' : bonusShown(e.code, v, true, e.probability)}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      {remote && <p className="mt-1 text-[10px] text-slate-500">Remote Bonus: (Stats Sum) × % · Remote Power: Miners Power ×</p>}
    </div>
  )
}

function AbilityLevelTable({ slot, level, colRem = 5, picked, onPick }: { slot: BuilderSlot; level: number; colRem?: number; picked?: number; onPick?: (i: number) => void }) {
  // each row keeps its build's place in the slot (what a pick saves)
  const rows = slot.options.map((option, index) => ({ e: builderEffects(option)[0], index })).filter((r): r is { e: BuilderEffect; index: number } => !!r.e?.code)
  const steps = [...new Set(rows.flatMap(({ e }) => (e.levelValues ?? []).map(p => p.level)))].sort((a, b) => a - b)
  if (!steps.length) steps.push(1)
  const now = [...steps].reverse().find(step => step <= level) ?? steps[0]
  const at = (e: BuilderEffect, step: number) => e.levelValues?.find(p => p.level === step)?.value ?? (step === steps[0] ? e.value : null)
  return (
    <div>
      {/* fixed columns, so every slot's table lines up with the others */}
      <table className="w-full table-fixed text-xs" style={{ minWidth: `${10 + steps.length * colRem}rem` }}>
        <colgroup><col style={{ width: '10rem' }} />{steps.map(step => <col key={step} style={{ width: `${colRem}rem` }} />)}</colgroup>
        <thead>
          <tr className="text-slate-400">
            <th className="py-1 pr-2 text-left font-semibold">Ability</th>
            {steps.map(step => (
              <th key={step} className={`whitespace-nowrap px-1.5 py-1 text-right font-semibold ${step === now ? 'text-purple-200' : ''}`}>{step <= 1 ? 'Basic' : `Lvl ${step}`}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ e, index }) => (
            <tr key={index} onClick={onPick ? () => onPick(index) : undefined} aria-selected={onPick ? picked === index : undefined}
              className={`border-t border-slate-700/50 ${onPick ? 'cursor-pointer hover:bg-white/[0.04]' : ''}`}>
              <td className="py-1 pr-2">
                <span className="flex items-center gap-1.5 whitespace-nowrap text-slate-200">
                  {onPick && <PickMark on={picked === index} />}
                  <BonusIcon code={abilityIcon(e.code)} Fallback={BONUS_ICON[e.code.replace(/^negative_/, '')] ?? Zap} />{abilityName(e.code.replace(/^negative_/, ''))}
                </span>
              </td>
              {steps.map(step => {
                const v = at(e, step)
                return (
                  <td key={step} className={`px-1.5 py-1 text-right font-semibold tabular-nums whitespace-nowrap ${step === now ? 'rounded bg-purple-500/20 text-white' : 'text-slate-300'}`}>
                    {v == null ? '-' : bonusShown(e.code, v, true, e.probability)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.some(({ e }) => /remote_(bonus|power)$/.test(e.code)) && (
        <p className="mt-1 text-[10px] text-slate-500">Remote Bonus: (Stats Sum) × % · Remote Power: Miners Power ×</p>
      )}
    </div>
  )
}

/**
 * A "Create Your Own Build" slot: a row per build, its buff and its debuff in their own columns.
 */
/** the round mark on a build you can pick: filled when it's the one used for the maps */
function PickMark({ on }: { on: boolean }) {
  return <span className={`grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full border ${on ? 'border-purple-300 bg-purple-400' : 'border-slate-500'}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
}

/** every Create Your Own Build slot in one table: the slot's name, then a row per build (build, buff, debuff), so the
 *  columns line up from slot to slot; nothing wraps (the card scrolls sideways when narrow) */
function BuildTables({ slots, level, picked, onPick }: { slots: BuilderSlot[]; level: number; picked: Record<number, number>; onPick: (slot: number, i: number) => void }) {
  const typeOf = (e: BuilderEffect) => e.type ?? (e.code.startsWith('negative_') ? 'debuff' : 'buff')
  const cell = (option: BuilderOption, type: 'buff' | 'debuff') => {
    const effects = builderEffects(option).filter(e => e.code && typeOf(e) === type)
    return effects.length ? (
      <span className="flex flex-col gap-0.5">
        {effects.map((e, i) => <BonusValue key={i} code={e.code} value={builderValueAtLevel(e, level)} named probability={e.probability} />)}
      </span>
    ) : <span className="text-slate-600">-</span>
  }
  return (
    <table className="w-max whitespace-nowrap text-sm">
      {slots.map(sl => (
        <tbody key={sl.slot}>
          <tr><td colSpan={3} className="pb-0.5 pt-2.5 text-xs font-normal text-slate-400">{sl.title || `Slot ${sl.slot + 1}`}</td></tr>
          {/* each slot has its own heading row (one table, so the columns still line up) */}
          <tr className="text-xs">
            <th className="py-1 pl-3 pr-5 text-left font-semibold text-slate-400">Build</th>
            <th className="py-1 pr-5 text-left font-semibold text-emerald-300">Buff</th>
            <th className="py-1 text-left font-semibold text-red-300">Debuff</th>
          </tr>
          {sl.options.map((option, i) => (
            <tr key={i} onClick={() => onPick(sl.slot, i)} aria-selected={picked[sl.slot] === i}
              className="cursor-pointer border-t border-slate-700/50 align-top hover:bg-white/[0.04]">
              <td className="py-1.5 pl-3 pr-5 text-slate-300">
                <span className="flex items-center gap-1.5"><PickMark on={picked[sl.slot] === i} />{option.title || `Build ${i + 1}`}</span>
              </td>
              <td className="py-1.5 pr-5">{cell(option, 'buff')}</td>
              <td className="py-1.5">{cell(option, 'debuff')}</td>
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  )
}

function BuildTable({ slot, level, picked, onPick }: { slot: BuilderSlot; level: number; picked?: number; onPick?: (i: number) => void }) {
  const typeOf = (e: BuilderEffect) => e.type ?? (e.code.startsWith('negative_') ? 'debuff' : 'buff')
  const cell = (option: BuilderOption, type: 'buff' | 'debuff') => {
    const effects = builderEffects(option).filter(e => e.code && typeOf(e) === type)
    return effects.length ? (
      <span className="flex flex-col gap-0.5">
        {effects.map((e, i) => <BonusValue key={i} code={e.code} value={builderValueAtLevel(e, level)} named probability={e.probability} />)}
      </span>
    ) : <span className="text-slate-600">-</span>
  }
  return (
    <div>
      {/* nothing wraps (each build on one line); the slots scroll sideways together when the card is narrow */}
      <table className="w-full whitespace-nowrap text-sm">
        <thead>
          <tr className="text-xs">
            <th className="py-1 pr-4 text-left font-semibold text-slate-400">Build</th>
            <th className="py-1 pr-4 text-left font-semibold text-emerald-300">Buff</th>
            <th className="py-1 text-left font-semibold text-red-300">Debuff</th>
          </tr>
        </thead>
        <tbody>
          {slot.options.map((option, i) => (
            <tr key={i} onClick={onPick ? () => onPick(i) : undefined} aria-selected={onPick ? picked === i : undefined}
              className={`border-t border-slate-700/50 align-top ${onPick ? 'cursor-pointer hover:bg-white/[0.04]' : ''}`}>
              <td className="py-1.5 pr-4 text-slate-300">
                <span className="flex items-center gap-1.5">{onPick && <PickMark on={picked === i} />}{option.title || `Build ${i + 1}`}</span>
              </td>
              <td className="py-1.5 pr-4">{cell(option, 'buff')}</td>
              <td className="py-1.5">{cell(option, 'debuff')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** a short name for tight spots ("Loot +50%", "Relax −30%"): icons alone are hard to tell apart, and phones have no hover.
 *  Values that already say what they are ("Miners Power × 3", "10% Chance · Loot ×5", "1 Speed Up/2h") get none */
const SHORT_NAME: Record<string, string> = {
  survive_percent: 'Survive', speed_percent: 'Expe. Time', loot_percent: 'Loot', xp_percent: 'XP', cooldown_percent: 'Relax',
  games_boost_percent: 'Games', buyback_discount: 'Buyback', base_xp_share_percent: 'Influencer', overtime_duty_percent: 'Overtime',
  rapid_lvl_up: 'Rapid Lvl Up', set_influencer: 'Set Influencer', rest_relay: 'Rest Relay', charge_relay: 'Charge Relay',
}
const SAYS_ITSELF = new Set(['lucky_haul', 'speed_up_walk', 'remote_power', 'remote_bonus', 'local_expert', 'lucky_charge', 'keep_it_going', 'rlt_walk'])
const shortName = (base: string) => SAYS_ITSELF.has(base) ? null : SHORT_NAME[base] ?? abilityName(base)

function BonusValue({ code, value, className, description, named, short, probability, flow }: { code: string; value: number; className?: string; description?: string; named?: boolean
  /** a short name before the value (where the full one doesn't fit) */
  short?: boolean; probability?: number
  /** one line of text that wraps like a sentence (a long one, like Keep It Going's, doesn't split into two columns) */
  flow?: boolean }) {
  const base = code.replace(/^negative_/, '')
  const Icon = BONUS_ICON[base] ?? Zap
  // "Expedition time −10%"; Lucky Haul also says what it gives on average
  const label = base === 'lucky_haul'
    ? `${bonusText(code, value, probability)} (about +${luckyAverage(value, probability)}% loot on average)`
    : bonusText(code, value)
  const accessibleLabel = description ? `${description} · ${label}` : label
  const shown = bonusShown(code, value, false, probability)
  const tag = short && !named ? shortName(base) : null
  if (flow) return (
    <span className={`leading-snug ${className ?? ''}`} title={accessibleLabel} aria-label={accessibleLabel}>
      <span className="mr-1 inline-block align-[-2px]"><BonusIcon code={abilityIcon(code)} Fallback={Icon} /></span>
      {named && <span className="text-slate-300">{abilityName(base)} </span>}<b className="tabular-nums">{shown}</b>
    </span>
  )
  return (
    <span className={`inline-flex items-center gap-1 font-bold tabular-nums ${className ?? ''}`} title={accessibleLabel} aria-label={accessibleLabel}>
      <BonusIcon code={abilityIcon(code)} Fallback={Icon} />{named && <span className="font-normal text-slate-300">{abilityName(base)}</span>}
      {tag && <span className="font-normal text-slate-400">{tag}</span>}{shown}
    </span>
  )
}
/** a build's effects as icon + value (hover: the ability and its value). `cellClass`: a fixed width per effect,
 *  so the icons of the builds below each other line up */
function BuilderEffectValues({ option, level, className, named, short, cellClass }: { option: BuilderOption; level: number; className?: string; named?: boolean; short?: boolean; cellClass?: string }) {
  return (
    <span className={`inline-flex flex-wrap items-center ${cellClass ? '' : named ? 'gap-x-3' : 'gap-x-1.5'} gap-y-0.5 ${className ?? ''}`}>
      {builderEffects(option).map((effect, index) => {
        const value = builderValueAtLevel(effect, level)
        const item = effect.code
          ? <BonusValue code={effect.code} value={value} named={named} short={short} probability={effect.probability} />
          : <span className="inline-flex items-center gap-1 font-bold tabular-nums" title={effect.title || 'Ability'}>
            <Zap className="h-3.5 w-3.5 text-purple-300" />{value}
          </span>
        return <span key={index} className={cellClass}>{item}</span>
      })}
    </span>
  )
}
/** the icon for a bonus (src/assets/icons/hamsters, else RollerCoin's); a drawn one if it doesn't load */

function BonusIcon({ code, Fallback }: { code: string; Fallback: typeof Zap }) {
  const [bad, setBad] = useState(false)
  return bad
    ? <Fallback className="h-3.5 w-3.5 text-purple-300" />
    : <img src={hamsterIconUrl(code)} alt="" className="h-4 w-4 object-contain" style={{ imageRendering: 'pixelated' }} onError={() => setBad(true)} />
}
/** one-time rewards (RLT and other coins), each with its coin icon */
function RewardValues({ rewards, className = '' }: { rewards?: SetReward[]; className?: string }) {
  if (!rewards?.length) return null
  return (
    <>
      {rewards.map((r, i) => (
        <span key={`${r.currency ?? r.type}-${i}`} className={`inline-flex items-center gap-1 font-semibold tabular-nums ${className}`}
          title={`One-time reward: ${r.amount.toLocaleString()} ${r.currency ?? r.type}`}>
          {r.currency && <img src={RC.currencyIcon(r.currency)} alt="" className="h-3.5 w-3.5 object-contain" />}
          {r.amount.toLocaleString()}{!r.currency && ` ${r.type}`}
        </span>
      ))}
    </>
  )
}
/** rewards added up by coin over the levels */
function sumRewards(levels: PetSet['levels']): SetReward[] {
  const m = new Map<string, SetReward>()
  for (const l of levels) for (const r of l.rewards ?? []) {
    const key = r.currency ?? `${r.type}:${r.itemId ?? ''}`
    const cur = m.get(key)
    m.set(key, cur ? { ...cur, amount: cur.amount + r.amount } : { ...r })
  }
  return [...m.values()]
}
/** bonuses added up by kind (the set's total, or what you have so far) */
function sumBonuses(levels: PetSet['levels']) {
  const m = new Map<string, number>()
  for (const l of levels) for (const b of l.bonuses) m.set(b.type, (m.get(b.type) ?? 0) + b.value)
  return [...m].map(([type, value]) => ({ type, value }))
}

/** like RollerCoin's set card: the picture, each level (hamsters needed, its bonus), what you have, the total */
function SetCard({ db, set, onOpen, compact, current }: { db: HamsterDb; set: PetSet; onOpen?: (id: string) => void; compact?: boolean; current?: string }) {
  const levels = [...set.levels].sort((a, b) => a.level - b.level)
  const total = sumBonuses(levels)
  const totalRewards = sumRewards(levels)
  // the reward column is as wide as this card's widest reward, so it ends at the card's edge and its icons line up
  const rewardChars = Math.max(0, ...[...levels.flatMap(l => l.rewards ?? []), ...totalRewards].map(r => r.amount.toLocaleString().length))
  const rewardCol = rewardChars ? { width: `calc(${rewardChars}ch + 18px)` } : { display: 'none' }
  const row = `flex items-center gap-2 rounded-md bg-tint-14121f px-2.5 ${current ? 'py-1' : 'py-1.5'} text-[11px]`
  // the hamster being viewed takes the big spot in the middle
  const members = current && set.members.includes(current) ? [current, ...set.members.filter(m => m !== current)] : set.members
  return (
    <div className={`rounded-xl border border-slate-700/70 bg-tint-1e1b2e p-3 ${current ? 'space-y-1' : 'space-y-2'}`}>
      <div className="flex items-center gap-2">
        <p className="font-display text-base font-bold text-white">{set.name}</p>
        {compact && (
          // the set's hamsters as small faces; click one to open it
          <span className="ml-auto flex items-center gap-1">
            {set.members.map(m => {
              const sp = db.hamsters[m]
              if (!sp) return null
              return (
                <button key={m} type="button" onClick={() => onOpen?.(sp.id)} title={sp.name} disabled={m === current}
                  className={`h-9 w-9 rounded-lg border bg-tint-14121f p-0.5 ${m === current ? 'border-purple-400' : 'border-slate-700 hover:border-slate-500'}`}>
                  {sp.image && <img src={rcImg(sp.image)} alt={sp.name} className="h-full w-full object-contain" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
                </button>
              )
            })}
          </span>
        )}
      </div>

      {/* the set's background with its hamsters on it, like RollerCoin: the first one big in the middle,
          the others small at the top corners. Click one to open it in the Hamsters tab. */}
      {!compact && <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-tint-2a2347">
        {set.image && <img src={rcImg(set.image)} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ imageRendering: 'pixelated' }} loading="lazy" />}
        {members.map((m, i) => {
          const sp = db.hamsters[m]
          if (!sp?.image) return null
          const pos = i === 0 ? 'left-1/2 bottom-[8%] h-[52%] -translate-x-1/2'
            : i === 1 ? 'left-[6%] top-[8%] h-[30%]' : i === 2 ? 'right-[6%] top-[8%] h-[30%]' : 'hidden'
          return (
            <button key={m} type="button" disabled={!onOpen} onClick={() => onOpen?.(sp.id)} aria-label={sp.name}
              className={`group absolute ${pos} ${onOpen ? 'cursor-pointer' : 'cursor-default'}`}>
              <img src={rcImg(sp.image)} alt="" loading="lazy" style={{ imageRendering: 'pixelated' }}
                className={`h-full w-auto object-contain drop-shadow-[0_2px_2px_rgba(0,0,0,0.5)] transition ${onOpen ? 'group-hover:scale-110 group-hover:brightness-125' : ''}`} />
              {/* its name, shown on hover */}
              <span className="pointer-events-none absolute left-1/2 top-full z-10 mt-0.5 -translate-x-1/2 whitespace-nowrap rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                {sp.name}
              </span>
            </button>
          )
        })}
      </div>}

      {/* each level: how many different hamsters of the set it takes, and its bonus */}
      {levels.map(l => (
        <div key={l.level} className={row}>
          <span className="text-slate-400">Lv: {l.level}</span>
          <span className="inline-flex items-center gap-1 tabular-nums text-white" title={`${l.need} different hamsters of this set`}>
            <img src={hamsterIcon} alt="" className="h-3.5 w-3.5" /><b>{l.need}</b>
          </span>
          {/* fixed columns so the icons line up from row to row */}
          <span className="ml-auto flex w-[76px] items-center gap-2">
            {l.bonuses.map(b => <BonusValue key={b.type} code={b.type} value={b.value} className="text-white" />)}
          </span>
          <span className="flex shrink-0 items-center" style={rewardCol}><RewardValues rewards={l.rewards} className="text-white" /></span>
        </div>
      ))}

      {/* the total of every level, with all its hamsters */}
      <div className={`border-t border-slate-700/70 ${current ? 'pt-1' : 'pt-2'}`}>
        <div className={row}>
          <span className="text-fuchsia-400">Total:</span>
          <span className="ml-auto flex w-[76px] items-center gap-2">
            {total.map(b => <BonusValue key={b.type} code={b.type} value={b.value} className="text-fuchsia-400" />)}
          </span>
          <span className="flex shrink-0 items-center" style={rewardCol}><RewardValues rewards={totalRewards} className="text-fuchsia-400" /></span>
        </div>
      </div>
    </div>
  )
}

function SetsList({ db, onOpen }: { db: HamsterDb; onOpen: (id: string) => void }) {
  if (!db.sets.length) return <p className="text-sm text-slate-400">The hamster sets haven't been added yet.</p>
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
      {db.sets.map(set => <SetCard key={set.id} db={db} set={set} onOpen={onOpen} />)}
    </div>
  )
}
