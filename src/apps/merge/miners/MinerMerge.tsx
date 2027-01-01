import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Search, ArrowRight, X, Clipboard, Sparkles, ShoppingCart, Check, Repeat2, Plus } from 'lucide-react'
import { OwnedList } from '../OwnedList'
import { PriceInput, stepFor } from '../PriceInput'
import { parseOwnedParts, usePartPrices, useInventory, partPrice, parseBulkPaste, partIdOf, saleValue } from '../partsShared'
import type { PartType, PartRarity } from '../../../types'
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
// "count owned parts at their value": the same choice as the Parts tab's "Consider selling owned parts"
const LS_SELL = 'roller_parts_consider_selling'
const LS_MINER_WAY = 'rollertoolkit_merge_miner_way'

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

export default function MinerMerge({ forgeLevel, openMiner }: { forgeLevel: number; openMiner?: { id: string; rarity?: string; n: number } | null }) {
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

  // rarity (opened from Miner Collection on one rarity): merged up to it, from the start; a rarity nothing merges into
  // (Common) starts there instead
  const pick = (m: Miner, rarity?: string) => {
    let { f, t } = range(m)
    const r = rarity as Rarity | undefined
    if (r && STEPS.includes(r)) {
      if (m.recipes?.[r as keyof typeof m.recipes] && STEPS.indexOf(r) > STEPS.indexOf(f)) t = r
      else if (STEPS.indexOf(r) < STEPS.indexOf(t) && m[r]?.power != null) f = r
    }
    setPickedId(m.id); setFrom(f); setTo(t); setQuery('')
    ;(document.activeElement as HTMLElement | null)?.blur()   // close the list
    remember({ id: m.id, from: f, to: t })
  }
  // sent here from the taskbar search or Miner Collection: that miner (and rarity), once the list is in
  const opened = useRef(0)
  useEffect(() => {
    if (!openMiner || opened.current === openMiner.n) return
    const m = mergeable.find(x => x.id === openMiner.id)
    if (!m) return
    opened.current = openMiner.n
    pick(m, openMiner.rarity)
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
/** a miner in the Merges table: a slot about as big as a part's picture, the miner's art filling it */
function MergeMinerPic({ miner, rarity }: { miner: Miner; rarity: string }) {
  return <span className="relative inline-block h-9 w-14 shrink-0"><BigMinerPic miner={miner} rarity={rarity} oneCell={64} twoCell={50} /></span>
}

interface MPlan {
  use: Partial<Record<Rarity, number>>    // owned copies of this miner it uses
  buy: Partial<Record<Rarity, number>>    // copies of this miner to buy
  runs: Partial<Record<Rarity, number>>   // how many times each merge runs
  // each part: owned ones used first (use), the rest bought at the market price (buy, cost); worth: what the owned
  // ones used would sell for (only with "count owned parts at their value" on)
  parts: { id: string; need: number; use: number; buy: number; price: number; cost: number; worth: number }[]
  others: { id: string; need: number; buy: number; price: number }[]   // other miners the recipes need
  minerRlt: number; minerUsd: number      // miners bought, by the currency their price is in
  partsCost: number; fees: number
  ownedWorth: number                      // the owned parts used, at what they'd sell for (0 unless counted)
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
  const target = to
  const steps = STEPS.slice(fromIdx + 1, toIdx + 1)
  const chain = STEPS.slice(fromIdx, toIdx + 1)              // from … to
  const missing = steps.filter(r => !recipeFor(r))

  const { inv, setHave, setMany } = useInventory()
  const [prices, setPrices] = usePartPrices()
  const [mprices, setMPrice] = useMinerPrices()
  const [sellOn, setSellOn] = useState(() => { try { return localStorage.getItem(LS_SELL) === '1' } catch { return false } })
  const toggleSell = () => setSellOn(v => { try { localStorage.setItem(LS_SELL, v ? '0' : '1') } catch { /* ignore */ } return !v })
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')

  const idOf = (r: string) => miner[r as Rarity]?.market_id ?? ''
  // to pick the cheapest way RLT and USD are compared 1:1 (RollerCoin pegs RLT to $1); totals keep them apart
  const mPrice = (id: string) => (id && mprices[id]?.v) || 0
  const isUsd = (id: string) => mprices[id]?.c === 'USD'
  // a recipe's miners: copies of this miner (merged up the chain) and any other miners (bought or owned)
  // the rarity a recipe miner is this miner at (merged up the chain), or null for another miner. A miner id the
  // database doesn't know (a new miner whose higher rarities aren't listed yet) is this miner one rarity down,
  // when the recipe has no copy of this miner it does know
  const selfRarity = (id: string, r: string): Rarity | null => {
    const o = owners.get(id)
    if (o) return o.miner.id === miner.id && STEPS.indexOf(o.rarity as Rarity) >= fromIdx ? o.rarity as Rarity : null
    const rc = recipeFor(r)?.miners ?? []
    if (rc.some(mi => owners.get(mi.id)?.miner.id === miner.id)) return null
    const below = STEPS[STEPS.indexOf(r as Rarity) - 1]
    return below && STEPS.indexOf(below) >= fromIdx ? below : null
  }
  const selfOf = (r: string) => (recipeFor(r)?.miners ?? []).flatMap(mi => { const sr = selfRarity(mi.id, r); return sr ? [{ r: sr, count: mi.count }] : [] })
  const othersOf = (r: string) => (recipeFor(r)?.miners ?? []).filter(mi => !selfRarity(mi.id, r))
  const partsOf = (r: string) => (recipeFor(r)?.parts ?? []).map(p => ({ id: p.id, count: partsAfter(p.count, discount) }))
  // a part costs its marketplace price (no merging parts up here; the Parts tab does that)
  const partUnit = (id: string) => partPrice(prices, id)
  const fee1 = (r: string) => { const rc = recipeFor(r); return rc && hasPrice(rc) ? rc.price * (1 - discount) : 0 }
  // an owned miner counted at its value: what it would sell for (its price ÷ 1.05, the marketplace's 5% fee)
  const worthOf = (id: string) => mPrice(id) / 1.05
  // one merge's parts at a rarity: owned ones first (free, or at what they'd sell for with the option on), the rest
  // at their price; miss: some part to buy has no price
  const stepParts = (r: string) => {
    let v = 0, miss = false
    for (const p of partsOf(r)) {
      const info = PART_IDS[p.id], price = partPrice(prices, p.id)
      const use = Math.min(p.count, Math.max(0, inv[p.id] ?? 0)), buy = p.count - use
      if (buy && !price) miss = true
      v += buy * price + (sellOn && info ? use * saleValue(prices, info.part, info.rarity) : 0)
    }
    return { v, miss }
  }

  /**
   * One target miner (To, or another rarity of the path). mode 'best': at each rarity use what you own, then buy or
   * merge, whichever is cheaper (it can mix). mode = a rarity: buy only at that rarity and merge everything above it.
   * With "count what you own at its value" on, owned copies used count at what they'd sell for.
   */
  const solve = (mode: Rarity | 'best' | 'chain', own: Record<string, number>, to: Rarity = target): MPlan | null => {
    const tIdx = STEPS.indexOf(to)
    if (tIdx <= fromIdx || STEPS.slice(fromIdx + 1, tIdx + 1).some(r => !recipeFor(r))) return null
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
      const owned = sellOn ? Math.min(have(r), n) * worthOf(idOf(r)) : 0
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
      best = { cost: best.cost + owned, k: best.k }
      memo.set(key, best)
      return best
    }
    if (!isFinite(cost(to, 1).cost)) return null

    const plan: MPlan = { use: {}, buy: {}, runs: {}, parts: [], others: [], minerRlt: 0, minerUsd: 0, partsCost: 0, fees: 0, ownedWorth: 0, total: 0, unpriced: false }
    const partNeed = new Map<string, number>(), otherNeed = new Map<string, number>()
    const addMiner = (id: string, n: number) => { if (n > 0 && !mPrice(id)) plan.unpriced = true; if (isUsd(id)) plan.minerUsd += n * mPrice(id); else plan.minerRlt += n * mPrice(id) }
    const walk = (r: Rarity, n: number) => {
      if (n <= 0) return
      const u = Math.min(have(r), n)
      if (u) { plan.use[r] = (plan.use[r] ?? 0) + u; if (sellOn) plan.ownedWorth += u * worthOf(idOf(r)) }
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
    // parts: the ones you own first, the rest bought at the marketplace price
    plan.parts = [...partNeed].sort((a, b) => RARITIES.indexOf(PART_IDS[b[0]]?.rarity as PartRarity) - RARITIES.indexOf(PART_IDS[a[0]]?.rarity as PartRarity))
      .map(([id, need]) => {
        const info = PART_IDS[id], price = partPrice(prices, id)
        const use = Math.min(need, Math.max(0, inv[id] ?? 0)), buy = need - use
        if (buy && !price) plan.unpriced = true
        const worth = sellOn && info ? use * saleValue(prices, info.part, info.rarity) : 0
        return { id, need, use, buy, price, cost: buy * price, worth }
      })
    plan.others = [...otherNeed].map(([id, need]) => ({ id, need, buy: Math.max(0, need - (inv[id] ?? 0)), price: mPrice(id) }))
    plan.partsCost = plan.parts.reduce((s, p) => s + p.cost, 0)
    plan.ownedWorth += plan.parts.reduce((s, p) => s + p.worth, 0)
    for (const o of plan.others) addMiner(o.id, o.buy)
    plan.total = plan.minerRlt + plan.minerUsd + plan.partsCost + plan.fees + plan.ownedWorth
    return plan
  }

  const best = useMemo(() => solve('best', inv), [miner, from, to, owners, discount, inv, prices, mprices, sellOn]) // eslint-disable-line react-hooks/exhaustive-deps
  // no miner prices (or not enough to buy every step): merge all the way up from "From"
  const chainPlan = useMemo(() => solve('chain', inv), [miner, from, to, owners, discount, inv, prices, mprices, sellOn]) // eslint-disable-line react-hooks/exhaustive-deps
  const direct = mprices[idOf(to)] ?? null

  // a row per merge of the path (From itself has no merge, so no row; its price, set on the left, still counts): this
  // merge's parts and fee, the miner's price, and the cheapest way to have one at that rarity (owned copies, buying,
  // merging up; it can mix), with its cost per Eh/s of power
  // the Merges table's Miners cost: the copies below at their cheapest way (bought, or merged up when cheaper) or just
  // at their marketplace price
  const [minerWay, setMinerWayState] = useState<'best' | 'market'>(() => { try { return localStorage.getItem(LS_MINER_WAY) === 'best' ? 'best' : 'market' } catch { return 'market' } })
  const setMinerWay = (v: 'best' | 'market') => { setMinerWayState(v); try { localStorage.setItem(LS_MINER_WAY, v) } catch { /* ignore */ } }
  const levelRows = useMemo((): LevelRow[] => {
  // what one copy at each rarity costs: its price, or (cheapest way) merging it up when that's cheaper (From: its price)
  const unit = new Map<Rarity, Cost>()
  const fromPrice = mPrice(idOf(from))
  if (fromPrice) unit.set(from, { v: fromPrice, miss: false })
  return steps.map(r => {
    const rc = recipeFor(r)
    const parts = rc ? stepParts(r) : null
    const fee = rc ? { v: fee1(r), miss: !hasPrice(rc) } : null
    // the miners this merge uses: the copies below at their market cost, other miners at their price
    let minersCost: Cost | null = null
    if (rc) {
      let v = 0, miss = false
      for (const sf of selfOf(r)) { const u = unit.get(sf.r); if (u) { v += sf.count * u.v; miss = miss || u.miss } else miss = true }
      for (const mi of othersOf(r)) { const p = mPrice(mi.id); if (p) v += mi.count * p; else miss = true }
      minersCost = { v, miss }
    }
    const total = minersCost && parts && fee ? { v: minersCost.v + parts.v + fee.v, miss: minersCost.miss || parts.miss || fee.miss } : null
    const buyP = mPrice(idOf(r))
    const cheaper = minerWay === 'market' ? (buyP ? { v: buyP, miss: false } : null)
      : total && (!buyP || total.v < buyP) ? total : buyP ? { v: buyP, miss: false } : total
    if (cheaper) unit.set(r, cheaper)
    const price = mprices[idOf(r)] ?? null
    // without enough miner prices to compare: merge all the way up from From (like the Best way box)
    const plan = solve('best', inv, r) ?? solve('chain', inv, r)
    const final = plan ? { r: plan.minerRlt + plan.partsCost + plan.fees + plan.ownedWorth, u: plan.minerUsd, miss: plan.unpriced }
      : price?.v ? { r: price.c === 'USD' ? 0 : price.v, u: price.c === 'USD' ? price.v : 0, miss: false } : null
    const way = plan ? ((plan.runs[r] ?? 0) > 0 ? 'merge' as const : (plan.buy[r] ?? 0) > 0 ? 'buy' as const : null) : price?.v ? 'buy' as const : null
    const power = miner[r]?.power ?? 0
    return { r, parts, fee, minersCost, total, totalPerEh: total && power > 0 ? total.v / (power / 1e9) : null,
      buyPerEh: buyP && power > 0 ? buyP / (power / 1e9) : null,
      price, final, way, perEh: final && power > 0 ? (final.r + final.u) / (power / 1e9) : null }
  })
  }, [miner, from, to, owners, discount, inv, prices, mprices, sellOn, minerWay]) // eslint-disable-line react-hooks/exhaustive-deps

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
  // From and To in one row. Tap From or To to unselect it, then tap any rarity to put that end there. Without an end
  // unselected, a tap below From moves From and a tap above To moves To (inside the path does nothing)
  const canFrom = (r: Rarity) => r !== 'unreal' && fromOptions.includes(r)
  const canTo = (r: Rarity) => STEPS.indexOf(r) > fromIdx && !!recipeFor(r)
  const [open, setOpen] = useState<'from' | 'to' | null>(null)     // the end that was unselected
  const pickFrom = (r: Rarity) => {
    setFrom(r)
    if (STEPS.indexOf(r) >= toIdx) {
      const next = STEPS.slice(STEPS.indexOf(r) + 1).find(x => recipeFor(x))
      if (next) setTo(next)
    }
  }
  const tapRarity = (r: Rarity) => {
    const i = STEPS.indexOf(r)
    if (open === null && r === from) return setOpen('from')
    if (open === null && r === to) return setOpen('to')
    if (open === 'from' && r === from) return setOpen(null)        // tapped again: keep it
    if (open === 'to' && r === to) return setOpen(null)
    if (open === 'from') { if (canFrom(r)) { pickFrom(r); setOpen(null) } return }
    if (open === 'to') { if (canTo(r)) { setTo(r); setOpen(null) } return }
    if (i < fromIdx && canFrom(r)) pickFrom(r)
    else if (i > toIdx && canTo(r)) setTo(r)
  }
  const pickable = (r: Rarity) => open === 'from' ? canFrom(r) : open === 'to' ? canTo(r) : canFrom(r) || canTo(r)
  const endLabel = (label: string, r: Rarity, waiting: boolean) => (
    <span className="flex items-center gap-1.5 text-[11px] text-slate-400">{label}
      {waiting ? <span className="text-purple-300">tap a rarity</span> : <><RarityIcon rarity={r} size={14} /><b className="text-white">{RARITY_LABEL[r]}</b></>}
    </span>
  )
  const rangeRow = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">{endLabel('From', from, open === 'from')}{endLabel('To', to, open === 'to')}</div>
      <div className="grid grid-cols-6">
        {STEPS.map((r, i) => {
          const end = (r === from && open !== 'from') || (r === to && open !== 'to'), inPath = i >= fromIdx && i <= toIdx
          const ok = pickable(r) || r === from || r === to
          return (
            <button key={r} type="button" disabled={!ok} onClick={() => tapRarity(r)} aria-pressed={end}
              title={r === from && !open ? `Change From (${RARITY_LABEL[r]})` : r === to && !open ? `Change To (${RARITY_LABEL[r]})` : open ? `${open === 'from' ? 'From' : 'To'} ${RARITY_LABEL[r]}` : RARITY_LABEL[r]}
              className={cn('relative flex items-center justify-center py-1.5 transition',
                // the path from From to To in full colour, the rest faded; From and To in a box; while an end is
                // unselected, the rarities it can go to stand out
                !ok ? 'cursor-not-allowed opacity-20' : open ? (pickable(r) ? 'hover:opacity-100' : 'opacity-30') : inPath ? '' : 'opacity-40 hover:opacity-70')}>
              <span className={cn('grid place-items-center rounded-md border p-1 transition',
                end ? 'border-purple-400/70 bg-purple-500/15' : open && pickable(r) ? 'border-dashed border-purple-400/40' : 'border-transparent')}>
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
                  {/* a slot as wide as the miner prices' above, so the price boxes line up; the picture opens the
                      part's marketplace page */}
                  <a href={RC.partMarket(partIdOf(part, r))} target="_blank" rel="noopener noreferrer" title={`${RARITY_LABELS[r]} ${PART_LABELS[part]} on RollerCoin's marketplace`}
                    className="grid w-10 shrink-0 place-items-center rounded transition hover:brightness-125"><img src={RC.partImage(partIdOf(part, r))} alt="" className="h-8 w-8 object-contain" style={{ imageRendering: 'pixelated' }} /></a>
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
        {partIds.length > 0 && (
          <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-300" title="Owned parts and miners are used first. Turn this on to count them at what they'd sell for on the marketplace (their price ÷ 1.05, after the 5% fee), so the costs show what using them costs you. The same choice as the Parts tab's">
            <input type="checkbox" checked={sellOn} onChange={toggleSell} className="mt-0.5 h-3.5 w-3.5 accent-purple-500" />
            <span>Count owned parts and miners at their value <span className="text-slate-500">(5% fee)</span></span>
          </label>
        )}
      </div>

      {/* ── right: the best way, then the merges / prices card ── */}
      <div className="space-y-5 min-w-0">
        {missing.length > 0 && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">No recipe for {missing.map(r => RARITY_LABEL[r]).join(', ')} yet, so this plan can't be totalled.</p>
        )}
        {missing.length === 0 && steps.length > 0 && <BestWay best={best ?? chainPlan} priced={!!best} direct={direct} miner={miner} from={from} to={to} owners={owners} discount={discount} />}
        <MergesCard miner={miner} steps={steps} discount={discount} levelRows={levelRows} minerWay={minerWay} setMinerWay={setMinerWay}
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
          {best.ownedWorth > 0 && stat('Owned Value', best.ownedWorth, 0, false, 'text-slate-200', "What the owned parts and miners it uses would sell for (after the 5% fee)")}
          {stat('Total', best.minerRlt + best.partsCost + best.fees + best.ownedWorth, best.minerUsd, true)}
          {save != null && stat('Saved vs Direct Buy', saveUsd ? 0 : Math.max(0, save), saveUsd ? Math.max(0, save) : 0, false, save > 1e-9 ? 'text-emerald-400' : 'text-slate-400',
            saveUsd ? 'RLT and USD counted 1 RLT = $1' : undefined)}
          {discount > 0 && <p className="ml-auto text-[11px] text-emerald-400">−{Math.round(discount * 100)}% forge discount on parts and fees</p>}
        </div>
        {best.unpriced && <p className="text-[11px] text-amber-300/90">Some miners, parts or merge fees have no price yet, so the real total is higher.</p>}
      </>}
    </div>
  )
}

type Cost = { v: number; miss: boolean }
/** a fair price for power: RLT per Eh/s of a miner's power (the marketplace sells it for about 2–3 now; change as prices move) */
const FAIR_RLT_PER_EH = 5

interface LevelRow {
  r: Rarity
  parts: Cost | null; fee: Cost | null              // this merge's parts (owned first) and fee
  minersCost: Cost | null                           // the miners it uses: the copies below at their market cost (bought,
                                                    // or merged up when cheaper), other miners at their price
  total: Cost | null                                // miners + parts + fee: one merge, all in
  totalPerEh: number | null                         // that total per Eh/s of power
  buyPerEh: number | null                           // buying one at this rarity instead, per Eh/s (if it has a price)
  price: MinerPrice | null                          // the miner's price, if entered
  final: { r: number; u: number; miss: boolean } | null   // the cheapest way to have one at this rarity
  way: 'buy' | 'merge' | null
  perEh: number | null                              // final cost per Eh/s of power (RLT and USD 1:1)
}

/** flip card: front = each merge (rarity, power, bonus, miners, parts, fee); back = the costs at each rarity */
function MergesCard({ miner, steps, discount, levelRows, minerWay, setMinerWay, partsOf, othersOf, selfOf, fee1, hasFee, has, owners }: {
  miner: Miner; steps: Rarity[]; discount: number; levelRows: LevelRow[]
  minerWay: 'best' | 'market'; setMinerWay: (v: 'best' | 'market') => void
  partsOf: (r: string) => { id: string; count: number }[]; othersOf: (r: string) => { id: string; count: number }[]
  selfOf: (r: string) => { r: Rarity; count: number }[]; fee1: (r: string) => number; hasFee: (r: string) => boolean; has: (r: string) => boolean
  owners: Map<string, Owner>
}) {
  const [flipped, setFlipped] = useState(false)
  // only the side showing sets the card's height (the other is laid over it); a wide table scrolls inside the card
  const face = (shown: boolean) => cn('rounded-2xl border border-slate-800 bg-tint-0c0814 p-4 [backface-visibility:hidden]',
    shown ? '[grid-area:1/1] min-w-0' : 'absolute inset-0 overflow-hidden')
  const head = (title: string, note?: string, control?: React.ReactNode) => (
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <h3 className="text-sm font-bold uppercase tracking-wider text-white">{title}</h3>
      {note && <span className="text-[11px] text-slate-500">{note}</span>}
      {control && <span className="ml-auto">{control}</span>}
      <button type="button" onClick={() => setFlipped(f => !f)} title={flipped ? 'Show the merges' : 'Show the prices'}
        className={`${control ? '' : 'ml-auto '}grid h-8 w-8 place-items-center rounded-full border border-purple-400/50 text-purple-200 hover:bg-purple-500/15`}>
        <Repeat2 className="h-4 w-4" />
      </button>
    </div>
  )
  const th = 'px-2 font-semibold'
  // a column with content: exactly as wide as its widest value; a spacer between two columns: an equal share of the
  // room left over (at least 24px); 16px at each edge. A heading is laid over its column without widening it, centred
  // between where the column's values start and end
  const cell = 'w-px whitespace-nowrap p-0'
  // (table cells ignore min-width, so the least room comes from padding)
  const gap = <td aria-hidden className="w-[20%] px-3 py-0" />
  const edge = <td aria-hidden className="w-4 px-2 py-0" />
  const levelOf = (r: Rarity) => levelRows.find(l => l.r === r)
  // cost per Eh/s against a fair price for power (FAIR_RLT_PER_EH): half of it or less green, about it yellow, half as
  // much again or more red. (The Merge / Buy column already says which way is cheaper.)
  const PerEh = ({ l }: { l: LevelRow | undefined }) => {
    if (l?.totalPerEh == null) return <span className="text-slate-600">—</span>
    const v = l.totalPerEh, show = rlt(Number(v.toPrecision(4)))
    const t = Math.min(1, Math.max(0, (FAIR_RLT_PER_EH * 1.5 - v) / FAIR_RLT_PER_EH))   // 2.5 green · 5 yellow · 7.5 red
    const tip = `${show} RLT per Eh/s: ${v <= FAIR_RLT_PER_EH ? 'good value' : 'pricey'} (fair is about ${FAIR_RLT_PER_EH} RLT per Eh/s)`
      + (l.buyPerEh ? ` · buying: ${rlt(Number(l.buyPerEh.toPrecision(4)))} RLT per Eh/s` : '')
    return (
      <span className="ml-auto flex w-max items-center gap-1 tabular-nums font-semibold" title={tip} style={{ color: `hsl(${Math.round(120 * t)} 75% 60%)` }}>
        {show}<Rlt />
      </span>
    )
  }
  // the Miners cost column only once some miner has a price (else it'd be all dashes)
  const showMinersCost = levelRows.some(l => (l.minersCost?.v ?? 0) > 0)
  const costNum = (c: Cost | null) => c
    ? <span className="ml-auto flex w-max items-center gap-1 tabular-nums">{rlt(c.v)}<Rlt /></span>
    : <span className="text-slate-600">—</span>
  // two-word headings stack ("Miners / cost"), so they stay about as narrow as their values
  const headCell = (label: string) => (
    <th className={`${cell} relative h-10 font-semibold`}><span className="absolute left-1/2 top-1/2 w-min -translate-x-1/2 -translate-y-1/2 whitespace-normal text-center leading-tight">{label}</span></th>
  )
  return (
    <div className="min-w-0 [perspective:1600px]">
      <div className={`relative grid grid-cols-[minmax(0,1fr)] transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? '[transform:rotateY(180deg)]' : ''}`}>
        {/* front: each merge */}
        <div className={face(!flipped)}>
          {head('Merges', `per merge${discount > 0 ? ` · forge −${Math.round(discount * 100)}%` : ''}`, (
            // the lower miners in Miners cost: at their cheapest way (bought, or merged up when cheaper) or their price
            <span role="radiogroup" aria-label="Miners cost" className="inline-flex items-center gap-0.5 rounded-lg border border-slate-700 bg-slate-900/60 p-0.5 text-[11px]">
              {([['market', 'Market price', 'The miners below at their marketplace price (add prices on the left)'], ['best', 'Cheapest way', 'The miners below at their cheapest way: bought, or merged up when that costs less']] as const).map(([v, label, tip]) => (
                <button key={v} type="button" role="radio" aria-checked={minerWay === v} onClick={() => setMinerWay(v)} title={tip}
                  className={`rounded-md px-2 py-1 font-semibold transition ${minerWay === v ? 'bg-purple-500/25 text-white' : 'text-slate-400 hover:text-white'}`}>{label}</button>
              ))}
            </span>
          ))}
          {/* sideways scroll only: the miners' pictures reach a little past their rows, which mustn't add a vertical bar */}
          <div className="overflow-x-auto overflow-y-hidden">
          {/* Level pinned to the left edge, Merge fee to the right; the columns in between are as wide as their content,
              with an empty spacer column between each pair taking an equal share of the room left over, so the gaps
              are all the same. Numbers line up on the right, pictures on the left. Nothing wraps; the card scrolls sideways if it's too narrow */}
          <table className="w-full text-sm">
            <thead>
              <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
                {edge}{headCell('Level')}{gap}{headCell('Power')}{gap}{headCell('Bonus')}{gap}{headCell('Miners')}{gap}{headCell('Parts')}{showMinersCost && <>{gap}{headCell('Miners cost')}</>}{gap}{headCell('Parts cost')}{gap}{headCell('Merge fee')}{gap}{headCell('Total')}{gap}{headCell('Per Eh/s')}{edge}
              </tr>
            </thead>
            <tbody>
              {steps.map(r => (
                <tr key={r} className="h-[46px] border-b border-slate-800/60 last:border-0">
                  {edge}
                  <td className={cell} title={RARITY_LABEL[r]}><span className="flex justify-center"><RarityIcon rarity={r} size={16} /></span></td>
                  {gap}
                  <td className={`${cell} text-right tabular-nums text-slate-200`} title={miner[r]?.power == null ? 'RollerCoin hasn\'t listed this rarity\'s power yet' : undefined}>{miner[r]?.power != null ? formatHashrate(miner[r]!.power!) : '—'}</td>
                  {gap}
                  <td className={`${cell} text-right tabular-nums text-slate-200`}>{miner[r]?.bonus != null ? `${miner[r]!.bonus}%` : '—'}</td>
                  {gap}
                  {has(r) ? <>
                    {/* the miners the merge uses (this miner at the rarity below, any other miner), then its parts */}
                    <td className={cell}>
                      <span className="flex w-max items-center gap-x-2.5">
                        {selfOf(r).map(s => (
                          <span key={s.r} className="inline-flex shrink-0 items-center gap-1.5 text-sm" title={`${miner.name} (${RARITY_LABEL[s.r]})`}><MergeMinerPic miner={miner} rarity={s.r} /><b className="min-w-[1.5rem] text-left tabular-nums text-white">{s.count}</b></span>
                        ))}
                        {othersOf(r).map(mi => {
                          const o = owners.get(mi.id); return (
                            <span key={mi.id} className="inline-flex shrink-0 items-center gap-1.5 text-sm" title={o ? `${o.miner.name} (${RARITY_LABEL[o.rarity]})` : undefined}>{o ? <MergeMinerPic miner={o.miner} rarity={o.rarity} /> : <span className="text-slate-400">Miner</span>}<b className="min-w-[1.5rem] text-left tabular-nums text-white">{mi.count}</b></span>
                          )
                        })}
                        {!selfOf(r).length && !othersOf(r).length && <span className="text-slate-600">—</span>}
                      </span>
                    </td>
                    {gap}
                    <td className={cell}>
                      {/* a block exactly as wide as its parts (w-max): the column always makes room for them, and it isn't
                          lifted by the text baseline like an inline box; a small gap between kinds of parts */}
                      <span className="flex w-max items-center gap-x-2.5">
                        {partsOf(r).map(p => (
                          <span key={p.id} className="inline-flex shrink-0 items-center gap-1.5 text-sm" title={partInfo(p.id).label}>
                            {/* the picture opens its marketplace page (commons aren't sold) */}
                            {PART_IDS[p.id]?.rarity && PART_IDS[p.id].rarity !== 'common'
                              ? <a href={RC.partMarket(p.id)} target="_blank" rel="noopener noreferrer" title={`${partInfo(p.id).label} on RollerCoin's marketplace`} className="rounded transition hover:brightness-125">
                                  <img src={RC.partImage(p.id)} alt="" className="h-7 w-7 object-contain" style={{ imageRendering: 'pixelated' }} />
                                </a>
                              : <img src={RC.partImage(p.id)} alt="" className="h-7 w-7 object-contain" style={{ imageRendering: 'pixelated' }} />}
                            <b className="min-w-[2.5rem] text-left tabular-nums text-white">{p.count.toLocaleString()}</b>
                          </span>
                        ))}
                        {!partsOf(r).length && <span className="text-slate-600">—</span>}
                      </span>
                    </td>
                  </> : <td colSpan={3} className={cell}><span className="text-xs text-amber-300">No recipe yet</span></td>}
                  {showMinersCost && <>{gap}<td className={`${cell} text-right text-slate-300`}>{costNum(levelOf(r)?.minersCost ?? null)}</td></>}
                  {gap}
                  {/* this merge's parts at their price (owned ones first) */}
                  <td className={`${cell} text-right text-slate-300`}>{costNum(levelOf(r)?.parts ?? null)}</td>
                  {gap}
                  <td className={`${cell} text-right`}>
                    {has(r) && (hasFee(r)
                      ? <span className="ml-auto flex w-max items-center gap-1 tabular-nums text-slate-200">{rlt(fee1(r))}<Rlt /></span>
                      : <span className="text-xs text-amber-300">missing</span>)}
                  </td>
                  {gap}
                  <td className={`${cell} text-right font-semibold text-white`}>{costNum(levelOf(r)?.total ?? null)}</td>
                  {gap}
                  {/* the total per Eh/s of power: lower is better value */}
                  <td className={`${cell} text-right`}><PerEh l={levelOf(r)} /></td>
                  {edge}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>

        {/* back: from From up to each level, in total */}
        <div className={cn(face(flipped), '[transform:rotateY(180deg)]')}>
          {head('Totals', 'for 1 at each level, from your From')}
          <div className="overflow-x-auto overflow-y-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
                  <th className="py-1.5 pr-2 text-left font-semibold">Level</th>
                  <th className={`${th} text-right`} title="The miner's marketplace price (add it on the left)">Buy price</th>
                  <th className={`${th} text-right`} title="The cheapest way to have one at this level: miners you own, buying, merging up from your From (it can mix)">Final cost</th>
                  <th className={`${th} text-left`}>Way</th>
                  <th className="pl-2 text-right font-semibold" title="Final cost ÷ power: lower is better value">Per Eh/s</th>
                </tr>
              </thead>
              <tbody>
                {levelRows.map(l => (
                  <tr key={l.r} className="h-[46px] border-b border-slate-800/60 last:border-0">
                    <td className="pr-2" title={RARITY_LABEL[l.r]}><RarityIcon rarity={l.r} size={16} /></td>
                    <td className="px-2 text-right whitespace-nowrap text-slate-300">
                      {l.price?.v ? <Money r={l.price.c === 'USD' ? 0 : l.price.v} u={l.price.c === 'USD' ? l.price.v : 0} /> : <span className="text-slate-600">—</span>}
                    </td>
                    <td className="px-2 text-right whitespace-nowrap font-bold text-white">
                      {l.final ? <span className="inline-flex items-center gap-1"><Money r={l.final.r} u={l.final.u} /></span> : <span className="font-normal text-slate-600">—</span>}
                    </td>
                    <td className="px-2 whitespace-nowrap">
                      {l.way === 'merge' ? <span className="inline-flex items-center gap-1 text-purple-300"><Sparkles className="h-3.5 w-3.5" />Merge</span>
                        : l.way === 'buy' ? <span className="inline-flex items-center gap-1 text-sky-300"><ShoppingCart className="h-3.5 w-3.5" />Buy</span>
                        : <span className="text-slate-600">—</span>}
                    </td>
                    <td className="pl-2 text-right whitespace-nowrap tabular-nums text-slate-300">{l.perEh != null ? rlt(Number(l.perEh.toPrecision(4))) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Final cost: the cheapest way to have one more at that level, starting from your From: the miners and parts you own first (free, or at their value with that option on), then buying or merging up. Add miner and part prices on the left to compare. RLT and USD count 1 RLT = $1.
          </p>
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
