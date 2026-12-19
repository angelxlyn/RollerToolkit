// RollerCoin Collection export -> rows for the `miners` table.
//
// The export (made with the console snippet on rollercoin.com/storage/collection)
// has one entry per miner *rarity*, each with its own miner_id:
//   type "basic"     level 0      -> common
//   type "merge"     levels 1..5  -> uncommon, rare, epic, legendary, unreal
//   type "old_merge"              -> legacy
// All rarities of a miner share `filename`, which is also the image name
// (static.rollercoin.com/static/img/market/miners/<filename>.gif) and our miner id.

import { jsonChunks } from './rcRacks'

export const RARITY_COLUMNS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const
export type RarityColumn = typeof RARITY_COLUMNS[number]

export interface CollectionEntry {
  miner_id: string
  level: number
  name: string
  type: string
  width: number
  power: number          // Gh/s
  bonus_power: number    // x100 (200 = 2%)
  filename: string
  sellable?: boolean
  is_in_set?: boolean
  set?: string
}

export interface CatalogMiner {
  id: string             // = filename
  name: string
  cell: number
  sellable: boolean
  rarities: Partial<Record<RarityColumn, { power: number; bonus: number }>>
}

export function rarityFor(e: Pick<CollectionEntry, 'type' | 'level'>): RarityColumn | null {
  if (e.type === 'old_merge') return 'legacy'
  if (e.type === 'basic') return e.level === 0 ? 'common' : null
  if (e.type === 'merge') return RARITY_COLUMNS[e.level] && e.level >= 1 && e.level <= 5 ? RARITY_COLUMNS[e.level] : null
  return null
}

/** Accepts the downloaded file ({items:[...]}) or a raw collection API response ({data:{items}}). */
export function parseCollection(text: string): { miners: CatalogMiner[]; entries: number; skipped: number } {
  let json: any
  try { json = JSON.parse(text) } catch { throw new Error('This is not valid JSON. Upload the rollercoin-collection.json file.') }
  const items: any[] = json?.items ?? json?.data?.items ?? (Array.isArray(json) ? json : null)
  if (!Array.isArray(items)) throw new Error('No "items" list found. Upload the rollercoin-collection.json file.')

  const byId = new Map<string, CatalogMiner>()
  let skipped = 0
  for (const raw of items) {
    const name = typeof raw?.name === 'string' ? raw.name : raw?.name?.en
    // Kept exactly as RollerCoin has it (a few contain & ! ’ / or non-Latin letters): it is the image name too
    const filename = String(raw?.filename ?? '').trim()
    const power = Number(raw?.power)
    const bonus = Number(raw?.bonus_power ?? raw?.bonus_percent)
    const rarity = rarityFor({ type: String(raw?.type ?? ''), level: Number(raw?.level) })
    if (!name || !filename || filename.length > 120 || /\s/.test(filename) || !Number.isFinite(power) || !rarity) { skipped++; continue }

    const m = byId.get(filename) ?? { id: filename, name: String(name).trim(), cell: Number(raw?.width) === 1 ? 1 : 2, sellable: false, rarities: {} }
    m.rarities[rarity] = { power, bonus: (Number.isFinite(bonus) ? bonus : 0) / 100 }
    if (raw?.sellable ?? raw?.is_can_be_sold_on_mp) m.sellable = true
    byId.set(filename, m)
  }
  return { miners: [...byId.values()].sort((a, b) => a.name.localeCompare(b.name)), entries: items.length, skipped }
}

/**
 * Columns written for a miner: identity + power/bonus for all seven rarities
 * (empty where RollerCoin has no such rarity — the catalog is the source of truth).
 * Descriptions, tags, sets and market ids are left alone.
 */
export function catalogColumns(m: CatalogMiner): Record<string, unknown> {
  const row: Record<string, unknown> = { id: m.id, name: m.name, cell: m.cell, sellable: m.sellable }
  for (const r of RARITY_COLUMNS) {
    const v = m.rarities[r]
    row[`${r}_power`] = v ? v.power : null
    row[`${r}_bonus`] = v ? v.bonus : null
  }
  return row
}

/** Split into rows to add (with safe defaults) and rows to update (catalog columns only). */
export function planImport(miners: CatalogMiner[], existingIds: Set<string>) {
  const inserts: Record<string, unknown>[] = []
  const updates: Record<string, unknown>[] = []
  for (const m of miners) {
    const cols = catalogColumns(m)
    if (existingIds.has(m.id)) updates.push(cols)
    else inserts.push({ description: '', tags: [], set_id: null, ...cols })
  }
  return { inserts, updates }
}

// ── Storage → Collection responses (/api/storage/collection/items?type=basic|merge), pasted ──

export interface CollectionMiner {
  id: string                 // filename
  name: string
  cell: number
  description: string
  sellable: boolean
  /** the paste says whether it can be sold (is_can_be_sold_on_mp is there), so an update can trust `sellable` */
  sellable_known: boolean
  set_name: string | null    // set_title.en, matched to a set by name on import
  /** the rarities in this paste that are in the set, and those that aren't (sets can include only some rarities) */
  in_set: RarityColumn[]
  not_in_set: RarityColumn[]
  /** the rarities in this paste: power (Gh/s), bonus (%), market_id (RollerCoin's miner_id) */
  rarities: Partial<Record<RarityColumn, { power: number; bonus: number; market_id: string }>>
  order: number              // position in the paste (the responses come newest first)
}

/**
 * Reads one or more collection responses pasted one after another (Basic and Merge pages).
 * Each item is one rarity of a miner; they're grouped by filename into one miner each.
 */
export function parseCollectionResponses(text: string): { miners: CollectionMiner[]; entries: number; skipped: number } {
  const chunks = jsonChunks(text)
  if (chunks.length === 0) throw new Error('No JSON found. Paste the collection/items responses (Basic and Merge pages).')
  const items: any[] = chunks.flatMap((j: any) => j?.data?.items ?? j?.items ?? (Array.isArray(j) ? j : []))
  if (items.length === 0) throw new Error('No "items" found. Paste the storage/collection/items responses.')
  const en = (t: any) => String(t?.en ?? t ?? '').trim()
  const byId = new Map<string, CollectionMiner>()
  let skipped = 0, order = 0
  for (const raw of items) {
    const name = en(raw?.name)
    const filename = String(raw?.filename ?? '').trim()
    const power = Number(raw?.power)
    const bonus = Number(raw?.bonus_power ?? raw?.bonus_percent)
    const rarity = rarityFor({ type: String(raw?.type ?? ''), level: Number(raw?.level) })
    const marketId = String(raw?.miner_id ?? '').trim()
    if (!name || !filename || filename.length > 120 || /\s/.test(filename) || !Number.isFinite(power) || !rarity) { skipped++; continue }
    const m = byId.get(filename) ?? {
      id: filename, name, cell: Number(raw?.width) === 1 ? 1 : 2, description: en(raw?.description),
      sellable: false, sellable_known: false, set_name: null, in_set: [], not_in_set: [], rarities: {}, order: order++,
    }
    m.rarities[rarity] = { power, bonus: (Number.isFinite(bonus) ? bonus : 0) / 100, market_id: marketId }
    // RollerCoin's field, or "sellable" in the console script's file
    const sold = raw?.is_can_be_sold_on_mp ?? raw?.sellable
    if (typeof sold === 'boolean') m.sellable_known = true
    if (sold) m.sellable = true
    if (!m.description) m.description = en(raw?.description)
    const setTitle = en(raw?.set_title ?? raw?.set)   // "set" in the console script's file
    if (raw?.is_in_set && setTitle) { m.set_name = setTitle; m.in_set.push(rarity) }
    else m.not_in_set.push(rarity)
    byId.set(filename, m)
  }
  return { miners: [...byId.values()].sort((a, b) => a.order - b.order), entries: items.length, skipped }
}
