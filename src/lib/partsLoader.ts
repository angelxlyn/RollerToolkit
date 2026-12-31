// Loads the parts data (the "parts" and "forge_levels" tables, edited on the admin page or in the merges sheet) when the
// site opens: RollerCoin's part ids, the crafting recipes and the forge discounts. The last copy is kept in the browser,
// so it's there at once next time. Until then (or when the tables can't be read) the built-in numbers in constants are used.
// The tables fill PART_IDS, CONVERTERS and FORGE_DISCOUNTS in place.
import { useSyncExternalStore } from 'react'
import { supabase } from './supabase'
import { PART_IDS, CONVERTERS, FORGE_DISCOUNTS, PART_TYPES, RARITIES } from '../constants'
import type { PartType, PartRarity } from '../types'

const CACHE_KEY = 'rollertoolkit_parts'

export interface PartTableRow { part_id: string; part_type: string; rarity: string; required_parts: number | string | null; merge_fee: number | string | null; sort_order?: number }
export interface ForgeTableRow { level: number | string; discount_percent: number | string }
interface PartsData { parts: PartTableRow[]; forge: ForgeTableRow[] }

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)

let version = 0
const listeners = new Set<() => void>()

function apply(d: PartsData | null) {
  if (!d) return
  const parts = (d.parts ?? []).filter(p => p?.part_id && PART_TYPES.includes(p.part_type as PartType) && RARITIES.includes(p.rarity as PartRarity))
  const forge = (d.forge ?? []).map(f => [num(f.level), num(f.discount_percent)] as const).filter(([l, p]) => l !== null && l >= 1 && p !== null && p >= 0 && p <= 100)
  if (parts.length) {
    for (const k of Object.keys(PART_IDS)) delete PART_IDS[k]
    for (const p of parts) {
      PART_IDS[p.part_id] = { part: p.part_type as PartType, rarity: p.rarity as PartRarity }
      const req = num(p.required_parts), fee = num(p.merge_fee)
      if (p.rarity !== 'common' && req !== null && req >= 1 && fee !== null && fee >= 0) {
        CONVERTERS[p.part_type as PartType][p.rarity as Exclude<PartRarity, 'common'>] = { requiredParts: Math.round(req), mergeFee: fee }
      }
    }
  }
  if (forge.length) {
    for (const k of Object.keys(FORGE_DISCOUNTS)) delete FORGE_DISCOUNTS[Number(k)]
    for (const [level, pct] of forge) FORGE_DISCOUNTS[Math.round(level!)] = pct! / 100
  }
  version++
  listeners.forEach(l => l())
}

let started = false
/** the saved copy at once, then the tables' */
export function startParts() {
  if (started) return
  started = true
  try { apply(JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')) } catch { /* storage unavailable */ }
  void reloadParts()
}

/** read the tables again (after an admin edit, too) */
export async function reloadParts(): Promise<PartsData | null> {
  try {
    const [p, f] = await Promise.all([
      supabase.from('parts').select('*').order('sort_order', { ascending: true }),
      supabase.from('forge_levels').select('*').order('level', { ascending: true }),
    ])
    if (p.error || f.error) return null
    const d: PartsData = { parts: (p.data ?? []) as PartTableRow[], forge: (f.data ?? []) as ForgeTableRow[] }
    apply(d)
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(d)) } catch { /* storage full or unavailable */ }
    return d
  } catch { return null }
}

/** draws the component again when the parts data changes (returns a number that changes with it) */
export function useParts(): number {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => version)
}
