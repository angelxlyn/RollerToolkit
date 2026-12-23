import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { LOCAL_ADMIN, localRows } from '../../lib/localAdmin'
import { LS_KEYS, PART_TYPES, RARITIES, PART_LABELS, RARITY_LABELS, DEFAULT_PRICES, PART_IDS, CONVERTERS } from '../../constants'
import type { PartType, PartRarity, PartPrices } from '../../types'
import type { Converters } from '../../lib/rcCrafting'

/**
 * Shared by the Parts and Miners tabs of Merge: marketplace part prices and what you own
 * (parts and miners, by RollerCoin id), both kept in this browser.
 */

/** RollerCoin's id for a part of a rarity ("Rare Fan" -> 61b35dac…), for its picture and inventory */
export function partIdOf(part: PartType, rarity: PartRarity): string {
  return Object.entries(PART_IDS).find(([, p]) => p.part === part && p.rarity === rarity)?.[0] ?? ''
}
export const partPrice = (prices: PartPrices, id: string) => {
  const p = PART_IDS[id]
  return p ? prices[p.part]?.[p.rarity] ?? 0 : 0
}

export function normalizePartPrices(prices: Partial<PartPrices>): PartPrices {
  const out: PartPrices = {
    fan: { ...DEFAULT_PRICES.fan, ...(prices.fan ?? {}) },
    wire: { ...DEFAULT_PRICES.wire, ...(prices.wire ?? {}) },
    hashboard: { ...DEFAULT_PRICES.hashboard, ...(prices.hashboard ?? {}) },
  }
  for (const part of PART_TYPES) out[part].common = 0   // commons aren't sold: only what you own
  return out
}

/**
 * Owned parts copied from RollerCoin's inventory: "Rare / Hashboard / Quantity: / 2 …" (one per line, or all on one
 * line). Returns part id → how many.
 */
export function parseOwnedParts(text: string): Record<string, number> {
  const out: Record<string, number> = {}
  const re = /\b(common|uncommon|rare|epic|legendary)\s+(fan|wire|hashboard)s?\b[\s:]*(?:quantity|qty|amount)?[\s:]*([0-9][0-9,.\s]*)/gi
  for (const m of text.matchAll(re)) {
    const rarity = m[1].toLowerCase() as PartRarity, part = m[2].toLowerCase() as PartType
    const n = parseInt(m[3].replace(/[,.\s]/g, ''), 10)
    const id = partIdOf(part, rarity)
    if (id && Number.isFinite(n)) out[id] = n
  }
  return out
}

/** Prices copied from RollerCoin's marketplace ("Rare Wire … 0.10185 RLT"), any layout */
export function parseBulkPaste(text: string): Partial<PartPrices> {
  const result: Partial<PartPrices> = {}
  const singular: Record<PartType, string> = { fan: 'Fan', wire: 'Wire', hashboard: 'Hashboard' }
  const empty = (): Record<PartRarity, number> => ({ common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 })
  const set = (part: PartType, rarity: PartRarity, raw: string) => {
    const price = Number(raw.replace(/,/g, '').replace(/\s/g, ''))
    if (!Number.isFinite(price) || price <= 0) return
    if (!result[part]) result[part] = empty()
    result[part]![rarity] = price
  }
  const lower = text.toLowerCase()
  for (const part of PART_TYPES) for (const rarity of RARITIES.filter(r => r !== 'common')) {
    for (const name of [`${RARITY_LABELS[rarity]} ${singular[part]}`, `${RARITY_LABELS[rarity]} ${PART_LABELS[part]}s`]) {
      const label = name.toLowerCase()
      let from = 0
      for (;;) {
        const at = lower.indexOf(label, from)
        if (at < 0) break
        from = at + label.length
        const rlt = text.slice(at, at + 500).match(/([0-9][0-9,.]*)\s*RLT/i)
        if (rlt) set(part, rarity, rlt[1])
      }
    }
  }
  return result
}

// ── prices (one copy for both tabs) ──
const PRICES_EVENT = 'rt-part-prices'
const readPrices = (): PartPrices | null => {
  try { const v = localStorage.getItem(LS_KEYS.PARTS_PRICES); return v ? normalizePartPrices(JSON.parse(v)) : null } catch { return null }
}
export function usePartPrices(): [PartPrices, (p: PartPrices) => void] {
  const [prices, setState] = useState<PartPrices>(() => readPrices() ?? DEFAULT_PRICES)
  useEffect(() => {
    // the shared default prices, unless this browser has its own
    if (!readPrices()) {
      supabase.from('parts_prices').select('data').single().then(({ data }) => {
        if (data?.data && !readPrices()) setState(normalizePartPrices(data.data))
      }, () => {})
    }
    const on = () => { const p = readPrices(); if (p) setState(p) }
    window.addEventListener(PRICES_EVENT, on)
    return () => window.removeEventListener(PRICES_EVENT, on)
  }, [])
  const set = (p: PartPrices) => {
    const n = normalizePartPrices(p)
    setState(n)
    try { localStorage.setItem(LS_KEYS.PARTS_PRICES, JSON.stringify(n)) } catch { /* ignore */ }
    window.dispatchEvent(new Event(PRICES_EVENT))
  }
  return [prices, set]
}
export const hasAnyPrice = (prices: PartPrices) => PART_TYPES.some(p => RARITIES.some(r => (prices[p][r] ?? 0) > 0))

// ── what you own: parts and miners by RollerCoin id ──
export const LS_INV = 'rollertoolkit_inventory'
const INV_EVENT = 'rt-inventory'
const readInv = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(LS_INV) ?? '{}') } catch { return {} } }
export function useInventory() {
  const [inv, setInv] = useState<Record<string, number>>(readInv)
  useEffect(() => {
    const on = () => setInv(readInv())
    window.addEventListener(INV_EVENT, on)
    return () => window.removeEventListener(INV_EVENT, on)
  }, [])
  const setHave = (id: string, n: number) => {
    const next = { ...readInv() }
    if (n > 0) next[id] = n; else delete next[id]
    try { localStorage.setItem(LS_INV, JSON.stringify(next)) } catch { /* ignore */ }
    setInv(next)
    window.dispatchEvent(new Event(INV_EVENT))
  }
  /** set several at once (a paste): each id to its number, 0 removes it */
  const setMany = (values: Record<string, number>) => {
    const next = { ...readInv() }
    for (const [id, n] of Object.entries(values)) { if (n > 0) next[id] = n; else delete next[id] }
    try { localStorage.setItem(LS_INV, JSON.stringify(next)) } catch { /* ignore */ }
    setInv(next)
    window.dispatchEvent(new Event(INV_EVENT))
  }
  return { inv, setHave, setMany }
}

// ── crafting recipes: RollerCoin's current numbers (pasted in admin), else the built-in ones ──
export type ConvTable = typeof CONVERTERS
export const CRAFTING_ID = 'parts_crafting'          // its row in event_data
const LS_CONV = 'rollertoolkit_parts_crafting'
const withDefaults = (c: Converters | null | undefined): ConvTable => {
  const out = {} as ConvTable
  for (const p of PART_TYPES) out[p] = { ...CONVERTERS[p], ...(c?.[p] ?? {}) } as ConvTable[PartType]
  return out
}
export function useConverters(): ConvTable {
  const [conv, setConv] = useState<ConvTable>(() => { try { return withDefaults(JSON.parse(localStorage.getItem(LS_CONV) ?? 'null')) } catch { return CONVERTERS } })
  useEffect(() => {
    if (LOCAL_ADMIN) {
      const c = localRows<any>('event_data').find(r => r.id === CRAFTING_ID)?.data?.converters
      if (c) setConv(withDefaults(c))
      return
    }
    supabase.from('event_data').select('data').eq('id', CRAFTING_ID).maybeSingle().then(({ data }) => {
      const c = (data?.data as { converters?: Converters } | null)?.converters
      if (!c) return
      try { localStorage.setItem(LS_CONV, JSON.stringify(c)) } catch { /* ignore */ }
      setConv(withDefaults(c))
    }, () => {})
  }, [])
  return conv
}

// ── crafting parts ──
export interface PartStep { from: PartRarity; to: PartRarity; make: number; input: number; fee: number }
export interface PartPlan {
  start: PartRarity
  buy: number            // parts of the start rarity to buy
  price: number          // their price each
  partsCost: number
  fees: number
  total: number
  feasible: boolean      // false: the start rarity has no price and you don't own enough
  steps: PartStep[]      // merges, lowest first
  used: Partial<Record<PartRarity, number>>   // owned parts the plan uses, per rarity
}

/**
 * Get `qty` parts of `target` starting from `start`: owned parts are used first at every rarity,
 * the rest is merged from the rarity below, and what's still missing at `start` is bought.
 * The forge discount lowers the parts each merge needs (rounded per step) and the merge fee.
 */
export function partPlan(part: PartType, start: PartRarity, target: PartRarity, qty: number,
  prices: PartPrices, owned: Record<string, number>, discount: number, convs: ConvTable = CONVERTERS): PartPlan {
  const s = RARITIES.indexOf(start), t = RARITIES.indexOf(target)
  let need = qty, fees = 0
  const steps: PartStep[] = []
  const used: Partial<Record<PartRarity, number>> = {}
  for (let i = t; i >= s; i--) {
    const r = RARITIES[i]
    const use = Math.min(owned[partIdOf(part, r)] ?? 0, need)
    if (use) used[r] = use
    need -= use
    if (i === s || need <= 0) break
    const conv = convs[part][r as Exclude<PartRarity, 'common'>]
    const input = Math.round(need * conv.requiredParts * (1 - discount))
    const fee = need * conv.mergeFee * (1 - discount)
    steps.unshift({ from: RARITIES[i - 1], to: r, make: need, input, fee })
    fees += fee
    need = input
  }
  const buy = Math.max(0, need)
  const price = prices[part][start] || 0
  const partsCost = buy * price
  return { start, buy, price, partsCost, fees, total: partsCost + fees, feasible: buy === 0 || price > 0, steps, used }
}

// ── the cheapest mix ──
/** RollerCoin's marketplace fee: a listing's buyer price is the seller's price + 5%, so selling at the market price P brings in P ÷ 1.05 */
export const SELL_FEE = 0.05
/** what one owned part brings in if sold at the marketplace price (commons can't be sold) */
export const saleValue = (prices: PartPrices, part: PartType, r: PartRarity, fee = SELL_FEE) =>
  r === 'common' ? 0 : (prices[part][r] || 0) / (1 + fee)

/** merging `k` parts of rarity `to` up from rarity `from` (owned): the `from` parts it takes and the merge fees */
export function mergeUp(part: PartType, from: PartRarity, to: PartRarity, k: number, discount: number, convs: ConvTable = CONVERTERS) {
  let need = k, fees = 0
  for (let j = RARITIES.indexOf(to); j > RARITIES.indexOf(from); j--) {
    const conv = convs[part][RARITIES[j] as Exclude<PartRarity, 'common'>]
    fees += need * conv.mergeFee * (1 - discount)
    need = Math.round(need * conv.requiredParts * (1 - discount))
  }
  return { parts: need, fees }
}

/** one way to turn spare parts into RLT: sell `items` of rarity `as`, after merging them up from `from` if `as` is higher */
export interface SaleStep { from: PartRarity; as: PartRarity; items: number; parts: number; fees: number; price: number; income: number }

/**
 * The best way to sell owned parts of rarity `r`: as they are, or merged up first (any higher rarity except
 * `skip`, the target), whichever brings in the most per part after the merge fees and the 5% fee.
 */
export function bestSaleRoute(part: PartType, r: PartRarity, prices: PartPrices, discount: number, convs: ConvTable, skip?: PartRarity) {
  let best: { as: PartRarity; perPart: number } | null = null
  for (let j = RARITIES.indexOf(r); j < RARITIES.length; j++) {
    const as = RARITIES[j]
    if (as === skip && as !== r) continue
    const v = saleValue(prices, part, as)
    if (v <= 0) continue
    const { parts, fees } = mergeUp(part, r, as, 1, discount, convs)
    const perPart = (v - fees) / parts
    if (perPart > 0 && (!best || perPart > best.perPart + 1e-12)) best = { as, perPart }
  }
  return best
}

/**
 * What one owned part is worth when deciding to use or sell it: the most it can sell for (as it is or merged up),
 * but never more than buying one costs, so the plan doesn't buy parts just to keep yours for selling
 */
export function ownedWorth(part: PartType, r: PartRarity, prices: PartPrices, discount: number, convs: ConvTable, skip?: PartRarity) {
  const route = bestSaleRoute(part, r, prices, discount, convs, skip)?.perPart ?? 0
  const market = prices[part][r] || 0
  return market > 0 ? Math.min(route, market) : route
}

export interface BestPlan {
  feasible: boolean
  used: Partial<Record<PartRarity, number>>     // owned parts used, per rarity
  buy: Partial<Record<PartRarity, number>>      // parts to buy, per rarity
  crafted: Partial<Record<PartRarity, number>>  // parts made by merging, per rarity
  partsCost: number
  fees: number
  total: number                                 // RLT spent: parts bought + merge fees
  /** with selling on: owned parts to sell, only from the ones this merge would use up (never the rest of what you
   *  own), just enough to pay for what's bought and the merge fees when they don't cover it all, each sold the most
   *  profitable way (as it is, or merged up first); and what they bring in */
  sales: SaleStep[]
  saleIncome: number
  /** merge fees for parts merged up before selling them (part of the cost the sales cover) */
  saleFees: number
}

/**
 * The cheapest way to get `qty` more parts of `target`, mixing freely: at every rarity, owned parts first,
 * then whichever is cheaper per part, buying at that rarity or merging from the one below (which can
 * itself mix). Owned lower parts are free, so merging a few can beat buying even when buying is cheaper
 * per part. The forge discount rounds the parts per merge like RollerCoin does.
 *
 * With `sell` on, an owned part isn't free: it's worth what selling it brings in (market price ÷ 1.05), so the
 * plan may sell some and buy or merge others instead; owned parts it doesn't use are listed to sell.
 */
export function bestPartPlan(part: PartType, target: PartRarity, qty: number,
  prices: PartPrices, owned: Record<string, number>, discount: number, convs: ConvTable = CONVERTERS, sell = false): BestPlan {
  // obj: what the choice is judged by = RLT spent + the sale value of the owned parts it uses up
  type Sol = Omit<BestPlan, 'sales' | 'saleIncome' | 'saleFees'> & { obj: number }
  const empty = (): Sol => ({ feasible: true, used: {}, buy: {}, crafted: {}, partsCost: 0, fees: 0, total: 0, obj: 0 })
  const INF: Sol = { ...empty(), feasible: false, total: Infinity, obj: Infinity }
  const memo = new Map<string, Sol>()
  // an owned part is worth the most it can sell for: as it is, or merged up first
  const worth = new Map<PartRarity, number>()
  const value = (r: PartRarity) => {
    if (!sell) return 0
    if (!worth.has(r)) worth.set(r, ownedWorth(part, r, prices, discount, convs, target))
    return worth.get(r)!
  }

  /** the best way to cover `n` at rarity i: with owned parts, or (when selling) maybe fewer of them */
  const solve = (i: number, n: number): Sol => {
    if (n <= 0) return empty()
    const key = `s${i}:${n}`
    const hit = memo.get(key); if (hit) return hit
    const r = RARITIES[i]
    const have = Math.min(owned[partIdOf(part, r)] ?? 0, n)
    const v = value(r)
    // use u owned parts (each worth v when it could be sold) and get the rest another way
    const h = (u: number) => u * v + rest(i, n - u).obj
    let u = have
    if (v > 0 && have > 0) {
      let lo = 0, hi = have
      // a tie goes to using your own part (keeping it to sell is only worth it when it pays more)
      while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (h(mid + 1) - h(mid) <= 1e-12) lo = mid + 1; else hi = mid }
      u = lo
      for (const c of [have, 0, lo - 1, lo + 1]) if (c >= 0 && c <= have && (h(c) < h(u) - 1e-12 || (Math.abs(h(c) - h(u)) <= 1e-12 && c > u))) u = c
    }
    const rs = rest(i, n - u)
    const out: Sol = rs.feasible
      ? { ...rs, used: { ...rs.used, ...(u ? { [r]: u } : {}) }, obj: rs.obj + u * v }
      : INF
    memo.set(key, out)
    return out
  }

  /** get `m` parts of rarity i without owned ones of that rarity: buy them, or merge from the rarity below */
  const rest = (i: number, m: number): Sol => {
    if (m <= 0) return empty()
    const key = `r${i}:${m}`
    const hit = memo.get(key); if (hit) return hit
    const r = RARITIES[i]
    const price = prices[part][r] || 0
    let out: Sol
    if (i === 0) {
      out = price > 0 ? { ...empty(), buy: { [r]: m }, partsCost: m * price, total: m * price, obj: m * price } : INF
    } else {
      const conv = convs[part][r as Exclude<PartRarity, 'common'>]
      const input = (k: number) => Math.round(k * conv.requiredParts * (1 - discount))
      const fee = (k: number) => k * conv.mergeFee * (1 - discount)
      // judged cost of crafting k of the m and buying the rest
      const f = (k: number) => {
        if (price <= 0 && k < m) return Infinity
        const below = solve(i - 1, input(k))
        return below.feasible ? (m - k) * price + fee(k) + below.obj : Infinity
      }
      let k: number
      if (price <= 0) k = m
      else {
        // the cost is (nearly) convex in k: find where crafting one more stops paying, then check around it
        let lo = 0, hi = m
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2)
          if (f(mid + 1) - f(mid) < 0) lo = mid + 1; else hi = mid
        }
        k = lo
        for (const c of [0, m, lo - 1, lo + 1]) if (c >= 0 && c <= m && f(c) < f(k) - 1e-12) k = c
      }
      const obj = f(k)
      if (!Number.isFinite(obj)) out = INF
      else {
        const below = solve(i - 1, input(k))
        const buyHere = m - k
        out = {
          feasible: true,
          used: below.used,
          buy: { ...below.buy, ...(buyHere ? { [r]: buyHere } : {}) },
          crafted: { ...below.crafted, ...(k ? { [r]: k } : {}) },
          partsCost: below.partsCost + buyHere * price,
          fees: below.fees + fee(k),
          total: below.total + buyHere * price + fee(k),
          obj,
        }
      }
    }
    memo.set(key, out)
    return out
  }

  const t = RARITIES.indexOf(target)
  const { obj: _obj, ...best } = solve(t, qty)
  const sales: SaleStep[] = []
  let saleIncome = 0, saleFees = 0
  let keepUsed: Partial<Record<PartRarity, number>> = {}
  if (sell && best.feasible) {
    // selling only touches the parts this merge needs: the owned parts that using your parts (no selling) would
    // merge. Some of those are sold to pay for buying instead, and only when that costs less; the rest of what
    // you own is never sold.
    const keep = bestPartPlan(part, target, qty, prices, owned, discount, convs, false)
    const worthUsed = (u: Partial<Record<PartRarity, number>>) => RARITIES.reduce((w, r) => w + (u[r] ?? 0) * value(r), 0)
    if (keep.feasible && best.total + worthUsed(best.used) >= keep.total + worthUsed(keep.used) - 1e-9) return keep
    keepUsed = keep.used
  }
  // with selling on: sell only as many of those parts (the ones this plan doesn't use) as it takes to pay for what
  // it buys and the merge fees; each sold its most profitable way (merged up first if that pays more), the parts
  // worth the most first, so as few as possible
  if (sell && best.feasible && best.total > 0) {
    let need = best.total
    const spare = RARITIES.slice(0, t)
      .map(r => ({ r, left: Math.min((owned[partIdOf(part, r)] ?? 0) - (best.used[r] ?? 0), (keepUsed[r] ?? 0) - (best.used[r] ?? 0)), route: bestSaleRoute(part, r, prices, discount, convs, target) }))
      .filter(x => x.left > 0 && x.route)
      .sort((a, b) => b.route!.perPart - a.route!.perPart)
    for (const { r, left, route } of spare) {
      if (need <= 1e-12) break
      const as = route!.as, price = saleValue(prices, part, as)
      const net = (k: number) => { const m = mergeUp(part, r, as, k, discount, convs); return { ...m, income: k * price, net: k * price - m.fees } }
      // the fewest items that cover what's left, but no more than these spare parts can make
      let k = Math.max(1, Math.ceil(need / Math.max(1e-12, net(1).net) - 1e-9))
      while (k > 0 && net(k).parts > left) k--
      if (k <= 0) continue
      // fewer can be enough once rounding is counted
      while (k > 1 && net(k - 1).net >= need - 1e-12) k--
      const n = net(k)
      sales.push({ from: r, as, items: k, parts: n.parts, fees: n.fees, price, income: n.income })
      saleIncome += n.income; saleFees += n.fees; need -= n.net
    }
  }
  return { ...best, sales, saleIncome, saleFees }
}
