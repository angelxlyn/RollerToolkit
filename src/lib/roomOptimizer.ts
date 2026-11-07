// ============================================
// Room Optimizer — parse RollerCoin data and find the
// rack layout with the highest raw power.
//
// How RollerCoin counts it:
//  - Raw power = sum of power of miners PLACED on racks (inventory adds none).
//  - A rack's bonus % boosts only the miners on that rack.
//  - Collection bonus % comes from every UNIQUE miner you own (placed or not),
//    so it does not depend on placement and is reported separately.
//  - Racks are 2 cells wide: a 2-cell miner fills a row, 1-cell miners pair up.
// ============================================

import type { Miner } from '../types'

export const POWER_UNITS: Record<string, number> = {
  gh: 1, th: 1e3, ph: 1e6, eh: 1e9, zh: 1e12,
}

export const LEVEL_NAMES = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Unreal', 'Legacy']
const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const

export type MinerSource = 'room' | 'inventory'

/** One physical miner (quantity already expanded). */
export interface OwnedMiner {
  uid: string            // unique per copy
  key: string            // identity of the model+rarity, used for duplicates and diffs
  name: string
  cells: number          // 1 or 2
  power: number          // Gh/s
  bonus: number          // %
  level: number | null   // 0 = common … null when unknown (inventory text)
  source: MinerSource
  rackId?: string        // where it currently sits (room JSON only)
  fromDatabase?: boolean // power filled in from the miner database
  imageId?: string       // RollerCoin miner id, for the miner picture
}

export interface RoomRack {
  id: string
  name: string
  rows: number           // shelves; each holds 2 cells
  bonus: number          // %
  fromDatabase?: boolean // bonus taken from the rack database
}

export interface ParseResult {
  miners: OwnedMiner[]
  racks: RoomRack[]
  warnings: string[]
}

let uidCounter = 0
const nextUid = () => `m${++uidCounter}`

export function formatHashrate(gh: number): string {
  if (!gh || gh <= 0) return '0 Gh/s'
  if (gh >= 1e12) return `${(gh / 1e12).toFixed(3)} Zh/s`
  if (gh >= 1e9) return `${(gh / 1e9).toFixed(3)} Eh/s`
  if (gh >= 1e6) return `${(gh / 1e6).toFixed(3)} Ph/s`
  if (gh >= 1e3) return `${(gh / 1e3).toFixed(3)} Th/s`
  return `${gh.toFixed(3)} Gh/s`
}

const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** "1.250 Eh/s" / "175,000 Ph/s" / "500 TH/S" -> Gh/s */
export function parseHashrate(text: string): number | null {
  const m = text.replace(/,/g, '').match(/([\d.]+)\s*([gtpez]h)\s*\/?\s*s?/i)
  if (!m) return null
  const v = parseFloat(m[1])
  const unit = POWER_UNITS[m[2].toLowerCase()]
  return isNaN(v) || !unit ? null : v * unit
}

// ── Room JSON (rollercoin.com room API response) ─────────────

export function parseRoomJson(text: string, dbRacks: { name: string; bonus: number; slots: number }[] = []): ParseResult {
  const warnings: string[] = []
  const start = text.indexOf('{')
  if (start < 0) throw new Error('No JSON found. Paste the whole room data, starting with {')
  let json: any
  try {
    json = JSON.parse(text.slice(start, text.lastIndexOf('}') + 1))
  } catch {
    throw new Error('The room data is not valid JSON. Make sure you copied all of it.')
  }
  const data = json?.data ?? json
  if (!Array.isArray(data?.miners) && !Array.isArray(data?.racks)) {
    throw new Error('This JSON has no "miners" or "racks" list.')
  }

  const racks: RoomRack[] = (data.racks ?? []).map((r: any) => {
    const width = Number(r.rack_info?.width) || 2
    const height = Number(r.rack_info?.height) || 4
    const db = dbRacks.find(d => normName(d.name) === normName(r.name ?? ''))
    // The API stores percentages x100 (e.g. 200 = 2%), like miners' bonus_percent
    const apiBonus = (Number(r.bonus) || 0) / 100
    if (width !== 2) warnings.push(`${r.name}: racks ${width} cells wide are treated as 2-wide`)
    return {
      id: String(r._id),
      name: r.name ?? 'Rack',
      rows: Math.max(1, Math.round((width * height) / 2)),
      bonus: db ? db.bonus : apiBonus,
      fromDatabase: !!db,
    }
  })

  const miners: OwnedMiner[] = (data.miners ?? []).map((m: any) => ({
    uid: nextUid(),
    key: `${m.miner_id ?? normName(m.name)}:${m.level ?? 0}`,
    name: m.name ?? 'Unknown miner',
    cells: Number(m.width) === 1 ? 1 : 2,
    power: Number(m.power) || 0,
    bonus: (Number(m.bonus_percent) || 0) / 100,
    level: Number.isFinite(Number(m.level)) ? Number(m.level) : null,
    source: 'room' as const,
    rackId: m.placement?.user_rack_id ? String(m.placement.user_rack_id) : undefined,
    imageId: m.miner_id ? String(m.miner_id) : undefined,
  }))

  return { miners, racks, warnings }
}

// ── Inventory text (copied from the inventory page) ──────────

const LABELS = /^(set|size:?|power|bonus|quantity:?|can'?t be sold|can be sold|miner details|sellable|not sellable)$/i

export function parseInventoryText(text: string, dbMiners: Miner[] = []): ParseResult {
  const warnings: string[] = []
  const miners: OwnedMiner[] = []
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)

  type Draft = { name: string; cells?: number; power?: number; bonus?: number; qty?: number }
  let cur: Draft | null = null
  let expect: 'size' | 'power' | 'bonus' | 'qty' | null = null

  const flush = () => {
    if (!cur) return
    let { power, bonus, cells } = cur
    let fromDatabase = false
    const db = dbMiners.find(d => normName(d.name) === normName(cur!.name))
    if (power == null || cells == null || bonus == null) {
      if (db) {
        const r = RARITY_KEYS.find(k => db[k]?.power != null)
        if (power == null && r) { power = db[r].power ?? undefined; fromDatabase = true }
        if (bonus == null && r) bonus = db[r].bonus ?? 0
        if (cells == null) cells = db.cell
      }
    }
    if (power == null) {
      warnings.push(`${cur.name}: no power found (not in the paste or the miner database), skipped`)
    } else {
      const qty = Math.max(1, cur.qty ?? 1)
      for (let i = 0; i < qty; i++) {
        miners.push({
          uid: nextUid(),
          key: `${normName(cur.name)}:${Math.round(power)}`,
          name: cur.name,
          cells: cells === 1 ? 1 : 2,
          power,
          bonus: bonus ?? 0,
          level: null,
          source: 'inventory',
          fromDatabase,
          imageId: db?.id,
        })
      }
    }
    cur = null
  }

  for (const line of lines) {
    const lower = line.toLowerCase()

    // Values that follow a label line
    if (expect === 'size') { const n = line.match(/(\d+)/); if (cur && n) cur.cells = +n[1]; expect = null; continue }
    if (expect === 'power') { const p = parseHashrate(line); if (cur && p != null) cur.power = p; expect = null; continue }
    if (expect === 'bonus') { const b = line.replace(',', '.').match(/([\d.]+)/); if (cur && b) cur.bonus = parseFloat(b[1]); expect = null; continue }
    if (expect === 'qty') { const q = line.match(/(\d+)/); if (cur && q) cur.qty = +q[1]; expect = null; continue }

    // Labels, possibly with the value on the same line ("Size: 2 Cells")
    if (/^size\b/.test(lower)) { const n = line.match(/(\d+)/); if (n && cur) cur.cells = +n[1]; else expect = 'size'; continue }
    if (/^power\b/.test(lower)) { const p = parseHashrate(line); if (p != null && cur) cur.power = p; else expect = 'power'; continue }
    if (/^bonus\b/.test(lower)) { const b = line.match(/([\d.]+)/); if (b && cur) cur.bonus = parseFloat(b[1]); else expect = 'bonus'; continue }
    if (/^quantity\b/.test(lower)) { const q = line.match(/(\d+)/); if (q && cur) cur.qty = +q[1]; else expect = 'qty'; continue }
    if (/^miner details$/i.test(line)) { flush(); continue }
    if (LABELS.test(line)) continue
    if (/^(current miners in room|and from inventory|from inventory|inventory)\b/i.test(line)) continue

    // Anything else is the name of the next miner
    flush()
    cur = { name: line }
  }
  flush()

  return { miners, racks: [], warnings }
}

// ── Optimizer ────────────────────────────────────────────────

/** One rack shelf: either one 2-cell miner, or up to two 1-cell miners. */
interface Unit { miners: OwnedMiner[]; power: number }

export interface RackLayout {
  rack: RoomRack
  rows: OwnedMiner[][]   // rows[i] = miners on that shelf (0, 1 or 2)
  rawPower: number
  boostedPower: number   // raw x (1 + rack bonus)
}

export interface Layout {
  racks: RackLayout[]
  rawPower: number
  boostedPower: number
  placed: OwnedMiner[]
  unplaced: OwnedMiner[]
}

function buildLayout(racks: RoomRack[], rowsByRack: Map<string, OwnedMiner[][]>, all: OwnedMiner[]): Layout {
  const placedIds = new Set<string>()
  const out: RackLayout[] = racks.map(rack => {
    const rows = rowsByRack.get(rack.id) ?? Array.from({ length: rack.rows }, () => [])
    const raw = rows.flat().reduce((s, m) => s + m.power, 0)
    rows.flat().forEach(m => placedIds.add(m.uid))
    return { rack, rows, rawPower: raw, boostedPower: raw * (1 + rack.bonus / 100) }
  })
  return {
    racks: out,
    rawPower: out.reduce((s, r) => s + r.rawPower, 0),
    boostedPower: out.reduce((s, r) => s + r.boostedPower, 0),
    placed: all.filter(m => placedIds.has(m.uid)),
    unplaced: all.filter(m => !placedIds.has(m.uid)),
  }
}

/** The room as it is now (from the room JSON placements). */
export function currentLayout(racks: RoomRack[], miners: OwnedMiner[]): Layout {
  const rowsByRack = new Map<string, OwnedMiner[][]>()
  for (const rack of racks) {
    const rows: OwnedMiner[][] = Array.from({ length: rack.rows }, () => [])
    const here = miners.filter(m => m.rackId === rack.id)
    let i = 0
    for (const m of here) {
      while (i < rows.length && rows[i].reduce((s, x) => s + x.cells, 0) + m.cells > 2) i++
      if (i < rows.length) rows[i].push(m)
    }
    rowsByRack.set(rack.id, rows)
  }
  return buildLayout(racks, rowsByRack, miners)
}

/**
 * Best layout for raw power (+ rack bonuses).
 *
 * Every shelf holds 2 cells, so the choice per shelf is "one 2-cell miner" vs
 * "the best pair of 1-cell miners". Pairing the 1-cell miners in descending
 * order and taking the strongest shelf-units first is optimal; then the
 * strongest units go to the shelves with the highest rack bonus.
 */
export function optimizeLayout(racks: RoomRack[], miners: OwnedMiner[]): Layout {
  const twoCell = miners.filter(m => m.cells >= 2).sort((a, b) => b.power - a.power)
  const oneCell = miners.filter(m => m.cells < 2).sort((a, b) => b.power - a.power)

  const units: Unit[] = twoCell.map(m => ({ miners: [m], power: m.power }))
  for (let i = 0; i < oneCell.length; i += 2) {
    const pair = oneCell.slice(i, i + 2)
    units.push({ miners: pair, power: pair.reduce((s, m) => s + m.power, 0) })
  }
  units.sort((a, b) => b.power - a.power)

  // Every shelf in the room, best rack bonus first
  const shelves = racks
    .flatMap(rack => Array.from({ length: rack.rows }, (_, row) => ({ rack, row })))
    .sort((a, b) => b.rack.bonus - a.rack.bonus)

  const rowsByRack = new Map<string, OwnedMiner[][]>(
    racks.map(r => [r.id, Array.from({ length: r.rows }, () => [] as OwnedMiner[])]),
  )
  shelves.forEach((s, i) => {
    const u = units[i]
    if (u) rowsByRack.get(s.rack.id)![s.row] = u.miners
  })

  // Keep each rack's strongest shelves at the top for readability
  for (const rows of rowsByRack.values()) {
    rows.sort((a, b) => b.reduce((s, m) => s + m.power, 0) - a.reduce((s, m) => s + m.power, 0))
  }
  return buildLayout(racks, rowsByRack, miners)
}

/** Sum of bonus % over unique miner models (duplicates count once). */
export function collectionBonus(miners: OwnedMiner[]): number {
  const seen = new Map<string, number>()
  for (const m of miners) {
    const id = `${normName(m.name)}:${m.level ?? Math.round(m.power)}`
    if (!seen.has(id)) seen.set(id, m.bonus)
  }
  return [...seen.values()].reduce((s, b) => s + b, 0)
}

export interface MoveLine { name: string; power: number; cells: number; count: number }

/** What to take off racks and what to put on, grouped by miner. */
export function diffLayouts(current: Layout, best: Layout): { remove: MoveLine[]; place: MoveLine[] } {
  const group = (list: OwnedMiner[]) => {
    const map = new Map<string, MoveLine>()
    for (const m of list) {
      const k = `${m.name}|${Math.round(m.power)}|${m.cells}`
      const e = map.get(k) ?? { name: m.name, power: m.power, cells: m.cells, count: 0 }
      e.count++
      map.set(k, e)
    }
    return map
  }
  const cur = group(current.placed)
  const nxt = group(best.placed)
  const remove: MoveLine[] = []
  const place: MoveLine[] = []
  for (const [k, c] of cur) {
    const n = nxt.get(k)?.count ?? 0
    if (c.count > n) remove.push({ ...c, count: c.count - n })
  }
  for (const [k, n] of nxt) {
    const c = cur.get(k)?.count ?? 0
    if (n.count > c) place.push({ ...n, count: n.count - c })
  }
  const byPower = (a: MoveLine, b: MoveLine) => b.power - a.power
  return { remove: remove.sort(byPower), place: place.sort(byPower) }
}

/**
 * The room JSON lists the miners on racks and the inventory page lists the
 * miners that are NOT placed, so everything the player owns is room + inventory.
 */
export function mergePools(room: OwnedMiner[], inventory: OwnedMiner[]): OwnedMiner[] {
  return [...room, ...inventory]
}
