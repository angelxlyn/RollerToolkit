import { formatHashrate } from '../../lib/utils'
// ============================================
// Room Optimizer — parse RollerCoin data and find the
// rack layout with the highest raw power.
//
// How RollerCoin counts it:
//  - Raw power = sum of power of miners PLACED on racks (inventory adds none).
//  - A rack's bonus % boosts only the miners on that rack.
//  - Bonus % comes from the UNIQUE miners placed on racks (each model+rarity once);
//    inventory miners add none until placed (see "Power rules" below).
//  - Racks are 2 cells wide: a 2-cell miner fills a row, 1-cell miners pair up.
// ============================================

import type { Miner } from '../../types'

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
  slot?: { x: number; y: number } // exact spot on that rack: x = side (0/1), y = shelf
  fromDatabase?: boolean // a value missing from the paste was filled in from the miner database
  imageId?: string       // RollerCoin image name (= miner `filename`), for the miner picture
}

export interface RoomRack {
  id: string
  name: string
  rows: number           // shelves; each holds 2 cells
  bonus: number          // %
  fromDatabase?: boolean // bonus missing from the paste, taken from the rack database
  imageId?: string       // rack model id, for the rack picture
  room?: number          // 1-based room number the rack sits in
  assumed?: boolean      // placeholder rack filling an empty slot (not owned)
  pos?: { x: number; y: number } // spot in the room grid (x = column, y = row), from the room data
  inventory?: boolean    // a rack from the inventory paste (not in the room yet)
}

/** A rack in the rack database: its RollerCoin id (also the picture), bonus % and cells. */
export interface DbRack { id?: string; name: string; bonus: number; slots: number; set?: string | null; sellable?: boolean | null; released?: string | null }

export interface ParseResult {
  miners: OwnedMiner[]
  racks: RoomRack[]
  warnings: string[]
  /** lines that can't be right (a power the miner doesn't have): left out, shown as errors */
  errors?: string[]
  /** Room numbers (1-based) the player owns, when the room data says so */
  ownedRooms?: number[]
  /** the room's look (RollerCoin appearance id), when the room data has it */
  appearanceId?: string
}

/** How many racks each room can hold (room 1 = 8x3 grid, rooms 2-4 = 12x3). */
export const ROOM_RACK_SLOTS: Record<number, number> = { 1: 12, 2: 18, 3: 18, 4: 18 }
export const ROOM_NUMBERS = [1, 2, 3, 4]

/** A Regular Rack 8 used to fill an empty rack slot. */
export function placeholderRack(room: number, slot: number, pos?: { x: number; y: number }): RoomRack {
  return {
    id: pos ? `room${room}_at${pos.x}_${pos.y}` : `room${room}_slot${slot}`,
    name: 'Regular Rack 8', rows: 4, bonus: 0, room, assumed: true, pos,
  }
}

/** Rack grid of a room, as in the game: 3 rows; room 1 is 4 racks wide, rooms 2-4 are 6 wide. */
export const ROOM_GRID_ROWS = 3
export const roomGridCols = (room: number) => Math.round((ROOM_RACK_SLOTS[room] ?? 18) / ROOM_GRID_ROWS)

/**
 * How the game draws those slots. RollerCoin's room data uses a logical grid (x, y),
 * 4x3 in room 1 and 6x3 in rooms 2-4. Read row by row, the slots fill the room's
 * shelves in order on an 8-wide floor:
 *   room 1:    8 racks, then 4 centred below (the top of the room is decoration)
 *   rooms 2-4: 4 centred along the back wall, 8 in the middle, 6 at the front (left side)
 */
export const ROOM_VISUAL_COLS = 8
const span = (row: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ row, col: from + i }))
const BIG_ROOM = [...span(0, 2, 5), ...span(1, 0, 7), ...span(2, 0, 5)]
export const ROOM_VISUAL_SPOTS: Record<number, { row: number; col: number }[]> = {
  1: [...span(0, 0, 7), ...span(1, 2, 5)],
  2: BIG_ROOM, 3: BIG_ROOM, 4: BIG_ROOM,
}
export const roomVisualRows = (room: number) => Math.max(...(ROOM_VISUAL_SPOTS[room] ?? BIG_ROOM).map(s => s.row)) + 1
/** Where logical slot (x, y) of a room is drawn. */
export function visualSpot(room: number, x: number, y: number): { row: number; col: number } | undefined {
  return (ROOM_VISUAL_SPOTS[room] ?? BIG_ROOM)[y * roomGridCols(room) + x]
}
/** The logical slot (x, y) of a spot as drawn (the other way round from visualSpot). */
export function logicalSpot(room: number, row: number, col: number): { x: number; y: number } | undefined {
  const i = (ROOM_VISUAL_SPOTS[room] ?? BIG_ROOM).findIndex(s => s.row === row && s.col === col)
  if (i < 0) return undefined
  const cols = roomGridCols(room)
  return { x: i % cols, y: Math.floor(i / cols) }
}

/** What's being dragged in the Room Simulator while editing (one at a time) */
export type RoomDrag =
  | { kind: 'miner'; uid: string }                    // a miner in the room, or one of yours from the inventory
  | { kind: 'dbMiner'; id: string; level: number }    // from All items
  | { kind: 'rack'; id: string }                      // a rack in the room
  | { kind: 'invRack'; rack: RoomRack }               // one of your inventory racks
  | { kind: 'dbRack'; rack: DbRack }                  // from All items
export const dragIsMiner = (d: RoomDrag | null) => d?.kind === 'miner' || d?.kind === 'dbMiner'

/**
 * Where each rack of a room is drawn. Racks keep their spot from the room data;
 * racks without one (or with a clashing one) take the first free spot, row by row.
 */
export function rackPositions(room: number, racks: RoomRack[]): Map<string, { x: number; y: number }> {
  const cols = roomGridCols(room)
  const out = new Map<string, { x: number; y: number }>()
  const used = new Set<string>()
  const here = racks.filter(r => (r.room ?? 1) === room)
  for (const r of here) {
    const p = r.pos
    if (p && p.x >= 0 && p.x < cols && p.y >= 0 && p.y < ROOM_GRID_ROWS && !used.has(`${p.x},${p.y}`)) {
      used.add(`${p.x},${p.y}`); out.set(r.id, p)
    }
  }
  for (const r of here) {
    if (out.has(r.id)) continue
    const spot = freeSpotsFrom(cols, used)[0]
    if (!spot) break
    used.add(`${spot.x},${spot.y}`); out.set(r.id, spot)
  }
  return out
}

function freeSpotsFrom(cols: number, used: Set<string>) {
  const out: { x: number; y: number }[] = []
  for (let y = 0; y < ROOM_GRID_ROWS; y++) for (let x = 0; x < cols; x++) if (!used.has(`${x},${y}`)) out.push({ x, y })
  return out
}

/** Empty rack spots of a room, row by row. */
export function freeRackSpots(room: number, racks: RoomRack[]) {
  const used = new Set([...rackPositions(room, racks).values()].map(p => `${p.x},${p.y}`))
  return freeSpotsFrom(roomGridCols(room), used)
}

/** Stable ids per paste ("r0", "r1"… for the room, "i0"… for inventory), so a saved layout still matches after a reload. */
const uidMaker = (prefix: string) => { let n = 0; return () => `${prefix}${n++}` }

export { formatHashrate } // shared helper, kept importable from here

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

export function parseRoomJson(text: string, dbRacks: DbRack[] = []): ParseResult {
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

  // Room ids -> room number (room level 0 = Room 1)
  const roomList: any[] = [...(data.rooms ?? []), ...(data.rooms_available ?? [])]
  const roomNumberById = new Map<string, number>()
  for (const r of roomList) {
    const level = Number(r?.room_info?.level)
    if (r?._id && Number.isFinite(level)) roomNumberById.set(String(r._id), level + 1)
  }
  const ownedRooms = [...new Set(
    (data.rooms_available ?? data.rooms ?? [])
      .map((r: any) => Number(r?.room_info?.level) + 1)
      .filter((n: number) => ROOM_NUMBERS.includes(n)),
  )].sort() as number[]

  const racks: RoomRack[] = (data.racks ?? []).map((r: any) => {
    const width = Number(r.rack_info?.width) || 2
    const height = Number(r.rack_info?.height) || 4
    // Pasted data wins; the rack database only fills a bonus the paste doesn't have.
    // The API stores percentages x100 (e.g. 200 = 2%), like miners' bonus_percent
    const hasBonus = r.bonus != null && r.bonus !== '' && Number.isFinite(Number(r.bonus))
    const apiBonus = hasBonus ? Number(r.bonus) / 100 : 0
    const db = hasBonus ? undefined : dbRacks.find(d => normName(d.name) === normName(r.name ?? ''))
    if (width !== 2) warnings.push(`${r.name}: racks ${width} cells wide are treated as 2-wide`)
    return {
      id: String(r._id),
      name: r.name ?? 'Rack',
      rows: Math.max(1, Math.round((width * height) / 2)),
      bonus: db ? db.bonus : apiBonus,
      fromDatabase: !!db,
      imageId: r.rack_id ? String(r.rack_id) : undefined,
      room: roomNumberById.get(String(r.placement?.user_room_id))
        ?? (Number.isFinite(Number(r.placement?.room_level)) ? Number(r.placement.room_level) + 1 : 1),
      pos: Number.isFinite(Number(r.placement?.x)) && Number.isFinite(Number(r.placement?.y))
        ? { x: Number(r.placement.x), y: Number(r.placement.y) }
        : undefined,
    }
  })

  const nextUid = uidMaker('r')
  const miners: OwnedMiner[] = (data.miners ?? []).map((m: any) => ({
    uid: nextUid(),
    // same identity as inventory miners: model name + power (rarities differ in power)
    key: `${normName(m.name ?? '')}:${Math.round(Number(m.power) || 0)}`,
    name: m.name ?? 'Unknown miner',
    cells: Number(m.width) === 1 ? 1 : 2,
    power: Number(m.power) || 0,
    bonus: (Number(m.bonus_percent) || 0) / 100,
    level: Number.isFinite(Number(m.level)) ? Number(m.level) : null,
    source: 'room' as const,
    rackId: m.placement?.user_rack_id ? String(m.placement.user_rack_id) : undefined,
    slot: Number.isFinite(Number(m.placement?.y))
      ? { x: Number(m.placement?.x) || 0, y: Number(m.placement.y) }
      : undefined,
    imageId: m.filename ? String(m.filename) : undefined,
  }))

  const appearanceId = data.appearance?.id ?? data.appearance?._id
  return { miners, racks, warnings, ownedRooms: ownedRooms.length ? ownedRooms : undefined, appearanceId: appearanceId ? String(appearanceId) : undefined }
}

/**
 * The inventory page rounds power to 3 digits ("3.163 Ph/s" for 3,162,810 Gh/s), so a miner you have in the room
 * and in the inventory could look like two different miners: its bonus would count twice and the optimizer
 * would weigh the copies separately. An inventory miner whose name matches a room miner and whose power is
 * within that rounding (and the same size) takes the room miner's identity, exact power and bonus.
 * Rarities differ in power far more than the rounding, so they stay apart.
 */
export function matchToRoom(room: OwnedMiner[], inventory: OwnedMiner[]): OwnedMiner[] {
  const byName = new Map<string, OwnedMiner[]>()
  for (const m of room) {
    const k = normName(m.name)
    const list = byName.get(k) ?? []
    if (!list.some(x => x.key === m.key)) list.push(m)
    byName.set(k, list)
  }
  return inventory.map(m => {
    const near = (byName.get(normName(m.name)) ?? [])
      .filter(r => Math.min(2, r.cells) === Math.min(2, m.cells) && Math.abs(r.power - m.power) <= Math.max(r.power, m.power) * 0.0006)
      .sort((a, b) => Math.abs(a.power - m.power) - Math.abs(b.power - m.power))[0]
    return near && near.key !== m.key
      ? { ...m, key: near.key, power: near.power, bonus: near.bonus, level: near.level ?? m.level, imageId: m.imageId ?? near.imageId }
      : m
  })
}

// ── Inventory text (copied from the inventory page) ──────────

const LABELS = /^(set|size:?|power|bonus|quantity:?|can'?t be sold|can be sold|miner details|racks? details|sellable|not sellable)$/i

/** Words the inventory page puts in front of some rack names ("BronzeOrganic Rack 8"): not part of the name. */
const RACK_TIER = /^(bronze|silver|gold|golden|platinum|diamond|common|uncommon|rare|epic|legendary|unreal)\s*/i

/** The rack database entry for a pasted rack name (and its set, when several racks share a name). */
export function findDbRack(name: string, set: string | null | undefined, dbRacks: DbRack[]): DbRack | undefined {
  const byName = (n: string) => dbRacks.filter(d => normName(d.name) === normName(n))
  let found = byName(name)
  if (!found.length) { const bare = name.replace(RACK_TIER, ''); if (bare !== name) found = byName(bare) }
  if (found.length > 1 && set) found = found.filter(d => d.set && normName(d.set) === normName(set)).concat(found).slice(0, 1)
  return found[0]
}
const NOISE_WORDS = /^(open|close|buy|sell|use|merge|info|details|more|less|show|hide|all|select|cancel|ok|new|sale|x)$/i

/** A miner name has letters and is not a lone number, counter, price or button word. */
function isPlausibleName(line: string): boolean {
  if (line.length < 2) return false
  if (!/[a-z]/i.test(line)) return false                       // "1", "3", "4", "100%"
  if (/^[x×]\s*\d+$/i.test(line)) return false                   // "x3"
  if (/^[\d.,\s]+\s*(rlt|rst|%|gh\/s|th\/s|ph\/s|eh\/s|zh\/s)$/i.test(line)) return false
  if (NOISE_WORDS.test(line)) return false
  return true
}

/**
 * Inventory copied as JSON from the game's own request (storage/inventory/miners…).
 * Tolerant about the wrapper: finds the list of miner objects wherever it sits.
 * Power is in Gh/s and bonus_percent is x100, like the room data.
 */
function parseInventoryJson(text: string): ParseResult | null {
  let json: any
  try { json = JSON.parse(text.slice(text.search(/[[{]/))) } catch { return null }
  const root = json?.data ?? json
  const list: any[] | undefined = [root?.items, root?.miners, root?.list, root?.data, root]
    .find(v => Array.isArray(v) && v.some(x => x && typeof x === 'object' && 'power' in x))
  if (!list) return null
  const miners: OwnedMiner[] = []
  const warnings: string[] = []
  const nextUid = uidMaker('i')
  for (const it of list) {
    const name = String(it?.name ?? it?.miner?.name ?? '').trim()
    const power = Number(it?.power ?? it?.miner?.power)
    if (!name || !Number.isFinite(power)) continue
    const bonusRaw = Number(it?.bonus_percent ?? it?.percent ?? it?.miner?.bonus_percent ?? 0)
    const qty = Math.max(1, Math.round(Number(it?.quantity ?? it?.count ?? it?.amount ?? 1)) || 1)
    const level = Number.isFinite(Number(it?.level)) ? Number(it.level) : null
    const id = it?.filename ?? it?.miner?.filename
    for (let i = 0; i < qty; i++) {
      miners.push({
        uid: nextUid(),
        key: `${normName(name)}:${Math.round(power)}`,
        name,
        cells: Number(it?.width ?? it?.miner?.width) === 1 ? 1 : 2,
        power,
        bonus: (Number.isFinite(bonusRaw) ? bonusRaw : 0) / 100,
        level,
        source: 'inventory',
        imageId: id ? String(id) : undefined,
      })
    }
  }
  if (miners.length === 0) warnings.push('The inventory JSON had no miners in a recognised format.')
  return { miners, racks: [], warnings }
}

/** kind: what the box holds. 'miners' never makes racks (miners in a set have a "Set" line too); 'racks' makes only racks. */
export function parseInventoryText(text: string, dbMiners: Miner[] = [], dbRacks: DbRack[] = [], kind: 'miners' | 'racks' | 'auto' = 'auto'): ParseResult {
  // JSON copied from the game's inventory request
  if (/^\s*[[{]/.test(text)) {
    const fromJson = parseInventoryJson(text)
    if (fromJson) return fromJson
  }
  const warnings: string[] = []
  const errors: string[] = []
  const miners: OwnedMiner[] = []
  const racks: RoomRack[] = []
  const nextUid = uidMaker('i')
  const nextRack = uidMaker('ir')
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)

  // racks look like miners on the page: name, "Set", set name, "Size:", "8 Cells", "Quantity:", 3, "Racks details"
  // num: the number just above the name. For a miner it's its rarity level (none = Common, 1 = Uncommon, 2 = Rare … 5 = Unreal),
  // not how many: that's the "Quantity:" line. For a rack (no rarity) it's how many.
  type Draft = { name: string; cells?: number; power?: number; bonus?: number; qty?: number; num?: number; rack?: boolean; set?: string }
  let cur: Draft | null = null
  let expect: 'size' | 'power' | 'bonus' | 'qty' | 'set' | null = null
  let pendingQty: number | null = null   // the number above the name (see Draft.num)

  const hasStats = (d: Draft) => d.power != null || d.cells != null || d.bonus != null || d.qty != null
  const flushRack = (d: Draft) => {
    const db = findDbRack(d.name, d.set, dbRacks)
    if (!db && d.cells == null && d.qty == null && d.num == null) return   // stray text (a set name, a label), not a rack
    const cells = d.cells ?? db?.slots ?? 8
    const name = db?.name ?? d.name.replace(RACK_TIER, '')
    if (!db) warnings.push(`${d.name}: not in the rack database, so its bonus is 0%`)
    for (let i = 0; i < Math.max(1, d.qty ?? d.num ?? 1); i++) {
      racks.push({ id: nextRack(), name, rows: Math.max(1, Math.round(cells / 2)), bonus: db?.bonus ?? 0, fromDatabase: !!db, imageId: db?.id, inventory: true })
    }
  }
  const flush = () => {
    if (!cur) return
    if (cur.rack) { flushRack(cur); cur = null; return }
    if (!hasStats(cur)) { cur = null; return } // stray text, not a miner
    // a name with only a count before it and no power, size or bonus is page text from a whole-page copy (Ctrl+A):
    // "minersMiners" 1202, "info img", "About us"… unless the miner database knows the name
    if (cur.power == null && cur.cells == null && cur.bonus == null && !dbMiners.some(d => normName(d.name) === normName(cur!.name))) { cur = null; return }
    let { power, bonus, cells } = cur
    let fromDatabase = false
    const db = dbMiners.find(d => normName(d.name) === normName(cur!.name))
    // Rarity isn't in the inventory text: if the database knows this miner, pick the
    // rarity whose power matches the pasted power (display only)
    const levelFromDb = (p: number | undefined) => {
      if (!db || p == null) return null
      const i = RARITY_KEYS.findIndex(k => db[k]?.power != null && Math.abs((db[k].power as number) - p) <= Math.max(1, p * 1e-6))
      return i >= 0 ? i : null
    }
    // a known miner with a power none of its rarities has (typed by hand, not copied): not a real miner, left out.
    // Loose match, since the page rounds to 3 decimals (1.2345 Eh/s shows as 1.235 Eh/s)
    if (db && cur.power != null && !RARITY_KEYS.some(k => db[k]?.power != null && Math.abs((db[k].power as number) - cur!.power!) <= cur!.power! * 1e-3)) {
      errors.push(`${cur.name}: ${formatHashrate(cur.power)} isn't a real power for this miner (none of its rarities has it), so it was left out. Copy it from RollerCoin instead of typing it.`)
      cur = null
      return
    }
    // the rarity: the one whose pasted power matches the database, else the number above the name
    const numLevel = cur.num != null && cur.num <= 5 && (!db || db[RARITY_KEYS[cur.num]]?.power != null) ? cur.num : null
    const level = levelFromDb(power) ?? numLevel
    if (power == null || cells == null || bonus == null) {
      if (db) {
        // a missing value comes from that rarity, else the first one
        const lv = level
        const r = lv != null ? RARITY_KEYS[lv] : RARITY_KEYS.find(k => db[k]?.power != null)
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
          level,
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
    if (expect === 'set') { if (cur) cur.set = line; expect = null; continue }
    // "2 Cells" / "8 Cells": the size, on its own line in the card layout
    const cellsLine = line.match(/^(\d+)\s*cells?\b/i)
    if (cellsLine) { if (cur) cur.cells = +cellsLine[1]; continue }
    if (/^set badge$/i.test(line)) continue

    // Labels, possibly with the value on the same line ("Size: 2 Cells")
    if (/^size\b/.test(lower)) { const n = line.match(/(\d+)/); if (n && cur) cur.cells = +n[1]; else expect = 'size'; continue }
    if (/^power\b/.test(lower)) { const p = parseHashrate(line); if (p != null && cur) cur.power = p; else expect = 'power'; continue }
    if (/^bonus\b/.test(lower)) { const b = line.match(/([\d.]+)/); if (b && cur) cur.bonus = parseFloat(b[1]); else expect = 'bonus'; continue }
    if (/^quantity\b/.test(lower)) { const q = line.match(/(\d+)/); if (q && cur) cur.qty = +q[1]; else expect = 'qty'; continue }
    if (/^miner details$/i.test(line)) { flush(); continue }
    if (/^racks? details$/i.test(line)) { if (cur && kind !== 'miners') cur.rack = true; flush(); continue }
    if (/^set$/i.test(line)) { if (cur && kind !== 'miners') cur.rack = true; expect = 'set'; continue }
    if (LABELS.test(line)) continue
    if (/^(current miners in room|and from inventory|from inventory|inventory)\b/i.test(line)) continue

    // The inventory grid (one card per miner): "1" (how many), "Sleeper's Visage", "300.000 Ph/s | 10%".
    // The count comes before the name; the power and bonus may share a line.
    if (/^[x×]?\s*\d+$/i.test(line)) { pendingQty = +line.replace(/\D/g, ''); continue }
    if (/^(i{1,3}|iv|v|vi)$/i.test(line)) continue                    // rarity badge
    const hr = /\d/.test(line) ? parseHashrate(line.split('|')[0]) : null
    if (hr != null && /[gtpez]h\/s/i.test(line)) {
      if (cur) {
        cur.power = hr
        // the bonus after the power: "300.000 Ph/s | 10%", or on a phone copy without the bar: "95.000 Ph/s30%"
        const b = line.replace(',', '.').match(/h\/s\s*\|?\s*([\d.]+)\s*%/i)
        if (b) cur.bonus = parseFloat(b[1])
      }
      continue
    }
    if (/^\|?\s*[\d.,]+\s*%$/.test(line)) { if (cur && cur.power != null && cur.bonus == null) cur.bonus = parseFloat(line.replace(/[|%\s]/g, '').replace(',', '.')); continue }

    // Page noise copied along with the miners: buttons ("open"), badges and
    // counters ("x3"), prices — never a miner name
    if (!isPlausibleName(line)) continue

    // A new name: finish the previous miner. If the previous "name" never got
    // any stats, it was stray text, so just replace it.
    if (cur && !hasStats(cur) && !(kind === 'racks' && cur.num != null)) { cur.name = line; if (pendingQty != null) cur.num = pendingQty }
    else { flush(); cur = { name: line, num: pendingQty ?? undefined, rack: kind === 'racks' || undefined } }
    pendingQty = null
  }
  flush()

  return { miners, racks, warnings, errors }
}

// ── Optimizer ────────────────────────────────────────────────
//
// Power that isn't from placed miners, known when the profile is fetched by username.
// RollerCoin's user-power-data adds up exactly as:
//   current_power = miners + games + bonus + racks + temp + freon + hamster − decrease
//   bonus         = (miners + games) x bonus_percent        (bonus_percent is x100)
//   max_power     = miners x (1 + bonus_percent) + racks   (league power)
// Only league power counts for leagues (the room's own math, Layout.totalPower). RollerCoin's profile
// power (user-power-data, all Gh/s), checked against a player with freon and a running hamster:
//   current_power is the player's TOTAL power
//   bonus_percent = room bonus% + freon% + hamster%   (x100: 348215 = 522% + 2,450.15% + 510%)
//   bonus   = (miners + games) × bonus_percent       — freon and the hamster are both inside it
//   freon   = (miners + games) × freon%              (freon% isn't sent: freon ÷ (miners + games))
//   hamster = (miners + games) × hamster%            (hamster_expedition_bonus_percent, x100: 51000 = 510%;
//                                                     its power is hamster_expedition_bonus_power). That's a
//                                                     hamster on Remote Bonus; one on Remote Power is counted in
//                                                     temporary power instead, mixed with event boosts, so it
//                                                     can't be told apart there (the player can type its %)
//   temp    = temporary power: event boosts that last a few days
//   current = miners + games + bonus + racks + temp − decrease
// The player can type their freon % and hamster %; freon and the hamster then follow miner power.
export interface RcPowerSnapshot {
  miners: number; games: number; bpPercent: number; racks: number
  bonus: number          // RollerCoin's bonus power, freon included
  temp: number; freon: number; decrease: number
  freonPct: number       // freon ÷ (miners + games), as a fraction (20.5 = 2,050%)
  hamster?: number       // the hamster's boost power (inside bonus); missing in older saves
  hamsterPct?: number    // as a fraction (5.1 = 510%)
  other: number          // anything left over in current power, kept as is
  current: number
  v?: 5                  // older saves read freon and the hamster differently
}
export interface ExtraPower {
  rc?: RcPowerSnapshot
  // v2 (older saves): games + one flat number
  games: number
  flat: number
}
/** what the player typed instead of RollerCoin's numbers (fractions: 20.5 = 2,050%) */
export interface PowerOverrides { freonPct?: number | null; hamsterPct?: number | null; games?: number | null }

const num = (v: unknown) => Number(v) || 0

/** Builds the snapshot from RollerCoin's user-power-data response (all Gh/s). */
export function extraFromRcPower(p: Record<string, unknown>): ExtraPower {
  const miners = num(p.miners), games = num(p.games), racks = num(p.racks)
  const bpPercent = num(p.bonus_percent) / 100
  const temp = num(p.temp), freon = num(p.freon), decrease = num(p.decrease)
  const current = num(p.current_power)
  const bonus = p.bonus != null ? num(p.bonus) : (miners + games) * bpPercent / 100 + freon
  const rest = current - (miners + games + bonus + racks + temp - decrease)
  const base = miners + games
  const hamsterPct = num(p.hamster_expedition_bonus_percent) / 10000
  const hamster = p.hamster_expedition_bonus_power != null ? num(p.hamster_expedition_bonus_power) : base * hamsterPct
  return {
    rc: {
      miners, games, bpPercent, racks, bonus, temp, freon, decrease, current, hamster, hamsterPct,
      freonPct: base > 0 ? freon / base : 0,
      // RollerCoin's numbers are rounded: a leftover under 0.01% of current power is just that
      other: Math.abs(rest) < Math.max(1, current * 1e-4) ? 0 : rest,
      v: 5,
    },
    games,
    flat: temp - decrease,
  }
}

export interface PowerBreakdown {
  raw: number; bpPercent: number; rackBonus: number
  league: number         // counts for leagues (the room's own math)
  miners: number         // RollerCoin's miner power, moved by the room changes
  bonus: number          // room bonus on miners + games (without freon)
  games: number; racks: number; decrease: number; other: number
  freon: number; freonPct: number
  hamster: number; hamsterPct: number   // only when the player typed their hamster %
  temp: number           // temporary power (the hamster's share taken out when its % is typed)
  total: number          // RollerCoin's current power: everything
  rc: boolean            // from a fetched profile
}

/**
 * Power for a layout. League power is the room's own math (what the league limit uses). The total starts
 * from RollerCoin's exact numbers for the fetched room and moves by what the changes add or remove (miner
 * power, bonus %, rack bonus, set power, and the freon and hamster that follow miner power), so the
 * unchanged room shows exactly RollerCoin's numbers.
 * addRaw: extra miner power to try ("what if I add this much").
 */
export function powerBreakdown(
  layout: Pick<Layout, 'rawPower' | 'bpPercent' | 'rackBonusPower' | 'totalPower'> & Partial<Pick<Layout, 'setPower'>>,
  original: Pick<Layout, 'rawPower' | 'bpPercent' | 'rackBonusPower' | 'totalPower'> & Partial<Pick<Layout, 'setPower'>> | null,
  extra: ExtraPower | null | undefined,
  addRaw = 0,
  overrides: PowerOverrides = {},
): PowerBreakdown {
  const league = layout.totalPower + addRaw * (1 + layout.bpPercent / 100)
  const base = { raw: layout.rawPower + addRaw, bpPercent: layout.bpPercent, rackBonus: layout.rackBonusPower, league }
  const rc = extra?.rc
  if (!extra || !rc || !original || rc.v !== 5) {
    // without a fetched room: what the player typed (games power, freon %, hamster %) on top of the room's own math
    const flat = extra ? extra.games * (1 + layout.bpPercent / 100) + extra.flat : 0
    const miners = layout.rawPower + addRaw
    const games = overrides.games ?? 0
    const freonPct = overrides.freonPct ?? 0, hamsterPct = overrides.hamsterPct ?? 0
    const freon = (miners + games) * freonPct, hamster = (miners + games) * hamsterPct
    return { ...base, miners, bonus: 0, games, racks: 0, decrease: 0, other: 0,
      freon, freonPct, hamster, hamsterPct, temp: 0, total: league + flat + games + freon + hamster, rc: false }
  }
  const rcBase = rc.miners + rc.games
  const miners = Math.max(0, rc.miners + layout.rawPower - original.rawPower + addRaw)
  const nowBase = miners + rc.games
  // room bonus: RollerCoin's exact multiplier (bonus without freon and the hamster), plus what the room changes add
  const exactBp = rcBase > 0 ? (rc.bonus - rc.freon - (rc.hamster ?? 0)) / rcBase : rc.bpPercent / 100
  const bonus = nowBase * (exactBp + (layout.bpPercent - original.bpPercent) / 100)
  const rackDelta = layout.rackBonusPower - original.rackBonusPower + (layout.setPower ?? 0) - (original.setPower ?? 0)
  const freonPct = overrides.freonPct ?? rc.freonPct
  const freon = nowBase * freonPct
  // the hamster multiplies miners + games like freon (RollerCoin counts it inside its bonus); a typed % wins.
  // Older saves didn't have it: there a typed hamster % is taken out of temporary power, as before
  const hamsterPct = overrides.hamsterPct ?? rc.hamsterPct ?? 0
  const hamster = nowBase * hamsterPct
  const temp = rc.hamster != null ? rc.temp : Math.max(0, rc.temp - rc.miners * hamsterPct)
  const total = miners + rc.games + bonus + freon + rc.racks + rackDelta + temp + hamster - rc.decrease + rc.other
  return {
    ...base, miners, bonus, games: rc.games, racks: rc.racks + rackDelta, decrease: rc.decrease, other: rc.other,
    freon, freonPct, hamster, hamsterPct, temp, total, rc: true,
  }
}

/** Regular Rack 8 placeholders for a room's free rack slots, with ids not already taken. */
export function fillerRacks(room: number, existing: RoomRack[]): RoomRack[] {
  const taken = new Set(existing.map(r => r.id))
  return freeRackSpots(room, existing)
    .map((pos, i) => placeholderRack(room, i, pos))
    .filter(r => !taken.has(r.id))
}

/** League power: raw miner power + BP on it + rack bonus (no games or temporary boosts). */
const totalOf = (raw: number, bp: number, rack: number) =>
  raw * (1 + bp / 100) + rack
//
// Power rules (current RollerCoin):
//  - Raw power  = sum of power of miners placed on racks.
//  - Rack bonus = rack % x raw power of the miners on THAT rack (miner BP not included).
//  - BP %       = sum of bonus % over UNIQUE placed miners: duplicates of the same
//                 miner+rarity count once, a different rarity counts again,
//                 inventory miners do not count.
//  - League power = raw x (1 + BP%) + rack bonus power. Only this counts for leagues;
//    games, temporary, hamster and exchange boosts don't (see ExtraPower).
//    Layout.totalPower below is this league power.
//  - A league's maximum is the next league's minimum minus 1 Gh/s.

export interface RackLayout {
  rack: RoomRack
  rows: OwnedMiner[][]   // rows[i] = miners on that shelf (0, 1 or 2)
  rawPower: number
  rackBonusPower: number // rack % x raw on this rack
}

export interface Layout {
  racks: RackLayout[]
  rawPower: number
  rackBonusPower: number
  bpPercent: number      // miners' bonus % plus the sets' bonus %
  setPercent: number     // the part of bpPercent that comes from sets
  setPower: number       // flat Gh/s from sets (added to league power)
  sets: SetProgress[]
  bpPower: number
  totalPower: number     // league power (what counts toward the league limit)
  placed: OwnedMiner[]
  unplaced: OwnedMiner[]
}

// ── Sets ──
// A set's level is reached by having `condition_amount` DIFFERENT miners of the set placed on
// a rack OF THAT SET (rarities only count when the set lists them). Each set rack counts on its own,
// as RollerCoin does: two racks of a set with the same miners give the reward twice. Every level
// reached adds its reward: bonus % (added to the room's bonus %) and/or flat power.
export interface SetInfo {
  id: string; name: string
  levels: { condition_amount: number; bonus_power: number; percent_power: number }[] // percent_power: % x100
}
export interface SetCatalog {
  sets: Record<string, SetInfo>
  /** miner name (normalised) -> its set and the rarity levels that count (null = every rarity) */
  miners: Record<string, { setId: string; levels: number[] | null }>
  /** rack model id, or rack name (normalised) -> its set */
  racks: Record<string, string>
}
export interface SetProgress {
  id: string; name: string     // id: one per set rack (set id, plus the rack's number when a set has more than one)
  unique: number               // different set miners on that rack
  percent: number; power: number // reward from the levels reached
  reached: number; levels: number
  next: { need: number; percent: number; power: number } | null
}
// set by the page (and by the worker from its job) so every layout counts the sets
let SET_CATALOG: SetCatalog | null = null
export function setSetCatalog(c: SetCatalog | null) { SET_CATALOG = c }
/** whether a miner at this rarity counts for its set (false only when the set lists its rarities and this isn't one) */
export const rarityCountsForSet = (name: string, level: number, cat: SetCatalog | null = SET_CATALOG) => {
  const e = cat?.miners[normName(name)]
  return !e?.levels || e.levels.includes(level)
}
export const minerSetOf = (m: Pick<OwnedMiner, 'name' | 'level'>, cat: SetCatalog | null = SET_CATALOG) => {
  const e = cat?.miners[normName(m.name)]
  if (!e) return null
  if (e.levels && m.level != null && !e.levels.includes(m.level)) return null
  return cat!.sets[e.setId] ?? null
}

export const rackSetOf = (r: Pick<RoomRack, 'name' | 'imageId'>, cat: SetCatalog | null = SET_CATALOG) => {
  const id = (r.imageId && cat?.racks[r.imageId]) || cat?.racks[normName(r.name)]
  return id ? cat!.sets[id] ?? null : null
}

/** Set rewards for miners on racks: a miner counts only on a rack of its own set, and each set rack counts on its own. */
export function setBonuses(onRacks: { rack: Pick<RoomRack, 'name' | 'imageId'>; miners: OwnedMiner[] }[], cat: SetCatalog | null = SET_CATALOG): { percent: number; power: number; sets: SetProgress[] } {
  if (!cat) return { percent: 0, power: 0, sets: [] }
  // each set rack with its different set miners
  const perRack: { setId: string; u: Set<string> }[] = []
  for (const { rack, miners } of onRacks) {
    const rs = rackSetOf(rack, cat)
    if (!rs) continue
    const u = new Set<string>()
    for (const m of miners) if (minerSetOf(m, cat)?.id === rs.id) u.add(normName(m.name))
    if (u.size) perRack.push({ setId: rs.id, u })
  }
  const racksOfSet = new Map<string, number>()
  for (const r of perRack) racksOfSet.set(r.setId, (racksOfSet.get(r.setId) ?? 0) + 1)
  const seen = new Map<string, number>()
  let percent = 0, power = 0
  const sets: SetProgress[] = []
  for (const { setId: id, u } of perRack) {
    const set = cat.sets[id]
    const lv = [...set.levels].sort((a, b) => a.condition_amount - b.condition_amount)
    let p = 0, g = 0, reached = 0
    for (const l of lv) if (u.size >= l.condition_amount) { p += l.percent_power / 100; g += l.bonus_power; reached++ }
    const n = lv.find(l => u.size < l.condition_amount)
    percent += p; power += g
    const k = (seen.get(id) ?? 0) + 1
    seen.set(id, k)
    const many = (racksOfSet.get(id) ?? 1) > 1
    sets.push({ id: many ? `${id}:${k}` : id, name: many ? `${set.name} #${k}` : set.name, unique: u.size, percent: p, power: g, reached, levels: lv.length,
      next: n ? { need: n.condition_amount, percent: n.percent_power / 100, power: n.bonus_power } : null })
  }
  sets.sort((a, b) => b.reached - a.reached || b.unique - a.unique || a.name.localeCompare(b.name))
  return { percent, power, sets }
}

/** BP % of a set of placed miners: each miner+rarity counted once. */
export function bpPercent(placed: OwnedMiner[]): number {
  const seen = new Map<string, number>()
  for (const m of placed) if (!seen.has(m.key)) seen.set(m.key, m.bonus)
  return [...seen.values()].reduce((s, b) => s + b, 0)
}

function emptyRows(rack: RoomRack): OwnedMiner[][] {
  return Array.from({ length: rack.rows }, () => [])
}

function buildLayout(racks: RoomRack[], rowsByRack: Map<string, OwnedMiner[][]>, all: OwnedMiner[]): Layout {
  const placedIds = new Set<string>()
  const out: RackLayout[] = racks.map(rack => {
    const rows = rowsByRack.get(rack.id) ?? emptyRows(rack)
    const raw = rows.flat().reduce((s, m) => s + m.power, 0)
    rows.flat().forEach(m => placedIds.add(m.uid))
    return { rack, rows, rawPower: raw, rackBonusPower: raw * (rack.bonus / 100) }
  })
  const placed = all.filter(m => placedIds.has(m.uid))
  const rawPower = out.reduce((s, r) => s + r.rawPower, 0)
  const rackBonusPower = out.reduce((s, r) => s + r.rackBonusPower, 0)
  const sets = setBonuses(out.map(r => ({ rack: r.rack, miners: r.rows.flat() })))
  const bp = bpPercent(placed) + sets.percent
  const bpPower = rawPower * (bp / 100)
  return {
    racks: out, rawPower, rackBonusPower, bpPercent: bp, bpPower,
    setPercent: sets.percent, setPower: sets.power, sets: sets.sets,
    totalPower: totalOf(rawPower, bp, rackBonusPower) + sets.power,
    placed,
    unplaced: all.filter(m => !placedIds.has(m.uid)),
  }
}


/** The room as it is now, using each miner's exact shelf from the room data. */
export function currentLayout(racks: RoomRack[], miners: OwnedMiner[]): Layout {
  return buildLayout(racks, placeAsInRoom(racks, miners), miners)
}

/** Rows per rack exactly as the room data places them (shelf y, side x). */
export function placeAsInRoom(racks: RoomRack[], miners: OwnedMiner[]): Map<string, OwnedMiner[][]> {
  const rowsByRack = new Map<string, OwnedMiner[][]>()
  const used = (row: OwnedMiner[]) => row.reduce((s, x) => s + Math.min(2, x.cells), 0)
  for (const rack of racks) {
    const rows = emptyRows(rack)
    const here = miners
      .filter(x => x.rackId === rack.id)
      .sort((a, b) => (a.slot?.y ?? 99) - (b.slot?.y ?? 99) || (a.slot?.x ?? 0) - (b.slot?.x ?? 0))
    const leftovers: OwnedMiner[] = []
    for (const m of here) {
      const y = m.slot?.y
      if (y != null && y >= 0 && y < rows.length && used(rows[y]) + Math.min(2, m.cells) <= 2) rows[y].push(m)
      else leftovers.push(m)
    }
    // No (valid) slot: first shelf with room, searching every shelf
    for (const m of leftovers) {
      const row = rows.find(r => used(r) + Math.min(2, m.cells) <= 2)
      if (row) row.push(m)
    }
    rowsByRack.set(rack.id, rows)
  }
  return rowsByRack
}

/** Evaluate any arrangement (used for manual edits). */
export function layoutFromRows(
  racks: RoomRack[], rowsByRack: Map<string, OwnedMiner[][]>, all: OwnedMiner[],
): Layout {
  return buildLayout(racks, rowsByRack, all)
}

/** Strongest power first; on equal power prefer the lower bonus (keeps BP low). */
const strongest = (a: OwnedMiner, b: OwnedMiner) => b.power - a.power || a.bonus - b.bonus

/**
 * Highest raw power that fits the racks, ignoring league limits.
 * Each 2-cell shelf takes either one 2-cell miner or the best pair of 1-cell
 * miners; the strongest shelves go to the highest-bonus racks.
 */
function maxRawLayout(racks: RoomRack[], pool: OwnedMiner[], all: OwnedMiner[]): Layout {
  const twoCell = pool.filter(m => m.cells >= 2).sort(strongest)
  const oneCell = pool.filter(m => m.cells < 2).sort(strongest)
  const units: { miners: OwnedMiner[]; power: number }[] = twoCell.map(m => ({ miners: [m], power: m.power }))
  for (let i = 0; i < oneCell.length; i += 2) {
    const pair = oneCell.slice(i, i + 2)
    units.push({ miners: pair, power: pair.reduce((s, m) => s + m.power, 0) })
  }
  units.sort((a, b) => b.power - a.power)

  const shelves = racks
    .flatMap(rack => Array.from({ length: rack.rows }, (_, row) => ({ rack, row })))
    .sort((a, b) => b.rack.bonus - a.rack.bonus)
  const rowsByRack = new Map(racks.map(r => [r.id, emptyRows(r)]))
  shelves.forEach((s, i) => { if (units[i]) rowsByRack.get(s.rack.id)![s.row] = units[i].miners })
  return buildLayout(racks, rowsByRack, all)
}

/**
 * Fill racks strongest-first, skipping any miner that would push total power
 * over the cap. Duplicates of models already placed add no BP, so they slot in
 * naturally. Under a cap the LOWEST-bonus racks fill first: rack % counts
 * toward league power too, so keeping it low leaves more room for raw power.
 */
function capFill(racks: RoomRack[], pool: OwnedMiner[], all: OwnedMiner[], cap: number, presorted = false): Layout {
  const shelves = racks
    .flatMap(rack => Array.from({ length: rack.rows }, (_, row) => ({ rack, row, used: 0 })))
    .sort((a, b) => a.rack.bonus - b.rack.bonus)
  const rowsByRack = new Map(racks.map(r => [r.id, emptyRows(r)]))
  const keys = new Set<string>()
  let raw = 0, bp = 0, rackPow = 0, free = shelves.length * 2
  // shelves only ever fill up, so the first empty one only moves forward; half-full ones are kept in order
  let firstEmpty = 0
  const halves: number[] = []
  const nextEmpty = () => { while (firstEmpty < shelves.length && shelves[firstEmpty].used !== 0) firstEmpty++; return firstEmpty < shelves.length ? firstEmpty : -1 }

  for (const m of presorted ? pool : [...pool].sort(strongest)) {
    if (free === 0) break
    const idx = m.cells >= 2 ? nextEmpty() : (halves.length ? halves[0] : nextEmpty())
    if (idx < 0) continue
    const shelf = shelves[idx]
    const nBp = bp + (keys.has(m.key) ? 0 : m.bonus)
    const nRaw = raw + m.power
    const nRack = rackPow + m.power * (shelf.rack.bonus / 100)
    if (totalOf(nRaw, nBp, nRack) > cap) continue
    raw = nRaw; bp = nBp; rackPow = nRack; keys.add(m.key)
    const cells = Math.min(2, m.cells)
    if (cells === 1) {
      if (shelf.used === 1) halves.shift()                       // that half-full shelf is full now
      else { let at = 0; while (at < halves.length && halves[at] < idx) at++; halves.splice(at, 0, idx) }
    }
    shelf.used += cells; free -= cells
    rowsByRack.get(shelf.rack.id)![shelf.row].push(m)
  }
  return buildLayout(racks, rowsByRack, all)
}

// ── Local search on miner counts (capped mode) ───────────────

interface Model { key: string; cells: number; power: number; bonus: number; copies: OwnedMiner[] }

function groupModels(miners: OwnedMiner[]): Model[] {
  const map = new Map<string, Model>()
  for (const m of miners) {
    const k = `${m.key}|${Math.min(2, m.cells)}`
    const g = map.get(k) ?? { key: m.key, cells: Math.min(2, m.cells), power: m.power, bonus: m.bonus, copies: [] }
    g.copies.push(m)
    map.set(k, g)
  }
  // room copies first, so the result moves as few miners as possible
  for (const g of map.values()) g.copies.sort((a, b) => (a.source === 'room' ? 0 : 1) - (b.source === 'room' ? 0 : 1))
  return [...map.values()]
}

/** Shelves for a layout: lowest rack bonus first under a cap, highest first without one. */
function cappedShelves(racks: RoomRack[], highFirst = false) {
  return racks
    .flatMap(rack => Array.from({ length: rack.rows }, (_, row) => ({ rack, row })))
    .sort((a, b) => (highFirst ? b.rack.bonus - a.rack.bonus : a.rack.bonus - b.rack.bonus))
}

/** Turn counts into shelf units (2-cell miners, or 1-cell miners paired strongest-first). */
function unitsFor(models: Model[], counts: number[]) {
  const two: { miners: OwnedMiner[]; power: number }[] = []
  const one: OwnedMiner[] = []
  models.forEach((m, i) => {
    for (let c = 0; c < counts[i]; c++) {
      const copy = m.copies[c]
      if (m.cells >= 2) two.push({ miners: [copy], power: m.power })
      else one.push(copy)
    }
  })
  one.sort((a, b) => b.power - a.power)
  for (let i = 0; i < one.length; i += 2) {
    const pair = one.slice(i, i + 2)
    two.push({ miners: pair, power: pair.reduce((s, x) => s + x.power, 0) })
  }
  // strongest units on the lowest-bonus shelves keeps rack bonus (and league power) down
  return two.sort((a, b) => b.power - a.power)
}

function evaluate(models: Model[], counts: number[], shelfBonus: number[]) {
  let raw = 0, bp = 0, ones = 0, units = 0
  models.forEach((m, i) => {
    const n = counts[i]
    if (!n) return
    raw += n * m.power
    bp += m.bonus
    if (m.cells >= 2) units += n; else ones += n
  })
  units += Math.ceil(ones / 2)
  if (units > shelfBonus.length) return null
  // rack bonus with strongest units on the lowest-bonus shelves
  const unitPowers: number[] = []
  models.forEach((m, i) => { if (m.cells >= 2) for (let c = 0; c < counts[i]; c++) unitPowers.push(m.power) })
  const onePowers: number[] = []
  models.forEach((m, i) => { if (m.cells < 2) for (let c = 0; c < counts[i]; c++) onePowers.push(m.power) })
  onePowers.sort((a, b) => b - a)
  for (let i = 0; i < onePowers.length; i += 2) unitPowers.push(onePowers[i] + (onePowers[i + 1] ?? 0))
  unitPowers.sort((a, b) => b - a)
  let rackPow = 0
  unitPowers.forEach((p, i) => { rackPow += p * (shelfBonus[i] / 100) })
  return { raw, bp, total: totalOf(raw, bp, rackPow) }
}

/**
 * What the optimizer aims for (always staying under the target league's limit):
 *  - raw:   most raw miner power, then the lowest BP (duplicates are fine)
 *  - bonus: most bonus % (BP), then the most total power
 *  - total: most total power, however it is made up (raw, BP and rack bonus all count)
 */
export type OptimizeGoal = 'raw' | 'bonus' | 'total'

interface Score { raw: number; bp: number; total: number }
const EPS = 1e-6
// Time budget: the searches stop when it runs out and keep the best layout found so far,
// so a big room or inventory still answers in a few seconds.
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const BUDGET_MS = 4500   // each of the two searches (normal and wide): about 9-10 s at most in all
let DEADLINE = Infinity
const outOfTime = () => now() > DEADLINE
/** a share of what's left of the budget, for one exact search (its fallback stands if it runs out) */
const shareOfBudget = (part: number) => Math.min(DEADLINE, now() + Math.max(300, (DEADLINE - now()) * part))
function goalBetter(goal: OptimizeGoal, a: Score, b: Score): boolean {
  if (goal === 'raw') return a.raw > b.raw + EPS || (Math.abs(a.raw - b.raw) <= EPS && a.total > b.total + EPS)
  if (goal === 'total') return a.total > b.total + EPS || (Math.abs(a.total - b.total) <= EPS && a.raw > b.raw + EPS)
  return a.bp > b.bp + 1e-9 || (Math.abs(a.bp - b.bp) <= 1e-9 && a.total > b.total + EPS)
}
const scoreOf = (l: Layout): Score => ({ raw: l.rawPower, bp: l.bpPercent, total: l.totalPower })

/** Shelf bonuses both ways round: strongest on the lowest-bonus racks, or on the highest. */
interface ShelfSets { low: number[]; high: number[] }

/** Score counts with whichever shelf order is better for the goal (and stays under the cap). */
function evalGoal(goal: OptimizeGoal, models: Model[], counts: number[], sh: ShelfSets, cap: number) {
  const a = evaluate(models, counts, sh.low)
  if (!a) return null
  if (goal === 'raw') return a.total <= cap ? { ...a, highFirst: false } : null
  const b = evaluate(models, counts, sh.high)!
  const okA = a.total <= cap, okB = b.total <= cap
  if (okA && okB) return goalBetter(goal, b, a) ? { ...b, highFirst: true } : { ...a, highFirst: false }
  if (okA) return { ...a, highFirst: false }
  if (okB) return { ...b, highFirst: true }
  return null
}

/** Small-exchange search on miner counts for any goal (add, swap, 1-for-2, 2-for-1, k-for-j). */
function improveFor(goal: OptimizeGoal, models: Model[], counts: number[], sh: ShelfSets, cap: number): number[] {
  counts = [...counts]
  let cur: Score | null = evalGoal(goal, models, counts, sh, cap)
  if (!cur) return counts
  const byPowerDesc = models.map((_, i) => i).sort((a, b) => models[b].power - models[a].power)
  const byBonusDesc = models.map((_, i) => i).sort((a, b) => models[b].bonus - models[a].bonus || models[a].power - models[b].power)
  const pick = (list: number[], ok: (i: number) => boolean, n: number) => list.filter(ok).slice(0, n)
  const union = (a: number[], b: number[]) => [...new Set([...a, ...b])]

  for (let iter = 0; iter < 400; iter++) {
    if (outOfTime()) break
    const canAdd = (i: number) => counts[i] < models[i].copies.length
    const canRem = (i: number) => counts[i] > 0
    const addable = goal === 'raw'
      ? pick(byPowerDesc, canAdd, 40)
      : union(pick(byPowerDesc, canAdd, 24), pick(byBonusDesc, canAdd, 24))
    const removable = goal === 'raw'
      ? pick([...byPowerDesc].reverse(), canRem, 40)
      : union(pick([...byPowerDesc].reverse(), canRem, 24), pick([...byBonusDesc].reverse(), canRem, 24))

    let best: { counts: number[]; score: Score } | null = null
    const tweak = (rem: number[], add: number[]) => {
      const next = [...counts]
      for (const r of rem) { if (next[r] <= 0) return; next[r]-- }
      for (const a of add) { if (next[a] >= models[a].copies.length) return; next[a]++ }
      const e = evalGoal(goal, models, next, sh, cap)
      if (!e) return
      if (goalBetter(goal, e, best ? best.score : cur!)) best = { counts: next, score: e }
    }
    for (const a of addable) tweak([], [a])
    for (const r of removable) {
      if (outOfTime()) break
      tweak([r], [])
      for (const a of addable) if (a !== r) tweak([r], [a])
      for (let i = 0; i < addable.length; i++) for (let j = i; j < addable.length; j++) {
        if (addable[i] !== r && addable[j] !== r) tweak([r], [addable[i], addable[j]])
      }
    }
    for (let i = 0; i < removable.length && !outOfTime(); i++) for (let j = i; j < removable.length; j++) {
      for (const a of addable) if (a !== removable[i] && a !== removable[j]) tweak([removable[i], removable[j]], [a])
    }
    for (const r of removable) for (const a of addable) {
      if (outOfTime()) break
      if (a === r) continue
      for (let k = 1; k <= 4; k++) for (let j = 1; j <= 4; j++) {
        if (k === 1 && j <= 2) continue
        tweak(Array(k).fill(r), Array(j).fill(a))
      }
    }
    if (!best) break
    const b = best as { counts: number[]; score: Score }
    counts = b.counts
    cur = b.score
  }
  return counts
}

/** Add copies in the given order while they fit the shelves and the cap. */
function greedyAdd(goal: OptimizeGoal, models: Model[], counts: number[], order: number[], sh: ShelfSets, cap: number, oneEach: boolean) {
  for (const i of order) {
    const limit = oneEach ? Math.min(1, models[i].copies.length) : models[i].copies.length
    while (counts[i] < limit) {
      counts[i]++
      if (!evalGoal(goal, models, counts, sh, cap)) { counts[i]--; break }
    }
  }
  return counts
}

/**
 * Exact search for the bonus / total goals, with pruning. Returns null when it
 * runs out of its node budget (then the exchange-search result stands).
 */
function exactForGoal(goal: 'bonus' | 'total', models: Model[], sh: ShelfSets, cap: number, floor: Score | null, nodeBudget = 2_000_000) {
  const order = models.map((_, i) => i).sort((a, b) => models[b].power - models[a].power)
  const maxRack = Math.max(0, ...sh.high) / 100
  const shelves = sh.low.length
  const sufRaw = new Array(order.length + 1).fill(0)
  const sufBp = new Array(order.length + 1).fill(0)
  for (let k = order.length - 1; k >= 0; k--) {
    const m = models[order[k]]
    sufRaw[k] = sufRaw[k + 1] + m.power * m.copies.length
    sufBp[k] = sufBp[k + 1] + m.bonus
  }
  const counts = models.map(() => 0)
  let best: { counts: number[]; score: Score; highFirst: boolean } | null = null
  let ref: Score | null = floor
  let nodes = 0, aborted = false
  const stopAt = shareOfBudget(1 / 3)

  const dfs = (k: number, raw: number, bp: number, units2: number, ones: number) => {
    if (aborted) return
    if (++nodes > nodeBudget || ((nodes & 1023) === 0 && now() > stopAt)) { aborted = true; return }
    if (ref) {
      // optimistic bound: everything left added, all on the best rack, but never above the cap
      const ubRaw = raw + sufRaw[k], ubBp = bp + sufBp[k]
      const ub = { raw: ubRaw, bp: ubBp, total: Math.min(cap, totalOf(ubRaw, ubBp, ubRaw * maxRack)) }
      if (!goalBetter(goal, ub, ref) && !(goal === 'total' && Math.abs(ub.total - ref.total) <= EPS && ub.raw > ref.raw + EPS)) return
    }
    if (k === order.length) {
      const e = evalGoal(goal, models, counts, sh, cap)
      if (e && (!ref || goalBetter(goal, e, ref))) { best = { counts: [...counts], score: e, highFirst: e.highFirst }; ref = e }
      return
    }
    const i = order[k], m = models[i]
    for (let c = m.copies.length; c >= 0; c--) {
      const nRaw = raw + c * m.power
      const nBp = bp + (c > 0 ? m.bonus : 0)
      const nUnits2 = units2 + (m.cells >= 2 ? c : 0)
      const nOnes = ones + (m.cells < 2 ? c : 0)
      if (nUnits2 + Math.ceil(nOnes / 2) > shelves) continue
      if (totalOf(nRaw, nBp, 0) > cap) continue // rack bonus only adds to this
      counts[i] = c
      dfs(k + 1, nRaw, nBp, nUnits2, nOnes)
      counts[i] = 0
      if (aborted) return
    }
  }
  dfs(0, 0, 0, 0, 0)
  return aborted ? null : best as { counts: number[]; score: Score; highFirst: boolean } | null
}

const countsToMiners = (models: Model[], counts: number[]) => {
  const chosen: OwnedMiner[] = []
  models.forEach((m, i) => { for (let c = 0; c < counts[i]; c++) chosen.push(m.copies[c]) })
  return chosen
}

function countsFrom(models: Model[], chosen: OwnedMiner[]) {
  const index = new Map(models.map((m, i) => [`${m.key}|${m.cells}`, i]))
  const counts = models.map(() => 0)
  for (const m of chosen) {
    const i = index.get(`${m.key}|${Math.min(2, m.cells)}`)
    if (i != null && counts[i] < models[i].copies.length) counts[i]++
  }
  return counts
}

/** Most bonus % or most total power, under the cap (Infinity = no limit). */
function optimizeForGoal(goal: 'bonus' | 'total', racks: RoomRack[], miners: OwnedMiner[], capGh: number, rawBest: Layout, room: Layout | null = null): Layout {
  const models = groupModels(miners)
  const sh: ShelfSets = {
    low: cappedShelves(racks, false).map(s => s.rack.bonus),
    high: cappedShelves(racks, true).map(s => s.rack.bonus),
  }
  const byPower = models.map((_, i) => i).sort((a, b) => models[b].power - models[a].power)
  const starts: number[][] = []

  // start 1: the best raw-power layout
  starts.push(countsFrom(models, rawBest.placed))
  // start 0: your room as it is (when it fits the league), so the search can only improve on it
  if (room) starts.push(countsFrom(models, room.placed))
  // start 2: one of every BP miner (most BP per cell first), then the strongest that still fit
  const byBpPerCell = models.map((_, i) => i).filter(i => models[i].bonus > 0)
    .sort((a, b) => models[b].bonus / models[b].cells - models[a].bonus / models[a].cells || models[a].power - models[b].power)
  const s2 = greedyAdd(goal, models, models.map(() => 0), byBpPerCell, sh, capGh, true)
  starts.push(greedyAdd(goal, models, s2, byPower, sh, capGh, false))
  // start 3 (total): strongest first, then BP miners
  if (goal === 'total') starts.push(greedyAdd(goal, models, models.map(() => 0), byPower, sh, capGh, false))

  let best: { counts: number[]; score: Score; highFirst: boolean } | null = null
  for (const st of starts) {
    if (!evalGoal(goal, models, st, sh, capGh)) continue
    const c = improveFor(goal, models, st, sh, capGh)
    const e = evalGoal(goal, models, c, sh, capGh)
    if (e && (!best || goalBetter(goal, e, best.score))) best = { counts: c, score: e, highFirst: e.highFirst }
  }
  // exact search when the inventory is small enough
  const exact = exactForGoal(goal, models, sh, capGh, best?.score ?? null)
  if (exact && (!best || goalBetter(goal, exact.score, best.score))) best = exact
  if (!best) return rawBest
  const l = layoutCapped(racks, countsToMiners(models, best.counts), miners, best.highFirst)
  return l.totalPower <= capGh && goalBetter(goal, scoreOf(l), scoreOf(rawBest)) ? l : rawBest
}

/**
 * Improve a capped selection with small exchanges until nothing helps:
 * add one, swap one for one, take one off for two, take two off for one.
 */
function improveCapped(racks: RoomRack[], miners: OwnedMiner[], start: OwnedMiner[], cap: number): OwnedMiner[] {
  const models = groupModels(miners)
  const shelfBonus = cappedShelves(racks).map(s => s.rack.bonus)
  const index = new Map(models.map((m, i) => [`${m.key}|${m.cells}`, i]))
  const counts = models.map(() => 0)
  for (const m of start) counts[index.get(`${m.key}|${Math.min(2, m.cells)}`)!]++
  let cur = evaluate(models, counts, shelfBonus)!
  const LIMIT = 40 // candidate models considered per move, strongest first
  const stopAt = shareOfBudget(0.4)

  for (let iter = 0; iter < 500; iter++) {
    if (now() > stopAt) break
    // candidates: the strongest to add and the weakest to take off, plus (under a league limit) the miners
    // whose bonus costs the most league power for their power, and strong miners with little bonus:
    // one 13.5 Eh/s | 52% miner can be worth less raw power than several weaker, low-bonus ones
    const uniq = (...lists: number[][]) => [...new Set(lists.flat())]
    const canAdd = models.map((_, i) => i).filter(i => counts[i] < models[i].copies.length)
    const placed = models.map((_, i) => i).filter(i => counts[i] > 0)
    const addable = uniq(
      [...canAdd].sort((a, b) => models[b].power - models[a].power).slice(0, LIMIT),
      [...canAdd].sort((a, b) => models[b].power / (1 + models[b].bonus) - models[a].power / (1 + models[a].bonus)).slice(0, LIMIT / 2),
    )
    const removable = uniq(
      [...placed].sort((a, b) => models[a].power - models[b].power).slice(0, LIMIT),
      [...placed].filter(i => models[i].bonus > 0).sort((a, b) => models[b].bonus / models[b].power - models[a].bonus / models[a].power).slice(0, LIMIT / 2),
    )

    let best: { counts: number[]; raw: number; total: number } | null = null
    const consider = (next: number[]) => {
      const e = evaluate(models, next, shelfBonus)
      if (!e || e.total > cap) return
      const ref = best ?? { raw: cur.raw, total: cur.total }
      if (e.raw > ref.raw + 1e-6 || (Math.abs(e.raw - ref.raw) <= 1e-6 && e.total < ref.total - 1e-6)) {
        best = { counts: next, raw: e.raw, total: e.total }
      }
    }
    const tweak = (rem: number[], add: number[]) => {
      const next = [...counts]
      for (const r of rem) { if (next[r] <= 0) return; next[r]-- }
      for (const a of add) { if (next[a] >= models[a].copies.length) return; next[a]++ }
      consider(next)
    }

    for (const a of addable) tweak([], [a])
    for (const r of removable) {
      if (now() > stopAt) break   // keep the best exchange found in this round
      for (const a of addable) if (a !== r) tweak([r], [a])
      for (let i = 0; i < addable.length; i++) for (let j = i; j < addable.length; j++) {
        if (addable[i] !== r && addable[j] !== r) tweak([r], [addable[i], addable[j]])
      }
    }
    for (let i = 0; i < removable.length && now() <= stopAt; i++) for (let j = i; j < removable.length; j++) {
      for (const a of addable) if (a !== removable[i] && a !== removable[j]) tweak([removable[i], removable[j]], [a])
    }
    // several copies of one miner for several copies of another (e.g. 3 off, 2 on)
    const MULTI = 4
    for (const r of removable) for (const a of addable) {
      if (now() > stopAt) break
      if (a === r) continue
      for (let k = 1; k <= MULTI; k++) for (let j = 1; j <= MULTI; j++) {
        if (k === 1 && j <= 2) continue // already covered above
        tweak(Array(k).fill(r), Array(j).fill(a))
      }
    }
    if (!best) break
    const b = best as { counts: number[]; raw: number; total: number }
    counts.splice(0, counts.length, ...b.counts)
    cur = { ...cur, raw: b.raw, total: b.total }
  }

  const chosen: OwnedMiner[] = []
  models.forEach((m, i) => { for (let c = 0; c < counts[i]; c++) chosen.push(m.copies[c]) })
  return chosen
}

/**
 * Exact search over how many copies of each miner to place, with pruning.
 * Returns null when the inventory is too varied to finish within the node budget,
 * in which case the heuristic result is used instead.
 */
function exactCapped(racks: RoomRack[], miners: OwnedMiner[], cap: number, floorRaw: number, nodeBudget = 3_000_000): OwnedMiner[] | null {
  const models = groupModels(miners).sort((a, b) => b.power - a.power)
  const shelfBonus = cappedShelves(racks).map(s => s.rack.bonus)
  const shelves = shelfBonus.length
  const uniformBonus = shelfBonus.every(b => b === shelfBonus[0])
  // suffix sums for an optimistic bound on remaining raw power
  const suffix = new Array(models.length + 1).fill(0)
  for (let i = models.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + models[i].power * models[i].copies.length
  // the most power per cell among the miners still to decide: free cells can't hold more than that each
  const maxDen = new Array(models.length + 1).fill(0)
  for (let i = models.length - 1; i >= 0; i--) maxDen[i] = Math.max(maxDen[i + 1], models[i].power / Math.max(1, models[i].cells))
  // every placed miner sits on a shelf with at least the lowest rack bonus
  const minShelf = shelves ? Math.min(...shelfBonus) : 0

  const counts = models.map(() => 0)
  let bestRaw = floorRaw, bestCounts: number[] | null = null, nodes = 0, aborted = false
  const stopAt = shareOfBudget(1 / 3)

  const leaf = (raw: number, bp: number) => {
    const total = uniformBonus
      ? totalOf(raw, bp, raw * (shelfBonus[0] ?? 0) / 100)
      : evaluate(models, counts, shelfBonus)?.total ?? Infinity
    if (total <= cap && raw > bestRaw + 1e-6) { bestRaw = raw; bestCounts = [...counts] }
  }

  const dfs = (i: number, raw: number, bp: number, units2: number, ones: number) => {
    if (aborted) return
    if (++nodes > nodeBudget || ((nodes & 1023) === 0 && now() > stopAt)) { aborted = true; return }
    // optimistic bound on the raw power this branch can still reach: what's left in total, what fits the free
    // cells, and what the league limit allows (BP only grows, and every miner gets at least the lowest rack bonus)
    const freeCells = shelves * 2 - units2 * 2 - ones
    const ub = Math.min(raw + suffix[i], raw + freeCells * maxDen[i], cap / (1 + (bp + minShelf) / 100))
    if (ub <= bestRaw + 1e-6) return                          // cannot beat the best
    if (i === models.length) { leaf(raw, bp); return }
    const m = models[i]
    const max = m.copies.length
    // try more copies first: strong miners first finds good solutions early
    for (let c = max; c >= 0; c--) {
      const nRaw = raw + c * m.power
      const nBp = bp + (c > 0 ? m.bonus : 0)
      const nUnits2 = units2 + (m.cells >= 2 ? c : 0)
      const nOnes = ones + (m.cells < 2 ? c : 0)
      if (nUnits2 + Math.ceil(nOnes / 2) > shelves) continue
      if (totalOf(nRaw, nBp, 0) > cap) continue                // rack bonus only adds to this
      counts[i] = c
      dfs(i + 1, nRaw, nBp, nUnits2, nOnes)
      counts[i] = 0
      if (aborted) return
    }
  }
  dfs(0, 0, 0, 0, 0)
  if (aborted) return null
  if (!bestCounts) return []
  const chosen: OwnedMiner[] = []
  const bc = bestCounts as number[]
  models.forEach((m, i) => { for (let c = 0; c < bc[i]; c++) chosen.push(m.copies[c]) })
  return chosen
}

/** Lay out a chosen set of miners: strongest on the lowest-bonus racks (or highest, with highFirst). */
function layoutCapped(racks: RoomRack[], chosen: OwnedMiner[], all: OwnedMiner[], highFirst = false): Layout {
  const models = groupModels(chosen)
  const counts = models.map(m => m.copies.length)
  const units = unitsFor(models, counts)
  const shelves = cappedShelves(racks, highFirst)
  const rowsByRack = new Map(racks.map(r => [r.id, emptyRows(r)]))
  shelves.forEach((s, i) => { if (units[i]) rowsByRack.get(s.rack.id)![s.row] = units[i].miners })
  return buildLayout(racks, rowsByRack, all)
}

/** More raw power wins; on a tie, lower total (i.e. lower BP) wins. */
/**
 * Raw power under a league limit, by ratio: each miner's copies are added up (its bonus counts once) and
 * miners are taken in order of  raw power gained ÷ league power used,  where the league power used includes
 * what its bonus % adds on everything already chosen (so a big-bonus miner slips down as the room fills).
 * The ordered list is then filled up to the limit, and the chosen miners are laid out strongest first
 * (equal power: lower bonus first).
 */
function ratioLayout(racks: RoomRack[], miners: OwnedMiner[], cap: number): Layout | null {
  if (!Number.isFinite(cap)) return null
  const cells = racks.reduce((s, r) => s + r.rows * 2, 0)
  const models = groupModels(miners).map(m => ({ ...m, copies: [...m.copies].sort(strongest) }))
  const left = new Set(models.map((_, i) => i))
  const order: OwnedMiner[] = []
  let raw = 0, bp = 0, used = 0
  while (left.size && used < cells) {
    let pick = -1, bestRatio = -Infinity
    for (const i of left) {
      const m = models[i]
      const k = Math.min(m.copies.length, Math.floor((cells - used) / m.cells))
      if (k <= 0) continue
      const gain = k * m.power
      const cost = gain * (1 + (bp + m.bonus) / 100) + raw * m.bonus / 100
      const ratio = gain / cost
      const p = pick >= 0 ? models[pick] : null
      if (ratio > bestRatio + 1e-12 || (Math.abs(ratio - bestRatio) <= 1e-12 && p && (m.power > p.power || (m.power === p.power && m.bonus < p.bonus)))) { bestRatio = ratio; pick = i }
    }
    if (pick < 0) break
    const m = models[pick]
    const k = Math.min(m.copies.length, Math.floor((cells - used) / m.cells))
    order.push(...m.copies.slice(0, k))
    raw += k * m.power; bp += m.bonus; used += k * m.cells
    left.delete(pick)
  }
  // fill in that order up to the limit (exact, rack bonus included), then lay out strongest first
  const inOrder = new Set(order.map(m => m.uid))
  const filled = capFill(racks, [...order, ...miners.filter(m => !inOrder.has(m.uid)).sort(strongest)], miners, cap, true)
  const tidy = layoutCapped(racks, filled.placed, miners)
  return tidy.totalPower <= cap + EPS ? tidy : filled
}

const better = (a: Layout, b: Layout) =>
  a.rawPower > b.rawPower + 1e-6 || (Math.abs(a.rawPower - b.rawPower) <= 1e-6 && a.totalPower < b.totalPower)

/**
 * Puts an optimized layout in reading order without changing its power:
 * - identical racks (same room, model, bonus and shelves) swap loads so the strongest
 *   load sits in the top-left rack and empty racks end up last;
 * - inside a rack, miners fill shelves from the top, left to right, strongest first.
 */
export function tidyRacks(racks: RackLayout[], allRacks: RoomRack[]): RackLayout[] {
  const order = new Map<string, number>()
  for (const room of ROOM_NUMBERS) {
    const pos = rackPositions(room, allRacks)
    for (const [id, p] of pos) {
      const v = visualSpot(room, p.x, p.y)
      order.set(id, room * 1000 + (v ? v.row * 100 + v.col : 99))
    }
  }
  const at = (r: RackLayout) => order.get(r.rack.id) ?? 1e9
  const cellsOf = (row: OwnedMiner[]) => row.reduce((n, m) => n + Math.min(2, m.cells), 0)
  const loadPower = (ms: OwnedMiner[]) => ms.reduce((s, m) => s + m.power, 0)
  const pack = (miners: OwnedMiner[], shelves: number): OwnedMiner[][] => {
    const rows: OwnedMiner[][] = Array.from({ length: shelves }, () => [])
    const sorted = [...miners].sort((a, b) => b.power - a.power || b.cells - a.cells)
    // big miners first so 1-cell miners can't split the shelves a 2-cell one needs
    for (const m of [...sorted.filter(x => x.cells >= 2), ...sorted.filter(x => x.cells < 2)]) {
      const row = rows.find(r => cellsOf(r) + Math.min(2, m.cells) <= 2)
      if (row) row.push(m)
    }
    // shelves with the strongest miners on top
    rows.sort((a, b) => (b.length ? 1 : 0) - (a.length ? 1 : 0) || loadPower(b) - loadPower(a))
    for (const r of rows) r.sort((a, b) => b.power - a.power)
    return rows
  }
  const groups = new Map<string, RackLayout[]>()
  for (const r of racks) {
    const key = `${r.rack.room ?? 1}|${r.rack.name}|${r.rack.bonus}|${r.rack.rows}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const out = new Map<string, RackLayout>()
  for (const group of groups.values()) {
    const spots = [...group].sort((a, b) => at(a) - at(b))
    const loads = group.map(r => r.rows.flat()).sort((a, b) => loadPower(b) - loadPower(a) || b.length - a.length)
    spots.forEach((r, i) => {
      const miners = loads[i]
      const rawPower = loadPower(miners)
      out.set(r.rack.id, { ...r, rows: pack(miners, r.rack.rows), rawPower, rackBonusPower: rawPower * r.rack.bonus / 100 })
    })
  }
  return racks.map(r => out.get(r.rack.id) ?? r)
}

/**
 * Toward set levels: for each set rack in the room (each counts on its own), put the set's different miners
 * (from the inventory or other racks, not ones already counting on another rack of the set) on it one after another, into free spots or in place of the miner that
 * gives least there. A level often needs several at once, so every step along the way is scored and the
 * best one is kept if it beats the room so far for the goal (and stays under the league limit).
 */
function improveSets(start: Layout, racks: RoomRack[], all: OwnedMiner[], capGh: number, goal: OptimizeGoal): Layout {
  const setRacks = racks.filter(r => rackSetOf(r))
  if (!setRacks.length) return start
  const copy = (l: Layout) => new Map(l.racks.map(r => [r.rack.id, r.rows.map(row => [...row])]))
  const cells = (row: OwnedMiner[]) => row.reduce((s, x) => s + Math.min(2, x.cells), 0)
  const value = (x: OwnedMiner) => goal === 'bonus' ? x.bonus * 1e15 + x.power : goal === 'raw' ? x.power : x.power + x.bonus * 1e6
  // raw power: the most raw power still wins (that's what the goal asks for); sets only decide between
  // layouts with the same raw power, e.g. moving set miners onto their set's racks costs nothing
  const setsFirst = (a: Layout, b: Layout) => a.rawPower > b.rawPower + EPS
    || (Math.abs(a.rawPower - b.rawPower) <= EPS && (a.setPercent > b.setPercent + 1e-9
      || (Math.abs(a.setPercent - b.setPercent) <= 1e-9 && a.setPower > b.setPower + EPS)))
  const ok = (l: Layout, than: Layout) => l.totalPower <= capGh + EPS && (goal === 'raw' ? setsFirst(l, than) : goalBetter(goal, scoreOf(l), scoreOf(than)))
  let cur = start
  for (let pass = 0; pass < 3; pass++) {
    let improved = false
    for (const setRack of setRacks) {
      const rows = copy(cur)
      if (!rows.has(setRack.id)) continue
      const sid = rackSetOf(setRack)!.id
      const own = [setRack]
      const counts = (x: OwnedMiner) => minerSetOf(x)?.id === sid
      const onOwn = new Set(rows.get(setRack.id)!.flat().filter(counts).map(x => normName(x.name)))
      // set miners already counting on another rack of this set stay there
      const elsewhere = new Set(racks.filter(r => r.id !== setRack.id && rackSetOf(r)?.id === sid && rows.has(r.id))
        .flatMap(r => rows.get(r.id)!.flat().filter(counts).map(x => x.uid)))
      // the strongest copy of each set miner not yet on this rack
      const byName = new Map<string, OwnedMiner>()
      for (const x of all) if (counts(x) && !onOwn.has(normName(x.name)) && !elsewhere.has(x.uid)) {
        const b = byName.get(normName(x.name)); if (!b || value(x) > value(b)) byName.set(normName(x.name), x)
      }
      const todo = [...byName.values()].sort((a, b) => value(b) - value(a))
      let best: Layout | null = null
      for (const m of todo) {
        // where it is now (if placed), then off
        let from: { id: string; ri: number } | null = null
        for (const [id, rs] of rows) for (let i = 0; i < rs.length; i++) {
          const j = rs[i].findIndex(x => x.uid === m.uid); if (j >= 0) { rs[i].splice(j, 1); from = { id, ri: i } }
        }
        // a spot on the set's racks: free space first, else replace the weakest miner that doesn't count for the set
        let spot: { id: string; ri: number; out: OwnedMiner | null } | null = null
        for (const r of own) rows.get(r.id)!.forEach((row, ri) => { if (!spot && cells(row) + Math.min(2, m.cells) <= 2) spot = { id: r.id, ri, out: null } })
        if (!spot) {
          let weakest: { id: string; ri: number; out: OwnedMiner } | null = null
          for (const r of own) rows.get(r.id)!.forEach((row, ri) => {
            for (const x of row) {
              if (counts(x)) continue
              if (cells(row) - Math.min(2, x.cells) + Math.min(2, m.cells) > 2) continue
              if (!weakest || value(x) < value(weakest.out)) weakest = { id: r.id, ri, out: x }
            }
          })
          spot = weakest
        }
        const target = spot as { id: string; ri: number; out: OwnedMiner | null } | null
        if (!target) { if (from) rows.get(from.id)![from.ri].push(m); break } // the set's racks are full of set miners
        const shelf = rows.get(target.id)![target.ri]
        if (target.out) shelf.splice(shelf.findIndex(x => x.uid === target.out!.uid), 1)
        shelf.push(m)
        // what was replaced takes the set miner's old spot, if it fits there
        if (target.out && from) { const f = rows.get(from.id)![from.ri]; if (cells(f) + Math.min(2, target.out.cells) <= 2) f.push(target.out) }
        const l = buildLayout(racks, new Map([...rows].map(([k, v]) => [k, v.map(row => [...row])])), all)
        if (ok(l, best ?? cur)) best = l
      }
      if (best) { cur = best; improved = true }
    }
    if (!improved) break
  }
  return cur
}

/** miners that count for a set where they are (on a rack of their own set) */
function setLocked(l: Layout): Set<string> {
  const ids = new Set<string>()
  for (const r of l.racks) {
    const st = rackSetOf(r.rack)
    if (st) for (const m of r.rows.flat()) if (minerSetOf(m)?.id === st.id) ids.add(m.uid)
  }
  return ids
}

/**
 * After set miners are placed: fill free spots and swap the weakest miners (never the locked set miners)
 * for stronger ones from the inventory, while it stays under the league limit and scores better.
 */
function refill(start: Layout, racks: RoomRack[], all: OwnedMiner[], capGh: number, goal: OptimizeGoal, locked: Set<string>): Layout {
  const stop = now() + 2000
  const rank = (x: OwnedMiner) => goal === 'bonus' ? x.bonus * 1e15 + x.power : x.power
  const better = (a: Layout, b: Layout) => goal === 'raw' ? a.rawPower > b.rawPower + EPS : goalBetter(goal, scoreOf(a), scoreOf(b))
  const rowsOf = (l: Layout) => new Map(l.racks.map(r => [r.rack.id, r.rows.map(row => [...row])]))
  const cellsOf = (row: OwnedMiner[]) => row.reduce((s, x) => s + Math.min(2, x.cells), 0)
  let cur = start
  for (let round = 0; round < 200 && now() < stop; round++) {
    const placedIds = new Set(cur.placed.map(m => m.uid))
    // one copy of each miner model, strongest first
    const seen = new Set<string>(), cand: OwnedMiner[] = []
    for (const m of all.filter(x => !placedIds.has(x.uid)).sort((a, b) => rank(b) - rank(a))) {
      const k = `${m.key}|${Math.min(2, m.cells)}`
      if (seen.has(k)) continue
      seen.add(k); cand.push(m)
      if (cand.length >= 150) break
    }
    let next: Layout | null = null
    // free space first
    for (const m of cand) {
      if (now() > stop) break
      const rows = rowsOf(cur)
      let shelf: OwnedMiner[] | null = null
      for (const rs of rows.values()) { shelf = rs.find(row => cellsOf(row) + Math.min(2, m.cells) <= 2) ?? null; if (shelf) break }
      if (!shelf) break
      shelf.push(m)
      const l = buildLayout(racks, rows, all)
      if (l.totalPower <= capGh + EPS && better(l, cur)) { next = l; break }
    }
    // then a swap: the weakest unlocked miner out, a stronger one in on the same shelf
    if (!next) {
      const weak = cur.placed.filter(m => !locked.has(m.uid)).sort((a, b) => rank(a) - rank(b)).slice(0, 80)
      outer: for (const out of weak) for (const m of cand) {
        if (now() > stop) break outer
        if (rank(m) <= rank(out)) break
        const rows = rowsOf(cur)
        let done = false
        for (const rs of rows.values()) for (const row of rs) {
          const j = row.findIndex(x => x.uid === out.uid)
          if (j < 0) continue
          if (cellsOf(row) - Math.min(2, out.cells) + Math.min(2, m.cells) > 2) break
          row.splice(j, 1, m); done = true; break
        }
        if (!done) continue
        const l = buildLayout(racks, rows, all)
        if (l.totalPower <= capGh + EPS && better(l, cur)) { next = l; break outer }
      }
    }
    if (!next) break
    cur = next
  }
  return cur
}

export interface OptimizeResult extends Layout {
  /** Models with BP that were kept off the racks to stay inside the league. */
  heldBackForBp: string[]
  /** Cells left empty because nothing else fits under the cap. */
  freeCells: number
  capGh: number
}

/**
 * Best layout for a target league (capGh = league max, Infinity for no limit).
 *
 * Without a cap this is simply the highest raw power that fits.
 * With a cap it searches which BP-carrying miner models to leave out: each
 * round tries leaving out every remaining BP model, keeps the step that gives
 * the most raw power under the cap, and remembers the best layout seen in any
 * round. Raw power is maximised first, then BP is kept as low as possible.
 */
export function optimizeLayout(
  racks: RoomRack[], miners: OwnedMiner[], capGh: number = Infinity,
  goal: OptimizeGoal = 'raw', withSets = false,
  /** the layout on screen, rack by rack (miner uids per shelf, racks in the same order): never return worse */
  startRows?: string[][][],
): OptimizeResult {
  const finish = (lIn: Layout): OptimizeResult => {
    // under a league limit, whatever path got here: fill the empty cells that still fit, and (miner power) use
    // the league power left for bonus where that costs no miner power
    let l0 = lIn
    if (Number.isFinite(capGh)) {
      l0 = fillFreeCells(l0, racks, miners, capGh)
      if (goal === 'raw') l0 = topUpToCap(l0, racks, miners, capGh)
    }
    // sets: put set miners on their set's racks (for raw power this trades some raw power for the set bonus)
    let l = l0
    if (withSets && SET_CATALOG) {
      const withSetMiners = improveSets(l0, racks, miners, capGh, goal)
      // set miners took spots (and maybe strong miners out): with them locked in, use the room left
      l = withSetMiners === l0 ? l0 : refill(withSetMiners, racks, miners, capGh, goal, setLocked(withSetMiners))
    }
    for (const r of l.racks) {
      r.rows.sort((a, b) => b.reduce((s, m) => s + m.power, 0) - a.reduce((s, m) => s + m.power, 0))
    }
    const placedKeys = new Set(l.placed.map(m => m.key))
    const held = new Map<string, string>()
    for (const m of l.unplaced) if (m.bonus > 0 && !placedKeys.has(m.key)) held.set(m.key, m.name)
    const usedCells = l.placed.reduce((s, m) => s + Math.min(2, m.cells), 0)
    const totalCells = racks.reduce((s, r) => s + r.rows * 2, 0)
    return { ...l, heldBackForBp: [...held.values()], freeCells: totalCells - usedCells, capGh }
  }

  DEADLINE = now() + BUDGET_MS
  // the room as it is now: the result must never be worse than this (when it fits the league)
  const cur = currentLayout(racks, miners)
  const curFits = cur.placed.length > 0 && cur.totalPower <= capGh + EPS

  // most miner power first; then the league power left is filled with bonus where that costs no miner power
  let rawBest = fillFreeCells(bestRawLayout(racks, miners, capGh), racks, miners, capGh)
  // With every cell taken, the search gets boxed in early (a run with more rooms often finds more miner power and
  // leaves the extra rooms nearly empty). So also search with twice the racks, keep the strongest miners that fit
  // the real racks, and fill what's left.
  if (Number.isFinite(capGh) && goal !== 'bonus') {
    DEADLINE = now() + BUDGET_MS
    const virt: RoomRack[] = racks.map((r, i) => ({ ...r, id: `__wide${i}`, room: undefined, pos: undefined }))
    const wide = bestRawLayout([...racks, ...virt], miners, capGh)
    const cells = racks.reduce((n, r) => n + r.rows * 2, 0)
    const kept: OwnedMiner[] = []
    let used = 0
    for (const m of [...wide.placed].sort(strongest)) {
      const c = Math.min(2, m.cells)
      if (used + c > cells) continue
      kept.push(m); used += c
    }
    let trimmed = layoutCapped(racks, kept, miners)
    if (trimmed.totalPower <= capGh + EPS) {
      trimmed = fillFreeCells(trimmed, racks, miners, capGh)
      const imp = layoutCapped(racks, improveCapped(racks, miners, trimmed.placed, capGh), miners)
      if (imp.totalPower <= capGh + EPS && better(imp, trimmed)) trimmed = imp
      if (trimmed.totalPower <= capGh + EPS && trimmed.rawPower > rawBest.rawPower + EPS) rawBest = trimmed
    }
  }
  let found = goal === 'raw' ? rawBest : optimizeForGoal(goal, racks, miners, capGh, rawBest, curFits ? cur : null)
  // the layout on screen (e.g. kept from a run with more rooms): a better start than the search found? use it,
  // with small exchanges on top for miner power
  if (startRows?.length) {
    const byUid = new Map(miners.map(m => [m.uid, m]))
    const seen = new Set<string>()
    const rows = new Map(racks.map((r, i) => [r.id, Array.from({ length: r.rows }, (_, ri) => {
      const row: OwnedMiner[] = []
      for (const uid of startRows[i]?.[ri] ?? []) {
        const m = byUid.get(uid)
        if (!m || seen.has(uid) || row.reduce((n, x) => n + Math.min(2, x.cells), 0) + Math.min(2, m.cells) > 2) continue
        seen.add(uid); row.push(m)
      }
      return row
    })]))
    let st = buildLayout(racks, rows, miners)
    if (st.placed.length && st.totalPower <= capGh + EPS) {
      if (goal === 'raw' && Number.isFinite(capGh)) {
        const imp = layoutCapped(racks, improveCapped(racks, miners, st.placed, capGh), miners)
        if (imp.totalPower <= capGh + EPS && goalBetter('raw', scoreOf(imp), scoreOf(st))) st = imp
      }
      if (goalBetter(goal, scoreOf(st), scoreOf(found))) found = st
    }
  }
  // Max power under a limit: hitting the limit exactly with far fewer miners isn't worth it. When the most miner
  // power comes within 0.01% of the limit too, take it (freon and the hamster multiply miner power, not bonus).
  if (goal === 'total' && Number.isFinite(capGh)) {
    const rawFull = topUpToCap(rawBest, racks, miners, capGh)
    if (rawFull.totalPower >= found.totalPower - capGh * 1e-4 && rawFull.rawPower > found.rawPower + EPS) found = rawFull
  }
  if (!curFits || !goalBetter(goal, scoreOf(cur), scoreOf(found))) return finish(found)

  // The shortcuts under a league limit can miss what you already have: start from your room instead.
  // For raw power, try small exchanges on top of it; otherwise keep the room as it is (no changes).
  if (goal === 'raw' && Number.isFinite(capGh)) {
    const improved = layoutCapped(racks, improveCapped(racks, miners, cur.placed, capGh), miners)
    if (improved.totalPower <= capGh + EPS && goalBetter('raw', scoreOf(improved), scoreOf(cur))) return finish(improved)
  }
  return finish(cur)
}

/**
 * Miner power under a league limit, then the power left: with the raw power at its most, the league power often
 * stops short of the limit. Swap placed miners for ones that are at least as strong but add bonus (a model not
 * placed yet), so the raw power never drops and the league power comes as close to the limit as it can.
 */
function topUpToCap(start: Layout, racks: RoomRack[], all: OwnedMiner[], cap: number): Layout {
  if (!Number.isFinite(cap) || start.totalPower >= cap - EPS) return start
  const rows = new Map(start.racks.map(r => [r.rack.id, r.rows.map(row => [...row])]))
  const rackOf = new Map<string, RoomRack>(racks.map(r => [r.id, r]))
  const count = new Map<string, number>()
  for (const m of start.placed) count.set(m.key, (count.get(m.key) ?? 0) + 1)
  const placedIds = new Set(start.placed.map(m => m.uid))
  // one candidate per model (the strongest unplaced copy of each), and only models that would add bonus
  const spareByKey = new Map<string, OwnedMiner>()
  for (const m of all) {
    if (placedIds.has(m.uid) || m.bonus <= 0) continue
    const b = spareByKey.get(m.key)
    if (!b || m.power > b.power) spareByKey.set(m.key, m)
  }
  let raw = start.rawPower, bp = start.bpPercent, rackPow = start.rackBonusPower
  let total = totalOf(raw, bp, rackPow) + start.setPower
  for (let round = 0; round < 200 && total < cap - EPS && !outOfTime(); round++) {
    type Swap = { rackId: string; row: number; at: number; out: OwnedMiner; inn: OwnedMiner; total: number; raw: number; bp: number; rackPow: number }
    let found: Swap | null = null as Swap | null
    for (const [rackId, rr] of rows) {
      const rb = (rackOf.get(rackId)?.bonus ?? 0) / 100
      rr.forEach((row, ri) => row.forEach((out, at) => {
        const outBp = (count.get(out.key) ?? 0) === 1 ? out.bonus : 0
        for (const inn of spareByKey.values()) {
          if (Math.min(2, inn.cells) !== Math.min(2, out.cells) || inn.power < out.power - EPS) continue
          if (inn.key === out.key || (count.get(inn.key) ?? 0) > 0) continue
          const nRaw = raw - out.power + inn.power
          const nBp = bp - outBp + inn.bonus
          const nRack = rackPow + (inn.power - out.power) * rb
          const nTotal = totalOf(nRaw, nBp, nRack) + start.setPower
          if (nTotal > cap + EPS || nTotal <= total + EPS) continue
          if (!found || nTotal > found.total + EPS || (Math.abs(nTotal - found.total) <= EPS && nRaw > found.raw)) {
            found = { rackId, row: ri, at, out, inn, total: nTotal, raw: nRaw, bp: nBp, rackPow: nRack }
          }
        }
      }))
    }
    if (!found) break
    const best: Swap = found
    rows.get(best.rackId)![best.row][best.at] = best.inn
    count.set(best.out.key, (count.get(best.out.key) ?? 1) - 1)
    count.set(best.inn.key, 1)
    spareByKey.delete(best.inn.key)
    if (best.out.bonus > 0) { const b = spareByKey.get(best.out.key); if (!b || best.out.power > b.power) spareByKey.set(best.out.key, best.out) }
    raw = best.raw; bp = best.bp; rackPow = best.rackPow; total = best.total
  }
  const next = buildLayout(racks, rows, all)
  // sets can change with the swaps: keep the result only if it's really better and still fits
  return next.totalPower <= cap + EPS && next.rawPower >= start.rawPower - EPS && next.totalPower > start.totalPower + EPS ? next : start
}

/**
 * Empty cells left with league power to spare: put the strongest unplaced miners that still fit under the limit
 * into them (a copy of a model already placed adds no bonus, so it costs only its power). The searches can stop
 * short of this on a big inventory (time), leaving whole racks empty.
 */
function fillFreeCells(start: Layout, racks: RoomRack[], all: OwnedMiner[], cap: number): Layout {
  const rows = new Map(start.racks.map(r => [r.rack.id, r.rows.map(row => [...row])]))
  const used = (row: OwnedMiner[]) => row.reduce((n, m) => n + Math.min(2, m.cells), 0)
  // the lowest-bonus racks first: rack % counts toward the limit too
  const shelves = racks.slice().sort((a, b) => a.bonus - b.bonus)
    .flatMap(rack => (rows.get(rack.id) ?? []).map((row, ri) => ({ rack, row, ri })))
  if (!shelves.some(s => used(s.row) < 2)) return start
  const keys = new Set(start.placed.map(m => m.key))
  const placedIds = new Set(start.placed.map(m => m.uid))
  let raw = start.rawPower, bp = start.bpPercent, rackPow = start.rackBonusPower
  const extra = start.setPower
  let added = 0
  for (const m of all.filter(x => !placedIds.has(x.uid)).sort(strongest)) {
    const cells = Math.min(2, m.cells)
    const shelf = shelves.find(s => used(s.row) + cells <= 2 && (cells === 2 || used(s.row) === 1)) ?? shelves.find(s => used(s.row) + cells <= 2)
    if (!shelf) { if (cells === 2 && !shelves.some(s => used(s.row) < 2)) break; continue }
    const nBp = bp + (keys.has(m.key) ? 0 : m.bonus)
    const nRaw = raw + m.power
    const nRack = rackPow + m.power * (shelf.rack.bonus / 100)
    if (totalOf(nRaw, nBp, nRack) + extra > cap + EPS) continue
    shelf.row.push(m); keys.add(m.key); raw = nRaw; bp = nBp; rackPow = nRack; added++
  }
  if (!added) return start
  const next = buildLayout(racks, rows, all)
  return next.totalPower <= cap + EPS && next.rawPower > start.rawPower ? next : start
}

/** Most raw power under the cap, then the lowest BP. */
function bestRawLayout(racks: RoomRack[], miners: OwnedMiner[], capGh: number): Layout {
  const unlimited = maxRawLayout(racks, miners, miners)
  if (!Number.isFinite(capGh) || unlimited.totalPower <= capGh) return unlimited

  const bpKeys = [...new Set(miners.filter(m => m.bonus > 0).map(m => m.key))]
  const excluded = new Set<string>()
  const sorted = [...miners].sort(strongest)   // once: filtering keeps the order
  let best = capFill(racks, sorted, miners, capGh, true)
  const stopAt = shareOfBudget(0.35)

  for (let round = 0; round < bpKeys.length; round++) {
    if (now() > stopAt) break
    let stepKey: string | null = null
    let stepLayout: Layout | null = null
    for (const key of bpKeys) {
      if (stepLayout && now() > stopAt) break
      if (excluded.has(key)) continue
      const pool = sorted.filter(m => m.key !== key && !excluded.has(m.key))
      const next = capFill(racks, pool, miners, capGh, true)
      if (!stepLayout || better(next, stepLayout)) { stepLayout = next; stepKey = key }
    }
    if (!stepKey || !stepLayout) break
    excluded.add(stepKey)
    if (better(stepLayout, best)) best = stepLayout
  }

  // Ratio start: every copy of a miner added up, ranked by raw power gained per league power used
  const byRatio = ratioLayout(racks, miners, capGh)
  if (byRatio && better(byRatio, best)) best = byRatio

  // Polish with small exchanges (e.g. one strong miner off, two smaller on)
  const improved = layoutCapped(racks, improveCapped(racks, miners, best.placed, capGh), miners)
  if (improved.totalPower <= capGh && better(improved, best)) best = improved

  // Exact search when the inventory is small enough; it starts from the best found so far
  const exact = exactCapped(racks, miners, capGh, best.rawPower)
  if (exact && exact.length) {
    const ex = layoutCapped(racks, exact, miners)
    if (ex.totalPower <= capGh && better(ex, best)) best = ex
  }
  return best
}

export interface MoveLine { name: string; power: number; cells: number; bonus: number; count: number }

/** What to take off racks and what to put on, grouped by miner. */
export function diffLayouts(current: Layout, best: Layout): { remove: MoveLine[]; place: MoveLine[] } {
  const group = (list: OwnedMiner[]) => {
    const map = new Map<string, MoveLine>()
    for (const m of list) {
      const k = `${m.key}|${m.cells}`
      const e = map.get(k) ?? { name: m.name, power: m.power, cells: m.cells, bonus: m.bonus, count: 0 }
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
