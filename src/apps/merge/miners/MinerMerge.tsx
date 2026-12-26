import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, ArrowRight, X, Clipboard, Sparkles, ShoppingCart, Check, Repeat2, Plus } from 'lucide-react'
import { OwnedList } from '../OwnedList'
import { PriceInput, stepFor } from '../PriceInput'
import { parseOwnedParts, usePartPrices, useInventory, partPrice, parseBulkPaste, useConverters, bestPartPlan, partIdOf, type BestPlan } from '../partsShared'
import type { PartType, PartRarity, PartPrices } from '../../../types'
import { useMiners } from '../../../hooks/useMiners'
import { Spinner } from '../../../components/ui/Spinner'
import { ErrorState } from '../../../components/ui/ErrorState'
import { RarityIcon, RarityCorner, RARITY_LABEL } from '../../../components/RarityIcon'
import { SellIcon } from '../../../components/SellIcon'
import { FORGE_DISCOUNTS, PART_IDS, PART_LABELS, RARITY_LABELS, RARITIES, PART_TYPES } from '../../../constants'
import { RC, cn, formatHashrate } from '../../../lib/utils'
import type { Miner, MergeRecipe } from '../../../types'

/**
 * Miners tab of Merge: pick a miner and the rarities to merge from and to, and see every step
 * (the miners, parts and RLT each merge needs) plus the totals for one miner of the target rarity.
 * Recipes come from the "merges" sheet (each miner's `recipes`), exactly as RollerCoin gives them.
 * The forge discount lowers the RLT fee and the parts each merge needs (rounded per merge, like the Parts tab);
 * the miners a recipe needs are not discounted.
 */

const STEPS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const
type Rarity = typeof STEPS[number]
const LS_PICK = 'rollertoolkit_miner_merge'

interface Owner { miner: Miner; rarity: string }
const hasPrice = (rc: MergeRecipe) => rc.price > 0 && !!rc.currency
const partsAfter = (count: number, discount: number) => Math.round(count * (1 - discount))
// every decimal RLT has (6 places: RollerCoin counts in millionths), without float noise like 0.30000000000000004
const rlt = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 6 })

function partInfo(id: string) {
  const p = PART_IDS[id]
  return p
    ? { label: `${RARITY_LABELS[p.rarity]} ${PART_LABELS[p.part]}`, rarity: p.rarity as string }
    : { label: `Part ${id.slice(-6)}`, rarity: '' }
}

function MinerThumb({ miner, size = 40 }: { miner: Miner; size?: number }) {
  const [err, setErr] = useState(false)
  return err
    ? <span style={{ width: size, height: size }} className="grid place-items-center text-lg">⛏️</span>
    : <img src={RC.minerImage(miner.id)} alt="" onError={() => setErr(true)} loading="lazy"
      style={{ width: size, height: size, imageRendering: 'pixelated' }} className="object-contain shrink-0" />
}

export default function MinerMerge({ forgeLevel, openMiner }: { forgeLevel: number; openMiner?: { id: string; n: number } | null }) {
  const { miners, loading, error, refetch } = useMiners()
  const discount = FORGE_DISCOUNTS[forgeLevel] ?? 0

  const saved = (() => { try { return JSON.parse(localStorage.getItem(LS_PICK) ?? 'null') } catch { return null } })()
  const [pickedId, setPickedId] = useState<string | null>(saved?.id ?? null)
  const [from, setFrom] = useState<Rarity>(saved?.from ?? 'common')
  const [to, setTo] = useState<Rarity>(saved?.to ?? 'unreal')
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const remember = (patch: object) => { try { localStorage.setItem(LS_PICK, JSON.stringify({ id: pickedId, from, to, ...patch })) } catch { /* ignore */ } }

  // miners you can merge (they have at least one recipe), newest first
  const mergeable = useMemo(() => miners.filter(m => Object.keys(m.recipes ?? {}).length > 0), [miners])
  // RollerCoin miner_id -> which miner and rarity it is (to name the miners a recipe needs)
  const owners = useMemo(() => {
    const map = new Map<string, Owner>()
    for (const m of miners) for (const r of [...STEPS, 'legacy'] as const) { const id = m[r]?.market_id; if (id) map.set(id, { miner: m, rarity: r }) }
    return map
  }, [miners])

  const picked = mergeable.find(m => m.id === pickedId) ?? null
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase()
    // nothing typed: the 5 newest (the miners arrive newest first)
    return q ? mergeable.filter(m => m.name.toLowerCase().includes(q)).slice(0, 40) : mergeable.slice(0, picked ? 5 : 40)
  }, [mergeable, query, picked])

  // start at the lowest rarity it has, aim for the highest it can be merged into
  const range = (m: Miner) => {
    const have = STEPS.filter(r => m[r]?.power != null || m.recipes?.[r as keyof typeof m.recipes])
    const f = (have[0] ?? 'common') as Rarity
    const t = ([...STEPS].reverse().find(r => m.recipes?.[r as keyof typeof m.recipes]) ?? 'unreal') as Rarity
    return { f, t }
  }
  // nothing picked yet (a first visit, or the saved miner is gone): show the newest miner's merges straight away.
  // Not remembered, so until one is picked a later visit opens the newest again.
  const newest = mergeable[0]
  useEffect(() => {
    if (picked || !newest) return
    const { f, t } = range(newest)
    setPickedId(newest.id); setFrom(f); setTo(t)
  }, [picked, newest])   // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (m: Miner) => {
    const { f, t } = range(m)
    setPickedId(m.id); setFrom(f); setTo(t); setQuery('')
    ;(document.activeElement as HTMLElement | null)?.blur()   // close the list
    remember({ id: m.id, from: f, to: t })
  }
  // sent here from the taskbar search: that miner, once the list is in
  const opened = useRef(0)
  useEffect(() => {
    if (!openMiner || opened.current === openMiner.n) return
    const m = mergeable.find(x => x.id === openMiner.id)
    if (!m) return
    opened.current = openMiner.n
    pick(m)
  }, [openMiner, mergeable])   // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="flex justify-center py-24"><Spinner size="xl" label="Loading miners..." /></div>
  if (error) return <ErrorState title="Could not load the miners" message={error} onRetry={refetch} />
  if (mergeable.length === 0) return (
    <div className="max-w-7xl mx-auto rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-12 text-center text-sm text-slate-400">
      No merge recipes yet. Pull <b className="text-slate-200">Merges</b> from its sheet on the admin page.
    </div>
  )

  const search = (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search miner…`}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-10 pr-9 py-2.5 focus:outline-none focus:border-purple-500 placeholder:text-slate-500" />
      {query && <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>}
      {(query || !picked || focused) && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-xl border border-slate-700 bg-tint-140f20 p-1 shadow-xl shadow-black/50"
          onMouseDown={e => e.preventDefault()}>
          {matches.map(m => (
            <button key={m.id} type="button" onClick={() => pick(m)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${m.id === pickedId ? 'bg-purple-500/15' : 'hover:bg-white/5'}`}>
              <MinerThumb miner={m} size={28} /><span className="truncate text-sm text-slate-200">{m.name}</span>
            </button>
          ))}
          {matches.length === 0 && <p className="px-2 py-1.5 text-sm text-slate-400">No miner matches "{query}".</p>}
        </div>
      )}
    </div>
  )

  return picked
    ? <Plan miner={picked} from={from} to={to} discount={discount} owners={owners} search={search}
      setFrom={r => { setFrom(r); remember({ from: r }) }} setTo={r => { setTo(r); remember({ to: r }) }} />
    : <div className="max-w-xl mx-auto px-1 sm:px-4">{search}</div>
}

/* ── the plan for one miner ─────────────────── */

const Rlt = ({ size = 14 }: { size?: number }) => <img src={RC.currencyIcon('rlt')} alt="RLT" style={{ width: size, height: size }} className="inline-block object-contain shrink-0" />
const usd = (x: number) => `$${x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** miner prices by RollerCoin miner_id (each rarity has its own), in RLT or USD */
type Cur = 'RLT' | 'USD'
interface MinerPrice { v: number; c: Cur }
const LS_MPRICES = 'rollertoolkit_miner_prices'
function readMPrices(): Record<string, MinerPrice> {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_MPRICES) ?? '{}') ?? {}
    const out: Record<string, MinerPrice> = {}
    for (const [id, x] of Object.entries(raw)) {
      if (typeof x === 'number') { if (x > 0) out[id] = { v: x, c: 'RLT' } }          // older saves: RLT only
      else if (x && typeof x === 'object' && (x as MinerPrice).v > 0) out[id] = { v: (x as MinerPrice).v, c: (x as MinerPrice).c === 'USD' ? 'USD' : 'RLT' }
    }
    return out
  } catch { return {} }
}
function useMinerPrices(): [Record<string, MinerPrice>, (id: string, p: MinerPrice | null) => void] {
  const [p, setP] = useState<Record<string, MinerPrice>>(readMPrices)
  const set = (id: string, v: MinerPrice | null) => setP(cur => {
    const next = { ...cur }
    if (v && v.v > 0) next[id] = v; else delete next[id]
    try { localStorage.setItem(LS_MPRICES, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  return [p, set]
}

/** an amount split by currency: RLT (parts, merge fees, RLT miners) and USD (USD miners) */
function Money({ r, u, big }: { r: number; u: number; big?: boolean }) {
  const showR = r > 1e-9 || u <= 1e-9
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-x-1.5 tabular-nums">
      {showR && <span className="inline-flex items-center gap-1">{rlt(r)} <Rlt size={big ? 16 : 14} /></span>}
      {showR && u > 1e-9 && <span className="text-slate-500">+</span>}
      {u > 1e-9 && <span>{usd(u)}</span>}
    </span>
  )
}

/** the miner's picture with its rarity in the top-left corner */
function MinerR({ miner, rarity, size = 32, extra, badge }: { miner: Miner; rarity: string; size?: number; extra?: React.ReactNode; badge?: number }) {
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }} title={`${RARITY_LABEL[rarity] ?? rarity} ${miner.name}`}>
      <MinerThumb miner={miner} size={size} />
      <RarityCorner rarity={rarity} size={badge ?? (size >= 40 ? 14 : 12)} extra={extra} />
    </span>
  )
}

/**
 * A miner's picture drawn big in a small slot (put it in a positioned box), with a small rarity badge. The pictures
 * have a lot of empty space, most of it under the art, so it's moved down a tenth of its size to look centred (about
 * 6px for a 1-cell miner, 4px for a 2-cell one). A 1-cell miner's art is about half the picture's width, a 2-cell
 * one's nearly all of it, so the 1-cell ones are drawn bigger.
 */
function BigMinerPic({ miner, rarity, oneCell, twoCell }: { miner: Miner; rarity: string; oneCell: number; twoCell: number }) {
  const wide = miner.cell >= 2
  const size = wide ? twoCell : oneCell
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2" style={{ transform: `translate(-50%, calc(-50% + ${Math.round(size * 0.1)}px))` }}>
      <MinerR miner={miner} rarity={rarity} size={size} badge={10} />
    </span>
  )
}
/** the sizes for a price / owned row (a slot as wide as the part rows') and for a picker tile */
const ROW_PIC = { oneCell: 64, twoCell: 42 }, TILE_PIC = { oneCell: 60, twoCell: 40 }

interface MPlan {
  use: Partial<Record<Rarity, number>>    // owned copies of this miner it uses
  buy: Partial<Record<Rarity, number>>    // copies of this miner to buy
  runs: Partial<Record<Rarity, number>>   // how many times each merge runs
  parts: { id: string; need: number; best: BestPlan | null; cost: number }[]   // best: cheapest buy/merge mix (null: unknown part)
  others: { id: string; need: number; buy: number; price: number }[]   // other miners the recipes need
  minerRlt: number; minerUsd: number      // miners bought, by the currency their price is in
  partsCost: number; fees: number
  total: number                           // RLT and USD added up (1:1), only to compare ways
  unpriced: boolean                       // some part, other miner or merge fee has no price (counted as 0)
}

const inputCls = 'h-9 w-full bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-white tabular-nums focus:outline-none focus:border-purple-500 placeholder:text-slate-600'

function Plan({ miner, from, to, discount, owners, search, setFrom, setTo }: {
  miner: Miner; from: Rarity; to: Rarity; discount: number; owners: Map<string, Owner>; search: React.ReactNode
  setFrom: (r: Rarity) => void; setTo: (r: Rarity) => void
}) {
  const recipeFor = (r: string) => miner.recipes?.[r as keyof typeof miner.recipes] as MergeRecipe | undefined
  const fromOptions = STEPS.filter(r => miner[r]?.power != null || recipeFor(r))
  const fromIdx = STEPS.indexOf(from), toIdx = STEPS.indexOf(to)
  const steps = STEPS.slice(fromIdx + 1, toIdx + 1)
  const chain = STEPS.slice(fromIdx, toIdx + 1)              // from … to
  const missing = steps.filter(r => !recipeFor(r))

  const { inv, setHave, setMany } = useInventory()
  const [prices, setPrices] = usePartPrices()
  const convs = useConverters()
  const [mprices, setMPrice] = useMinerPrices()
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')

  const idOf = (r: string) => miner[r as Rarity]?.market_id ?? ''
  // to pick the cheapest way RLT and USD are compared 1:1 (RollerCoin pegs RLT to $1); totals keep them apart
  const mPrice = (id: string) => (id && mprices[id]?.v) || 0
  const isUsd = (id: string) => mprices[id]?.c === 'USD'
  // a recipe's miners: copies of this miner (merged up the chain) and any other miners (bought or owned)
  const isSelf = (id: string) => { const o = owners.get(id); return !!o && o.miner.id === miner.id && STEPS.indexOf(o.rarity as Rarity) >= fromIdx }
  const selfOf = (r: string) => (recipeFor(r)?.miners ?? []).filter(mi => isSelf(mi.id)).map(mi => ({ r: owners.get(mi.id)!.rarity as Rarity, count: mi.count }))
  const othersOf = (r: string) => (recipeFor(r)?.miners ?? []).filter(mi => !isSelf(mi.id))
  const partsOf = (r: string) => (recipeFor(r)?.parts ?? []).map(p => ({ id: p.id, count: partsAfter(p.count, discount) }))
  const unitMemo = new Map<string, number>()
  const partUnit = (id: string) => {
    if (unitMemo.has(id)) return unitMemo.get(id)!
    const info = PART_IDS[id]
    const bp = info ? bestPartPlan(info.part, info.rarity, 1, prices, {}, discount, convs) : null
    const v = bp?.feasible ? bp.total : partPrice(prices, id)
    unitMemo.set(id, v)
    return v
  }
  const fee1 = (r: string) => { const rc = recipeFor(r); return rc && hasPrice(rc) ? rc.price * (1 - discount) : 0 }

  /**
   * One target miner. mode 'best': at each rarity use what you own, then buy or merge, whichever is cheaper
   * (it can mix). mode = a rarity: buy only at that rarity and merge everything above it.
   */
  const solve = (mode: Rarity | 'best' | 'chain', own: Record<string, number>): MPlan | null => {
    if (missing.length || !steps.length) return null
    const memo = new Map<string, { cost: number; k: number }>()
    const unit = (r: Rarity) => fee1(r)
      + partsOf(r).reduce((s, p) => s + p.count * partUnit(p.id), 0)
      + othersOf(r).reduce((s, mi) => s + mi.count * mPrice(mi.id), 0)
    const have = (r: Rarity) => r === to ? 0 : own[idOf(r)] ?? 0
    const cost = (r: Rarity, n: number): { cost: number; k: number } => {
      if (n <= 0) return { cost: 0, k: 0 }
      const key = `${r}:${n}`, hit = memo.get(key)
      if (hit) return hit
      const i = STEPS.indexOf(r)
      const m = Math.max(0, n - have(r))
      let best = { cost: m ? Infinity : 0, k: 0 }
      if (m) {
        const canMerge = i > fromIdx && !!recipeFor(r)
        const si = mode === 'best' ? -1 : STEPS.indexOf(mode === 'chain' ? from : mode)
        const ks = mode === 'best' ? (canMerge ? Array.from({ length: m + 1 }, (_, k) => k) : [0])
          : i > si ? (canMerge ? [m] : []) : i === si ? [0] : []
        const p = mPrice(idOf(r))
        for (const k of ks) {
          if (m - k > 0 && !p && mode !== 'chain') continue
          let c = (m - k) * p
          if (k > 0) { c += k * unit(r); for (const s of selfOf(r)) c += cost(s.r, k * s.count).cost }
          if (c < best.cost - 1e-12) best = { cost: c, k }
        }
      }
      memo.set(key, best)
      return best
    }
    if (!isFinite(cost(to, 1).cost)) return null

    const plan: MPlan = { use: {}, buy: {}, runs: {}, parts: [], others: [], minerRlt: 0, minerUsd: 0, partsCost: 0, fees: 0, total: 0, unpriced: false }
    const partNeed = new Map<string, number>(), otherNeed = new Map<string, number>()
    const addMiner = (id: string, n: number) => { if (n > 0 && !mPrice(id)) plan.unpriced = true; if (isUsd(id)) plan.minerUsd += n * mPrice(id); else plan.minerRlt += n * mPrice(id) }
    const walk = (r: Rarity, n: number) => {
      if (n <= 0) return
      const u = Math.min(have(r), n)
      if (u) plan.use[r] = (plan.use[r] ?? 0) + u
      const { k } = cost(r, n)
      const b = n - u - k
      if (b) { plan.buy[r] = (plan.buy[r] ?? 0) + b; addMiner(idOf(r), b) }
      if (!k) return
      plan.runs[r] = (plan.runs[r] ?? 0) + k
      plan.fees += k * fee1(r)
      if (!hasPrice(recipeFor(r)!)) plan.unpriced = true
      for (const p of partsOf(r)) partNeed.set(p.id, (partNeed.get(p.id) ?? 0) + p.count * k)
      for (const mi of othersOf(r)) otherNeed.set(mi.id, (otherNeed.get(mi.id) ?? 0) + mi.count * k)
      for (const s of selfOf(r)) walk(s.r, k * s.count)
    }
    walk(to, 1)
    // parts: the cheapest mix of using owned parts, buying and merging lower parts up (highest rarity first,
    // so owned lower parts aren't counted twice)
    const pool: Record<string, number> = { ...inv }
    const order = [...partNeed].sort((a, b) => RARITIES.indexOf(PART_IDS[b[0]]?.rarity as PartRarity) - RARITIES.indexOf(PART_IDS[a[0]]?.rarity as PartRarity))
    plan.parts = order.map(([id, need]) => {
      const info = PART_IDS[id]
      if (!info) {
        const buy = Math.max(0, need - (pool[id] ?? 0)), price = partPrice(prices, id)
        if (buy && !price) plan.unpriced = true
        return { id, need, best: null, cost: buy * price }
      }
      const bp = bestPartPlan(info.part, info.rarity, need, prices, pool, discount, convs)
      if (!bp.feasible) { plan.unpriced = true; return { id, need, best: null, cost: 0 } }
      for (const [r, n] of Object.entries(bp.used)) { const pid = partIdOf(info.part, r as PartRarity); pool[pid] = (pool[pid] ?? 0) - (n ?? 0) }
      plan.fees += bp.fees                       // merging parts up costs merge fees too
      return { id, need, best: bp, cost: bp.partsCost }
    })
    plan.others = [...otherNeed].map(([id, need]) => ({ id, need, buy: Math.max(0, need - (inv[id] ?? 0)), price: mPrice(id) }))
    plan.partsCost = plan.parts.reduce((s, p) => s + p.cost, 0)
    for (const o of plan.others) addMiner(o.id, o.buy)
    plan.total = plan.minerRlt + plan.minerUsd + plan.partsCost + plan.fees
    return plan
  }

  const best = useMemo(() => solve('best', inv), [miner, from, to, owners, discount, inv, prices, mprices, convs]) // eslint-disable-line react-hooks/exhaustive-deps
  // no miner prices (or not enough to buy every step): merge all the way up from "From"
  const chainPlan = useMemo(() => solve('chain', inv), [miner, from, to, owners, discount, inv, prices, mprices, convs]) // eslint-disable-line react-hooks/exhaustive-deps
  const direct = mprices[idOf(to)] ?? null

  // everything the steps can need, for the price and owned lists
  const otherIds = [...new Set(steps.flatMap(r => othersOf(r).map(mi => mi.id)))]
  const partIds = [...new Set(steps.flatMap(r => partsOf(r).map(p => p.id)))]
  // only nudge when no part this miner needs has a price yet (nothing pasted or set)
  const priceRows = PART_TYPES.flatMap(part => {
    const top = Math.max(-1, ...partIds.filter(id => PART_IDS[id]?.part === part).map(id => RARITIES.indexOf(PART_IDS[id].rarity)))
    return RARITIES.slice(1, top + 1).map(r => ({ part, r }))
  })
  const setPartPrice = (part: PartType, r: PartRarity, v: string) => {
    const n = Math.max(0, Number(v) || 0)
    setPrices({ ...prices, [part]: { ...prices[part], [r]: n } })
  }
  const noPartPrices = priceRows.length > 0 && priceRows.every(({ part, r }) => !prices[part]?.[r])

  const sel = 'h-9 w-full rounded-lg bg-tint-0f0b17 border border-slate-700 px-2 text-sm text-white focus:outline-none focus:border-purple-500'
  const applyPaste = () => {
    const parsed = parseBulkPaste(pasteText)
    const kinds = Object.keys(parsed) as PartType[]
    if (!kinds.length) return
    const next = { ...prices }
    for (const k of kinds) next[k] = { ...prices[k], ...parsed[k] }
    setPrices(next); setPasteText(''); setPasteOpen(false)
  }
  const head = (title: string, action?: React.ReactNode) => (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">{title}</span>
      {action && <span className="ml-auto">{action}</span>}
    </div>
  )
  // two columns only when the window (not the screen) is wide enough for them
  const [wide, setWide] = useState(false)
  const measure = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    new ResizeObserver(() => setWide(el.clientWidth >= 820)).observe(el)
  }, [])
  // the left card's width: when it's narrow, the rarity buttons show only their icon (the name is the tooltip)
  const [slim, setSlim] = useState(false)
  const measureLeft = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    new ResizeObserver(() => setSlim(el.clientWidth < 400)).observe(el)
  }, [])
  // From / To in one row of rarities: the merge path from one to the other lights up. A tap below From moves From,
  // above To moves To, and inside the path moves whichever end is closer (To on a tie)
  const canFrom = (r: Rarity) => r !== 'unreal' && fromOptions.includes(r)
  const canTo = (r: Rarity) => STEPS.indexOf(r) > fromIdx && !!recipeFor(r)
  const pickFrom = (r: Rarity) => {
    setFrom(r)
    if (STEPS.indexOf(r) >= toIdx) {
      const next = STEPS.slice(STEPS.indexOf(r) + 1).find(x => recipeFor(x))
      if (next) setTo(next)
    }
  }
  const tapRarity = (r: Rarity) => {
    const i = STEPS.indexOf(r)
    const toFrom = i < fromIdx || (i < toIdx && i - fromIdx < toIdx - i) || (i === fromIdx)
    if (toFrom ? canFrom(r) : !!recipeFor(r) && i > fromIdx) (toFrom ? pickFrom : setTo)(r)
    else if (canFrom(r)) pickFrom(r)
    else if (!!recipeFor(r) && i > fromIdx) setTo(r)
  }
  const endLabel = (label: string, r: Rarity) => (
    <span className="flex items-center gap-1.5 text-[11px] text-slate-400">{label}
      <RarityIcon rarity={r} size={14} /><b className="text-white">{RARITY_LABEL[r]}</b>
    </span>
  )
  const rangeRow = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">{endLabel('From', from)}{endLabel('To', to)}</div>
      <div className="grid grid-cols-6">
        {STEPS.map((r, i) => {
          const end = r === from || r === to, inPath = i >= fromIdx && i <= toIdx
          const ok = canFrom(r) || (!!recipeFor(r) && i > fromIdx)
          return (
            <button key={r} type="button" disabled={!ok} onClick={() => tapRarity(r)} aria-pressed={end} title={RARITY_LABEL[r]}
              className={cn('relative flex items-center justify-center py-1.5 transition',
                // just the icons: the path from From to To in full colour, the rest faded; From and To in a box
                !ok ? 'cursor-not-allowed opacity-20' : inPath ? '' : 'opacity-40 hover:opacity-70')}>
              <span className={cn('grid place-items-center rounded-md border p-1 transition', end ? 'border-purple-400/70 bg-purple-500/15' : 'border-transparent')}>
                <RarityIcon rarity={r} size={slim ? 17 : 18} />
              </span>
              <span className="sr-only">{RARITY_LABEL[r]}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
  const otherPic = (id: string, size = 32) => { const o = owners.get(id); return o ? <MinerR miner={o.miner} rarity={o.rarity} size={size} /> : <span className="text-xs text-slate-400">Miner {id.slice(-6)}</span> }

  return (
    <div ref={measure} className={cn('max-w-7xl mx-auto px-1 sm:px-4 grid gap-5 items-start', wide ? 'grid-cols-[360px_minmax(0,1fr)]' : 'grid-cols-[minmax(0,1fr)]')}>
      {/* ── left: the miner, its rarities, prices, what you own ── */}
      <div ref={measureLeft} className="rounded-2xl border border-slate-800 bg-tint-0c0814 p-4 space-y-5">
        {search}
        <div className="flex items-center gap-4 rounded-xl bg-slate-900/60 p-3">
          <MinerR miner={miner} rarity={to} size={104} extra={<SellIcon sellable={miner.sellable} size={14} />} />
          <div className="min-w-0 space-y-1">
            <h2 className="font-display text-lg font-bold leading-tight text-white">{miner.name}</h2>
            {miner[to]?.power != null && (
              <p className="text-sm tabular-nums text-slate-300"><b className="text-white">{formatHashrate(miner[to]!.power!)}</b>{miner[to]?.bonus != null && <> | <b className="text-white">{miner[to]!.bonus}%</b></>}</p>
            )}
            <p className="text-xs text-slate-400">{miner.cell} cell{miner.cell > 1 ? 's' : ''}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          {head('Target')}
          {rangeRow}
        </div>

        <MinerPrices miner={miner} owners={owners} ids={[...chain.filter(r => idOf(r)).map(idOf), ...otherIds]} mprices={mprices} setMPrice={setMPrice} head={head} />

        {priceRows.length > 0 && (
          <div className="space-y-1.5">
            {head('Part prices', (
              <button type="button" onClick={() => setPasteOpen(o => !o)} title="Paste part prices from RollerCoin's marketplace"
                className={`p-1 transition ${pasteOpen ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
                <Clipboard className="h-4 w-4" />
              </button>
            ))}
            {pasteOpen && (
              <div className="space-y-1.5">
                <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={3} placeholder="Copy the parts list from RollerCoin's marketplace and paste it here"
                  className="w-full resize-y rounded-lg border border-slate-700 bg-tint-0f0b17 p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
                <button type="button" onClick={applyPaste} disabled={!pasteText.trim()} className="h-8 rounded-lg bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40">Read prices</button>
              </div>
            )}
            {/* one per row, like the Parts tab */}
            <div className="space-y-1.5">
              {priceRows.map(({ part, r }) => (
                <label key={`${part}:${r}`} className="flex items-center gap-2" title={`${RARITY_LABELS[r]} ${PART_LABELS[part]}`}>
                  {/* a slot as wide as the miner prices' above, so the price boxes line up */}
                  <span className="grid w-10 shrink-0 place-items-center"><img src={RC.partImage(partIdOf(part, r))} alt="" className="h-8 w-8 object-contain" style={{ imageRendering: 'pixelated' }} /></span>
                  <span className="relative min-w-0 flex-1">
                    <PriceInput value={prices[part]?.[r] || 0} onChange={n => setPartPrice(part, r, String(n))} className={`${inputCls} pr-7 text-right`} />
                    <span className="absolute right-1.5 top-1/2 -translate-y-1/2"><Rlt size={13} /></span>
                  </span>
                </label>
              ))}
            </div>
            {noPartPrices && <p className="text-[11px] text-amber-300/90">No part prices yet: paste them or type them in.</p>}
          </div>
        )}

        <OwnedList title="Owned miners" values={inv} onSet={setHave} items={[
          ...chain.filter(r => r !== to && idOf(r)).map(r => ({ id: idOf(r), label: `${RARITY_LABEL[r]} ${miner.name}`, pic: (size: number) => <MinerR miner={miner} rarity={r} size={size} />,
            slot: (where: 'row' | 'tile') => <BigMinerPic miner={miner} rarity={r} {...(where === 'row' ? ROW_PIC : TILE_PIC)} /> })),
          ...otherIds.map(id => { const o = owners.get(id); return { id, label: o ? `${RARITY_LABEL[o.rarity] ?? o.rarity} ${o.miner.name}` : `Miner ${id.slice(-6)}`, pic: (size: number) => otherPic(id, size),
            slot: o ? (where: 'row' | 'tile') => <BigMinerPic miner={o.miner} rarity={o.rarity} {...(where === 'row' ? ROW_PIC : TILE_PIC)} /> : undefined } }),
        ]} />

        {partIds.length > 0 && (
          <OwnedList title="Owned parts" values={inv} onSet={setHave} paste={{ placeholder: 'Copy your parts from RollerCoin (Storage → parts: rarity, part, quantity) and paste them here', apply: text => {
            const found = parseOwnedParts(text)
            const n = Object.keys(found).length
            if (!n) return 'No parts found. Copy the list with each part\'s rarity, name and quantity.'
            setMany(found)
            return `Updated ${n} part${n > 1 ? 's' : ''}.`
          } }}
            items={partIds.map(id => ({ id, label: partInfo(id).label, pic: (size: number) => <img src={RC.partImage(id)} alt="" style={{ width: size, height: size, imageRendering: 'pixelated' }} className="object-contain" /> }))}
            note={<p className="text-[11px] text-slate-500">Parts and their prices are shared with the Parts tab.</p>} />
        )}
      </div>

      {/* ── right: the best way, then the merges / prices card ── */}
      <div className="space-y-5 min-w-0">
        {missing.length > 0 && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">No recipe for {missing.map(r => RARITY_LABEL[r]).join(', ')} yet, so this plan can't be totalled.</p>
        )}
        {missing.length === 0 && steps.length > 0 && <BestWay best={best ?? chainPlan} priced={!!best} direct={direct} miner={miner} from={from} to={to} owners={owners} discount={discount} />}
        <MergesCard miner={miner} steps={steps} to={to} plan={best && Object.keys(best.runs).length ? best : chainPlan} inv={inv} prices={prices} discount={discount}
          partsOf={partsOf} othersOf={othersOf} selfOf={selfOf} fee1={fee1} hasFee={r => { const rc = recipeFor(r); return !!rc && hasPrice(rc) }} has={r => !!recipeFor(r)} owners={owners} />
      </div>
    </div>
  )
}

/** the cheapest way to one target miner: what to use, buy and merge, then the costs */
function BestWay({ best, priced, direct, miner, from, to, owners, discount }: {
  best: MPlan | null; priced: boolean; direct: MinerPrice | null; miner: Miner; from: Rarity; to: Rarity; owners: Map<string, Owner>; discount: number
}) {
  const list = (m: Partial<Record<Rarity, number>>) => STEPS.filter(r => (m[r] ?? 0) > 0).map(r => [r, m[r]!] as const)
  const used = best ? list(best.use) : [], bought = best ? list(best.buy) : [], merged = best ? list(best.runs) : []
  const othersBuy = best ? best.others.filter(o => o.buy > 0) : []
  const onlyBuysTarget = bought.length === 1 && bought[0][0] === to && !merged.length
  const save = best && direct != null && !onlyBuysTarget ? direct.v - best.total : null
  const saveUsd = !!best && (best.minerUsd > 0 || direct?.c === 'USD')   // mixed currencies: shown in USD (1 RLT = $1)
  const stat = (label: string, r: number, u = 0, bold = false, cls = 'text-slate-200', title?: string) => (
    <div title={title}>
      <p className="text-[11px] text-slate-400">{label}</p>
      <p className={`text-base ${bold ? 'font-bold text-white' : cls}`}><Money r={r} u={u} big /></p>
    </div>
  )
  const powerOf = (r: Rarity) => `${formatHashrate(miner[r]?.power ?? 0)}${miner[r]?.bonus != null ? ` | ${miner[r]!.bonus}%` : ''}`
  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 text-emerald-300" />
        <h3 className="text-sm font-bold text-white">Best way to get</h3>
        <MinerR miner={miner} rarity={to} size={26} />
        <span className="text-sm font-semibold text-white">{RARITY_LABEL[to]} {miner.name}</span>
        <span className="ml-auto flex items-center gap-2 text-xs tabular-nums text-slate-400">
          <RarityIcon rarity={from} size={12} />{powerOf(from)}<ArrowRight className="h-3.5 w-3.5 text-slate-500" /><RarityIcon rarity={to} size={12} /><b className="text-white">{powerOf(to)}</b>
        </span>
      </div>
      {!best ? (
        <p className="text-sm text-amber-300">No recipe to work this out yet.</p>
      ) : <>
        <ul className="space-y-1.5">
          {used.map(([r, n]) => (
            <li key={`own-${r}`} className="flex items-center gap-2 text-sm text-slate-200">
              <Check className="h-4 w-4 text-emerald-400" />Use <b className="tabular-nums text-white">{n.toLocaleString()}</b><MinerR miner={miner} rarity={r} size={24} />you own
            </li>
          ))}
          {bought.map(([r, n]) => (
            <li key={`buy-${r}`} className="flex items-center gap-2 text-sm text-slate-200">
              <ShoppingCart className="h-4 w-4 text-sky-300" />{priced ? 'Buy' : 'Get'} <b className="tabular-nums text-white">{n.toLocaleString()}</b><MinerR miner={miner} rarity={r} size={24} />
              {!priced && <span className="text-xs text-slate-500">add a miner price (+) to compare buying other rarities</span>}
            </li>
          ))}
          {othersBuy.map(o => {
            const ow = owners.get(o.id); return (
              <li key={`oth-${o.id}`} className="flex items-center gap-2 text-sm text-slate-200">
                <ShoppingCart className="h-4 w-4 text-sky-300" />Buy <b className="tabular-nums text-white">{o.buy.toLocaleString()}</b>
                {ow ? <><MinerR miner={ow.miner} rarity={ow.rarity} size={24} /><span className="text-slate-400">{ow.miner.name}</span></> : <span className="text-slate-400">Miner {o.id.slice(-6)}</span>}
              </li>
            )
          })}
          {merged.length > 0 && (
            <li className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
              <Sparkles className="h-4 w-4 text-purple-300" />and merge up into
              {merged.map(([r, n], i) => (
                <span key={r} className="inline-flex items-center gap-1">{i > 0 && <span className="text-slate-600">·</span>}<b className="tabular-nums text-slate-200">{n.toLocaleString()}</b><MinerR miner={miner} rarity={r} size={22} /></span>
              ))}
            </li>
          )}
        </ul>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-2 border-t border-white/10 pt-3">
          {(best.minerRlt > 0 || best.minerUsd > 0) && stat('Miner Cost', best.minerRlt, best.minerUsd)}
          {stat('Parts Cost', best.partsCost)}
          {stat('Merge Fees', best.fees)}
          {stat('Total', best.minerRlt + best.partsCost + best.fees, best.minerUsd, true)}
          {save != null && stat('Saved vs Direct Buy', saveUsd ? 0 : Math.max(0, save), saveUsd ? Math.max(0, save) : 0, false, save > 1e-9 ? 'text-emerald-400' : 'text-slate-400',
            saveUsd ? 'RLT and USD counted 1 RLT = $1' : undefined)}
          {discount > 0 && <p className="ml-auto text-[11px] text-emerald-400">−{Math.round(discount * 100)}% forge discount on parts and fees</p>}
        </div>
        {best.unpriced && <p className="text-[11px] text-amber-300/90">Some miners, parts or merge fees have no price yet, so the real total is higher.</p>}
      </>}
    </div>
  )
}

/** flip card: front = each merge (rarity, power, bonus, parts, fee); back = the cheapest way to get each part */
function MergesCard({ miner, steps, to, plan, inv, prices, discount, partsOf, othersOf, selfOf, fee1, hasFee, has, owners }: {
  miner: Miner; steps: Rarity[]; to: Rarity; plan: MPlan | null
  inv: Record<string, number>; prices: PartPrices; discount: number
  partsOf: (r: string) => { id: string; count: number }[]; othersOf: (r: string) => { id: string; count: number }[]
  selfOf: (r: string) => { r: Rarity; count: number }[]; fee1: (r: string) => number; hasFee: (r: string) => boolean; has: (r: string) => boolean
  owners: Map<string, Owner>
}) {
  const [flipped, setFlipped] = useState(false)
  // only the side showing sets the card's height (the other is laid over it); a wide table scrolls inside the card
  const face = (shown: boolean) => cn('rounded-2xl border border-slate-800 bg-tint-0c0814 p-4 [backface-visibility:hidden]',
    shown ? '[grid-area:1/1] min-w-0' : 'absolute inset-0 overflow-hidden')
  const head = (title: string, note?: string) => (
    <div className="mb-3 flex items-center gap-2">
      <h3 className="text-sm font-bold uppercase tracking-wider text-white">{title}</h3>
      {note && <span className="text-[11px] text-slate-500">{note}</span>}
      <button type="button" onClick={() => setFlipped(f => !f)} title={flipped ? 'Show the merges' : 'Show the prices'}
        className="ml-auto grid h-8 w-8 place-items-center rounded-full border border-purple-400/50 text-purple-200 hover:bg-purple-500/15">
        <Repeat2 className="h-4 w-4" />
      </button>
    </div>
  )
  const th = 'px-2 font-semibold'
  return (
    <div className="min-w-0 [perspective:1600px]">
      <div className={`relative grid grid-cols-[minmax(0,1fr)] transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* front: each merge */}
        <div className={face(!flipped)}>
          {head('Merges', `per merge${discount > 0 ? ` · forge −${Math.round(discount * 100)}%` : ''}`)}
          <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
                <th className="py-1.5 pr-2 text-left font-semibold">Level</th>
                <th className={`${th} text-right`}>Power</th>
                <th className={`${th} text-right`}>Bonus</th>
                <th className={`${th} text-left`}>Parts</th>
                <th className="pl-2 text-right font-semibold">Merge fee</th>
              </tr>
            </thead>
            <tbody>
              {steps.map(r => (
                <tr key={r} className="h-[46px] border-b border-slate-800/60 last:border-0">
                  <td className="pr-2 whitespace-nowrap"><span className="flex items-center gap-2"><RarityIcon rarity={r} size={18} /><span className="text-slate-300">{RARITY_LABEL[r]}</span></span></td>
                  <td className="px-2 text-right tabular-nums text-slate-200 whitespace-nowrap">{formatHashrate(miner[r]?.power ?? 0)}</td>
                  <td className="px-2 text-right tabular-nums text-slate-200 whitespace-nowrap">{miner[r]?.bonus != null ? `${miner[r]!.bonus}%` : '—'}</td>
                  <td className="px-2">
                    {has(r) ? (
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        {selfOf(r).map(s => (
                          <span key={s.r} className="inline-flex items-center gap-1 text-xs"><MinerR miner={miner} rarity={s.r} size={22} /><b className="tabular-nums text-white">{s.count}</b></span>
                        ))}
                        {othersOf(r).map(mi => {
                          const o = owners.get(mi.id); return (
                            <span key={mi.id} className="inline-flex items-center gap-1 text-xs">{o ? <MinerR miner={o.miner} rarity={o.rarity} size={22} /> : <span className="text-slate-400">Miner</span>}<b className="tabular-nums text-white">{mi.count}</b></span>
                          )
                        })}
                        {partsOf(r).map(p => (
                          <span key={p.id} className="inline-flex items-center gap-1 text-xs" title={partInfo(p.id).label}>
                            <img src={RC.partImage(p.id)} alt="" className="h-6 w-6 object-contain" style={{ imageRendering: 'pixelated' }} />
                            <b className="tabular-nums text-white">{p.count.toLocaleString()}</b>
                          </span>
                        ))}
                      </span>
                    ) : <span className="text-xs text-amber-300">No recipe yet</span>}
                  </td>
                  <td className="pl-2 text-right whitespace-nowrap">
                    {has(r) && (hasFee(r)
                      ? <span className="inline-flex items-center gap-1 tabular-nums text-slate-200">{rlt(fee1(r))} <Rlt /></span>
                      : <span className="text-xs text-amber-300">missing</span>)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        {/* back: the cheapest way to get each part the merges need */}
        <div className={cn(face(flipped), '[transform:rotateY(180deg)]')}>
          {head('Parts', `for 1 ${RARITY_LABEL[to]} · cheapest way`)}
          {!plan || !plan.parts.length ? <p className="text-sm text-slate-400">These merges need no parts.</p> : <>
            <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
                  <th className="py-1.5 pr-2 text-left font-semibold">Part</th>
                  <th className={`${th} text-right`}>Needed</th>
                  <th className={`${th} text-right`}>Owned</th>
                  <th className={`${th} text-left`}>Cheapest way</th>
                  <th className={`${th} text-right`}>Cost</th>
                  <th className={`${th} text-right`}>Buying all</th>
                  <th className="pl-2 text-right font-semibold">Saved</th>
                </tr>
              </thead>
              <tbody>
                {plan.parts.map(p => {
                  const info = PART_IDS[p.id]
                  const own = inv[p.id] ?? 0
                  const unit = partPrice(prices, p.id)
                  const direct = info?.rarity !== 'common' && unit ? Math.max(0, p.need - own) * unit : null
                  const cost = p.best ? p.best.partsCost + p.best.fees : null
                  const save = direct != null && cost != null ? direct - cost : null
                  return (
                    <tr key={p.id} className="h-[46px] border-b border-slate-800/60 last:border-0">
                      <td className="pr-2" title={partInfo(p.id).label}><img src={RC.partImage(p.id)} alt="" className="h-7 w-7 object-contain" style={{ imageRendering: 'pixelated' }} /></td>
                      <td className="px-2 text-right tabular-nums font-semibold text-white">{p.need.toLocaleString()}</td>
                      <td className="px-2 text-right tabular-nums text-slate-400">{own ? own.toLocaleString() : '—'}</td>
                      <td className="px-2"><WayChips id={p.id} best={p.best} /></td>
                      <td className="px-2 text-right whitespace-nowrap">{cost != null && <span className="inline-flex items-center gap-1 tabular-nums font-bold text-white">{rlt(cost)} <Rlt /></span>}</td>
                      <td className="px-2 text-right tabular-nums text-slate-400 whitespace-nowrap">{direct != null ? rlt(direct) : '—'}</td>
                      <td className={`pl-2 text-right tabular-nums ${save == null ? 'text-slate-600' : save > 1e-9 ? 'text-emerald-400' : 'text-slate-500'}`}>{save == null ? '—' : rlt(Math.max(0, save))}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
            <p className="mt-2 text-[11px] text-slate-500">
              <Check className="mr-0.5 inline h-3 w-3 text-emerald-400" />use owned · <ShoppingCart className="mx-0.5 inline h-3 w-3 text-sky-300" />buy · <Sparkles className="mx-0.5 inline h-3 w-3 text-purple-300" />merge up.
              Cost includes the part merge fees. Owned parts are used first, from the highest rarity down.
            </p>
          </>}
        </div>
      </div>
    </div>
  )
}

/**
 * Miner prices copied from RollerCoin's marketplace list: name ("Epic Hokusai"), "1.719 Ph/s | 2.32%",
 * "Quantity: 5", "From", "10.4895 RLT". Copied as links, each line carries the miner's market id
 * (…/marketplace/buy/miner/<id>), which is used directly; as plain text the miner is found by its name
 * and the rarity whose power (and bonus) match.
 */
const RARITY_WORD = /^(common|uncommon|rare|epic|legendary|unreal|legacy)\s+/i
const normN = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
function parseMarketPrices(text: string, owners: Map<string, Owner>): { id: string; price: number }[] {
  const out = new Map<string, number>()
  const priceOf = (t: string) => { const m = t.replace(/,/g, '').match(/([\d.]+)\s*RLT\b/i); return m ? parseFloat(m[1]) : null }
  // 1. links: group the lines by market id
  const links = [...text.matchAll(/\[([^\]]*)\]\(https?:\/\/(?:www\.)?rollercoin\.com\/marketplace\/buy\/miner\/([0-9a-f]{24})[^)]*\)/gi)]
  if (links.length) {
    const byId = new Map<string, string[]>()
    for (const [, label, id] of links) byId.set(id, [...(byId.get(id) ?? []), label])
    for (const [id, labels] of byId) { const p = labels.map(priceOf).find(v => v != null); if (p != null && p > 0) out.set(id, p) }
    return [...out].map(([id, price]) => ({ id, price }))
  }
  // 2. plain text: name, power | bonus, price
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  type Draft = { name: string; power?: number; bonus?: number; price?: number }
  const drafts: Draft[] = []
  let cur: Draft | null = null
  for (const line of lines) {
    const pr = priceOf(line)
    if (pr != null) { if (cur) cur.price = pr; continue }
    const hm = line.replace(/,/g, '').match(/([\d.]+)\s*([gtpez])h\s*\/\s*s/i)
    if (hm) {
      if (cur) {
        cur.power = parseFloat(hm[1]) * ({ g: 1, t: 1e3, p: 1e6, e: 1e9, z: 1e12 } as Record<string, number>)[hm[2].toLowerCase()]
        const b = line.split('|')[1]?.match(/([\d.]+)\s*%/); if (b) cur.bonus = parseFloat(b[1])
      }
      continue
    }
    if (/^(quantity|from|product\w*|productrating.*|sold|buy|price)\b/i.test(line) || !/[a-z]/i.test(line)) continue
    cur = { name: line }; drafts.push(cur)
  }
  const entries = [...owners.entries()]
  for (const d of drafts) {
    if (d.price == null || d.power == null) continue
    const word = d.name.match(RARITY_WORD)?.[1]?.toLowerCase()
    const base = normN(d.name.replace(RARITY_WORD, ''))
    const same = entries.filter(([, o]) => normN(o.miner.name) === base)
    // the rarity whose power is closest (within 1%), the named rarity first on a tie
    let best: { id: string; diff: number } | null = null
    for (const [id, o] of same) {
      const r = (o.miner as any)[o.rarity]
      if (r?.power == null) continue
      let diff = Math.abs(r.power - d.power) / Math.max(1, d.power)
      if (d.bonus != null && r.bonus != null && Math.abs(r.bonus - d.bonus) > 0.01) diff += 0.5
      if (word && o.rarity !== word) diff += 0.001
      if (diff < 0.01 && (!best || diff < best.diff)) best = { id, diff }
    }
    if (best) out.set(best.id, d.price)
  }
  return [...out].map(([id, price]) => ({ id, price }))
}

/** the miner prices you've added: "+" opens a small form (which miner/rarity, RLT or USD, price) */
function MinerPrices({ miner, owners, ids, mprices, setMPrice, head }: {
  miner: Miner; owners: Map<string, Owner>; ids: string[]
  mprices: Record<string, MinerPrice>; setMPrice: (id: string, p: MinerPrice | null) => void
  head: (title: string, action?: React.ReactNode) => React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState('')
  const [cur, setCur] = useState<Cur>('RLT')
  const [val, setVal] = useState('')
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteMsg, setPasteMsg] = useState<string | null>(null)
  const readPaste = () => {
    const found = parseMarketPrices(pasteText, owners)
    for (const f of found) setMPrice(f.id, { v: f.price, c: 'RLT' })
    const here = found.filter(f => ids.includes(f.id)).length
    if (found.length) { setPasteText(''); setPasteOpen(false) }
  }
  const pic = (id: string, size = 32) => {
    const o = owners.get(id)
    return o ? <MinerR miner={o.miner} rarity={o.rarity} size={size} /> : <MinerThumb miner={miner} size={size} />
  }
  const bigPic = (id: string, sizes: { oneCell: number; twoCell: number }) => {
    const o = owners.get(id)
    return o ? <BigMinerPic miner={o.miner} rarity={o.rarity} {...sizes} /> : <span className="absolute inset-0 grid place-items-center">{pic(id, 30)}</span>
  }
  const nameOf = (id: string) => { const o = owners.get(id); return o ? `${RARITY_LABEL[o.rarity] ?? o.rarity}${o.miner.id === miner.id ? '' : ` ${o.miner.name}`}` : id.slice(-6) }
  const edit = (id: string) => {
    const p = mprices[id]
    setPick(id); setCur(p?.c ?? 'RLT'); setVal(p ? String(p.v) : ''); setOpen(true)
  }
  const add = () => edit(ids.find(id => !mprices[id]) ?? ids[0] ?? '')
  const save = () => {
    const v = Number(val)
    if (!pick || !(v > 0)) return
    setMPrice(pick, { v, c: cur }); setOpen(false); setVal('')
  }
  const priced = ids.filter(id => mprices[id])
  const seg = (c: Cur) => (
    <button type="button" onClick={() => setCur(c)} aria-pressed={cur === c}
      className={`h-9 px-3 text-xs font-bold transition ${cur === c ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'}`}>{c}</button>
  )

  return (
    <div className="space-y-1.5">
      {head('Prices', (
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => { setPasteOpen(o => !o); setPasteMsg(null) }} title="Paste prices from RollerCoin's marketplace"
            className={`p-1 transition ${pasteOpen ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
            <Clipboard className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => (open ? setOpen(false) : add())} title={open ? 'Close' : 'Add a price'}
            className={`p-1 transition ${open ? 'text-purple-300' : 'text-slate-400 hover:text-white'}`}>
            {open ? <X className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}
          </button>
        </span>
      ))}
      {pasteOpen && (
        <div className="space-y-1.5">
          <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} rows={3} placeholder="Search the miner on RollerCoin's marketplace, select the list (name, power, price) and paste it here"
            className="w-full resize-y rounded-lg border border-slate-700 bg-tint-0f0b17 p-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-purple-500 placeholder:text-slate-600" />
          <button type="button" onClick={readPaste} disabled={!pasteText.trim()} className="h-8 rounded-lg bg-purple-600 px-3 text-xs font-semibold text-white hover:bg-purple-500 disabled:opacity-40">Read prices</button>
        </div>
      )}
      {pasteMsg && <p className="text-[11px] text-emerald-300/90">{pasteMsg}</p>}

      {open && (
        <div className="space-y-2 rounded-xl border border-purple-500/30 bg-purple-500/5 p-2.5">
          <div className="flex flex-wrap gap-1.5">
            {ids.map(id => (
              <button key={id} type="button" onClick={() => edit(id)} title={nameOf(id)} aria-pressed={pick === id}
                className={`relative h-11 w-11 overflow-hidden rounded-lg border transition ${pick === id ? 'border-purple-400/70 bg-purple-500/20' : 'border-slate-800 hover:border-slate-600'}`}>
                {bigPic(id, TILE_PIC)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex overflow-hidden rounded-lg border border-slate-700 bg-tint-0f0b17">{seg('RLT')}{seg('USD')}</div>
            <span className="relative flex-1">
              {cur === 'USD' && <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">$</span>}
              <input type="number" min={0} step={stepFor(val)} value={val} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save() }} placeholder="Price" autoFocus
                className={`${inputCls} text-right ${cur === 'USD' ? 'pl-6' : 'pr-8'}`} />
              {cur === 'RLT' && <span className="absolute right-2 top-1/2 -translate-y-1/2"><Rlt /></span>}
            </span>
            <button type="button" onClick={save} disabled={!pick || !(Number(val) > 0)}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-purple-600 text-white hover:bg-purple-500 disabled:opacity-40" title="Save price">
              <Check className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {priced.map(id => (
        <div key={id} className="flex items-center gap-2" title={nameOf(id)}>
          {/* drawn big (BigMinerPic) in a slot as wide as the part prices', so their price boxes line up */}
          <span className="relative h-9 w-10 shrink-0">{bigPic(id, ROW_PIC)}</span>
          {/* a normal price box in its currency (RLT icon or $); the currency is set when adding */}
          <span className="relative flex-1">
            {mprices[id].c === 'USD' && <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">$</span>}
            <PriceInput value={mprices[id].v} onChange={v => { if (v > 0) setMPrice(id, { v, c: mprices[id].c }) }}
              className={`${inputCls} text-right ${mprices[id].c === 'USD' ? 'pl-6' : 'pr-8'}`} />
            {mprices[id].c === 'RLT' && <span className="absolute right-2 top-1/2 -translate-y-1/2"><Rlt /></span>}
          </span>
          <button type="button" onClick={() => setMPrice(id, null)} title="Remove this price" className="p-1 text-slate-500 hover:text-red-400"><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      {!priced.length && !open && <p className="text-[11px] text-slate-500">No prices yet: press + to add one.</p>}
    </div>
  )
}

/** the cheapest way to get one part: owned, bought, merged up (like the Parts tab) */
function WayChips({ id, best }: { id: string; best: BestPlan | null }) {
  const info = PART_IDS[id]
  const list = (m: Partial<Record<PartRarity, number>>) => RARITIES.filter(r => (m[r] ?? 0) > 0).map(r => [r, m[r]!] as const)
  const chip = (key: string, icon: React.ReactNode, n: number, r: PartRarity) => (
    <span key={key} className="inline-flex items-center gap-1">{icon}<b className="tabular-nums text-slate-100">{n.toLocaleString()}</b>
      {info && <img src={RC.partImage(partIdOf(info.part, r))} alt="" title={`${RARITY_LABELS[r]} ${PART_LABELS[info.part]}`} style={{ width: 20, height: 20, imageRendering: 'pixelated' }} className="object-contain" />}
    </span>
  )
  if (!best) return <span className="text-xs text-amber-300/90">{info?.rarity === 'common' ? "Commons aren't sold: add the ones you own" : 'Add part prices'}</span>
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {list(best.used).map(([r, n]) => chip(`u${r}`, <Check className="h-3.5 w-3.5 text-emerald-400" />, n, r))}
      {list(best.buy).map(([r, n]) => chip(`b${r}`, <ShoppingCart className="h-3.5 w-3.5 text-sky-300" />, n, r))}
      {list(best.crafted).map(([r, n]) => chip(`c${r}`, <Sparkles className="h-3.5 w-3.5 text-purple-300" />, n, r))}
    </span>
  )
}
