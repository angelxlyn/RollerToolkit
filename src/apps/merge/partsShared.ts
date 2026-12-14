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
  return { inv, setHave }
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
export interface BestPlan {
  feasible: boolean
  used: Partial<Record<PartRarity, number>>     // owned parts used, per rarity
  buy: Partial<Record<PartRarity, number>>      // parts to buy, per rarity
  crafted: Partial<Record<PartRarity, number>>  // parts made by merging, per rarity
  partsCost: number
  fees: number
  total: number
}

/**
 * The cheapest way to get `qty` more parts of `target`, mixing freely: at every rarity, owned parts first,
 * then whichever is cheaper per part, buying at that rarity or merging from the one below (which can
 * itself mix). Owned lower parts are free, so merging a few can beat buying even when buying is cheaper
 * per part. The forge discount rounds the parts per merge like RollerCoin does.
 */
export function bestPartPlan(part: PartType, target: PartRarity, qty: number,
  prices: PartPrices, owned: Record<string, number>, discount: number, convs: ConvTable = CONVERTERS): BestPlan {
  type Sol = BestPlan
  const empty = (): Sol => ({ feasible: true, used: {}, buy: {}, crafted: {}, partsCost: 0, fees: 0, total: 0 })
  const INF: Sol = { ...empty(), feasible: false, total: Infinity }
  const memo = new Map<string, Sol>()

  const solve = (i: number, n: number): Sol => {
    if (n <= 0) return empty()
    const key = `${i}:${n}`
    const hit = memo.get(key); if (hit) return hit
    const r = RARITIES[i]
    const use = Math.min(owned[partIdOf(part, r)] ?? 0, n)
    const m = n - use
    const price = prices[part][r] || 0
    let out: Sol
    if (m === 0) out = { ...empty(), used: { [r]: use } }
    else if (i === 0) {
      out = price > 0 ? { ...empty(), used: use ? { [r]: use } : {}, buy: { [r]: m }, partsCost: m * price, total: m * price } : INF
    } else {
      const conv = convs[part][r as Exclude<PartRarity, 'common'>]
      const input = (k: number) => Math.round(k * conv.requiredParts * (1 - discount))
      const fee = (k: number) => k * conv.mergeFee * (1 - discount)
      // cost of crafting k of the m and buying the rest
      const f = (k: number) => {
        if (price <= 0 && k < m) return Infinity
        const below = solve(i - 1, input(k))
        return below.feasible ? (m - k) * price + fee(k) + below.total : Infinity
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
      const total = f(k)
      if (!Number.isFinite(total)) out = INF
      else {
        const below = solve(i - 1, input(k))
        const buyHere = m - k
        out = {
          feasible: true,
          used: { ...below.used, ...(use ? { [r]: use } : {}) },
          buy: { ...below.buy, ...(buyHere ? { [r]: buyHere } : {}) },
          crafted: { ...below.crafted, ...(k ? { [r]: k } : {}) },
          partsCost: below.partsCost + buyHere * price,
          fees: below.fees + fee(k),
          total,
        }
      }
    }
    memo.set(key, out)
    return out
  }
  return solve(RARITIES.indexOf(target), qty)
}
