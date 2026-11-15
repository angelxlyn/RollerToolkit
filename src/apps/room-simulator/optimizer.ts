import { formatHashrate } from '../../lib/utils'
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
}

export interface ParseResult {
  miners: OwnedMiner[]
  racks: RoomRack[]
  warnings: string[]
  /** Room numbers (1-based) the player owns, when the room data says so */
  ownedRooms?: number[]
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

  return { miners, racks, warnings, ownedRooms: ownedRooms.length ? ownedRooms : undefined }
}

// ── Inventory text (copied from the inventory page) ──────────

const LABELS = /^(set|size:?|power|bonus|quantity:?|can'?t be sold|can be sold|miner details|sellable|not sellable)$/i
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

export function parseInventoryText(text: string, dbMiners: Miner[] = []): ParseResult {
  // JSON copied from the game's inventory request
  if (/^\s*[[{]/.test(text)) {
    const fromJson = parseInventoryJson(text)
    if (fromJson) return fromJson
  }
  const warnings: string[] = []
  const miners: OwnedMiner[] = []
  const nextUid = uidMaker('i')
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)

  type Draft = { name: string; cells?: number; power?: number; bonus?: number; qty?: number }
  let cur: Draft | null = null
  let expect: 'size' | 'power' | 'bonus' | 'qty' | null = null

  const hasStats = (d: Draft) => d.power != null || d.cells != null || d.bonus != null || d.qty != null
  const flush = () => {
    if (!cur) return
    if (!hasStats(cur)) { cur = null; return } // stray text, not a miner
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
          level: levelFromDb(power),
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

    // Page noise copied along with the miners: buttons ("open"), badges and
    // counters ("1", "x3"), prices — never a miner name
    if (!isPlausibleName(line)) continue

    // A new name: finish the previous miner. If the previous "name" never got
    // any stats, it was stray text, so just replace it.
    if (cur && !hasStats(cur)) cur.name = line
    else { flush(); cur = { name: line } }
  }
  flush()

  return { miners, racks: [], warnings }
}

// ── Optimizer ────────────────────────────────────────────────
//
// Power that isn't from placed miners, known when the profile is fetched by username.
// RollerCoin's user-power-data adds up exactly as:
//   current_power = miners + games + bonus + racks + temp + freon + hamster − decrease
//   bonus         = (miners + games) x bonus_percent        (bonus_percent is x100)
//   max_power     = miners x (1 + bonus_percent) + racks   (league power)
// Only league power counts for leagues. Games, temporary, freon (event) and hamster
// power count toward the TOTAL only.
export interface RcPowerSnapshot {
  miners: number; bpPercent: number; racks: number; games: number
  temp: number; freon: number; decrease: number
  hamsterPerRaw: number  // hamster expedition boost per 1 Gh/s of miners (scales with raw power)
  other: number          // anything left over (exchange bonus etc.), kept as is
  current: number
}
export interface ExtraPower {
  rc?: RcPowerSnapshot
  // v2 (older saves): games + one flat number
  games: number
  flat: number
}

const num = (v: unknown) => Number(v) || 0

/** Builds the boost snapshot from RollerCoin's user-power-data response (all Gh/s). */
export function extraFromRcPower(p: Record<string, unknown>): ExtraPower {
  const miners = num(p.miners), games = num(p.games), racks = num(p.racks)
  const bpPercent = num(p.bonus_percent) / 100
  const bp = bpPercent / 100
  const temp = num(p.temp), freon = num(p.freon), decrease = num(p.decrease)
  const current = num(p.current_power)
  const league = miners * (1 + bp) + racks
  // What's left after everything we can name. When RollerCoin reports a hamster
  // expedition bonus, that's the hamster power (it multiplies miner power), so we
  // don't need to know whether RollerCoin sends it as %, x or Gh/s.
  const rest = current - league - games * (1 + bp) - temp - freon + decrease
  const hasHamster = num(p.hamster_expedition_bonus_percent) > 0 || num(p.hamster_expedition_bonus_power) > 0
  const hamster = hasHamster ? Math.max(0, rest) : 0
  const other = rest - hamster
  return {
    rc: { miners, bpPercent, racks, games, temp, freon, decrease, hamsterPerRaw: miners > 0 ? hamster / miners : 0, other, current },
    games,
    flat: temp + freon - decrease + other,
  }
}

export interface PowerBreakdown {
  raw: number; bpPercent: number; rackBonus: number
  league: number         // counts for leagues
  games: number; temp: number; freon: number; hamster: number; decrease: number; other: number
  total: number          // as in the game
}

/**
 * Power for a layout. League power is the room's own math only (miners, bonus %, rack
 * bonus): that's what the league limit uses. The total starts from RollerCoin's own
 * total for the fetched room and moves only by what the changes add or remove, so the
 * unchanged room shows exactly RollerCoin's number.
 */
export function powerBreakdown(
  layout: Pick<Layout, 'rawPower' | 'bpPercent' | 'rackBonusPower' | 'totalPower'>,
  original: Pick<Layout, 'rawPower' | 'bpPercent' | 'rackBonusPower' | 'totalPower'> | null,
  extra: ExtraPower | null | undefined,
): PowerBreakdown {
  const base = { raw: layout.rawPower, bpPercent: layout.bpPercent, rackBonus: layout.rackBonusPower, league: layout.totalPower }
  const zero = { games: 0, temp: 0, freon: 0, hamster: 0, decrease: 0, other: 0 }
  if (!extra) return { ...base, ...zero, total: layout.totalPower }
  const rc = extra.rc
  if (!rc || !original) {
    const games = extra.games * (1 + layout.bpPercent / 100)
    return { ...base, ...zero, games, other: extra.flat, total: layout.totalPower + games + extra.flat }
  }
  const games = rc.games * (1 + layout.bpPercent / 100)
  const hamster = rc.hamsterPerRaw * Math.max(0, rc.miners + layout.rawPower - original.rawPower)
  const total = rc.current
    + (layout.totalPower - original.totalPower)                       // league change
    + rc.games * (layout.bpPercent - original.bpPercent) / 100        // games get the bonus % too
    + rc.hamsterPerRaw * (layout.rawPower - original.rawPower)        // hamster boost follows miner power
  const other = total - layout.totalPower - games - rc.temp - rc.freon - hamster + rc.decrease
  return { ...base, games, temp: rc.temp, freon: rc.freon, hamster, decrease: rc.decrease, other: Math.abs(other) < 1 ? 0 : other, total }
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
  bpPercent: number
  bpPower: number
  totalPower: number     // league power (what counts toward the league limit)
  placed: OwnedMiner[]
  unplaced: OwnedMiner[]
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
  const bp = bpPercent(placed)
  const bpPower = rawPower * (bp / 100)
  return {
    racks: out, rawPower, rackBonusPower, bpPercent: bp, bpPower,
    totalPower: totalOf(rawPower, bp, rackBonusPower),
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
function capFill(racks: RoomRack[], pool: OwnedMiner[], all: OwnedMiner[], cap: number): Layout {
  const shelves = racks
    .flatMap(rack => Array.from({ length: rack.rows }, (_, row) => ({ rack, row, used: 0 })))
    .sort((a, b) => a.rack.bonus - b.rack.bonus)
  const rowsByRack = new Map(racks.map(r => [r.id, emptyRows(r)]))
  const keys = new Set<string>()
  let raw = 0, bp = 0, rackPow = 0, free = shelves.length * 2

  for (const m of [...pool].sort(strongest)) {
    if (free === 0) break
    const shelf = m.cells >= 2
      ? shelves.find(s => s.used === 0)
      : shelves.find(s => s.used === 1) ?? shelves.find(s => s.used === 0)
    if (!shelf) continue
    const nBp = bp + (keys.has(m.key) ? 0 : m.bonus)
    const nRaw = raw + m.power
    const nRack = rackPow + m.power * (shelf.rack.bonus / 100)
    if (totalOf(nRaw, nBp, nRack) > cap) continue
    raw = nRaw; bp = nBp; rackPow = nRack; keys.add(m.key)
    const cells = Math.min(2, m.cells)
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
function goalBetter(goal: OptimizeGoal, a: Score, b: Score): boolean {
  if (goal === 'raw') return a.raw > b.raw + EPS || (Math.abs(a.raw - b.raw) <= EPS && a.total < b.total - EPS)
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
      tweak([r], [])
      for (const a of addable) if (a !== r) tweak([r], [a])
      for (let i = 0; i < addable.length; i++) for (let j = i; j < addable.length; j++) {
        if (addable[i] !== r && addable[j] !== r) tweak([r], [addable[i], addable[j]])
      }
    }
    for (let i = 0; i < removable.length; i++) for (let j = i; j < removable.length; j++) {
      for (const a of addable) if (a !== removable[i] && a !== removable[j]) tweak([removable[i], removable[j]], [a])
    }
    for (const r of removable) for (const a of addable) {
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

  const dfs = (k: number, raw: number, bp: number, units2: number, ones: number) => {
    if (aborted) return
    if (++nodes > nodeBudget) { aborted = true; return }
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
function optimizeForGoal(goal: 'bonus' | 'total', racks: RoomRack[], miners: OwnedMiner[], capGh: number, rawBest: Layout): Layout {
  const models = groupModels(miners)
  const sh: ShelfSets = {
    low: cappedShelves(racks, false).map(s => s.rack.bonus),
    high: cappedShelves(racks, true).map(s => s.rack.bonus),
  }
  const byPower = models.map((_, i) => i).sort((a, b) => models[b].power - models[a].power)
  const starts: number[][] = []

  // start 1: the best raw-power layout
  starts.push(countsFrom(models, rawBest.placed))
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

  for (let iter = 0; iter < 500; iter++) {
    const addable = models.map((_, i) => i).filter(i => counts[i] < models[i].copies.length)
      .sort((a, b) => models[b].power - models[a].power).slice(0, LIMIT)
    const removable = models.map((_, i) => i).filter(i => counts[i] > 0)
      .sort((a, b) => models[a].power - models[b].power).slice(0, LIMIT)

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
      for (const a of addable) if (a !== r) tweak([r], [a])
      for (let i = 0; i < addable.length; i++) for (let j = i; j < addable.length; j++) {
        if (addable[i] !== r && addable[j] !== r) tweak([r], [addable[i], addable[j]])
      }
    }
    for (let i = 0; i < removable.length; i++) for (let j = i; j < removable.length; j++) {
      for (const a of addable) if (a !== removable[i] && a !== removable[j]) tweak([removable[i], removable[j]], [a])
    }
    // several copies of one miner for several copies of another (e.g. 3 off, 2 on)
    const MULTI = 4
    for (const r of removable) for (const a of addable) {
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

  const counts = models.map(() => 0)
  let bestRaw = floorRaw, bestCounts: number[] | null = null, nodes = 0, aborted = false

  const leaf = (raw: number, bp: number) => {
    const total = uniformBonus
      ? totalOf(raw, bp, raw * (shelfBonus[0] ?? 0) / 100)
      : evaluate(models, counts, shelfBonus)?.total ?? Infinity
    if (total <= cap && raw > bestRaw + 1e-6) { bestRaw = raw; bestCounts = [...counts] }
  }

  const dfs = (i: number, raw: number, bp: number, units2: number, ones: number) => {
    if (aborted) return
    if (++nodes > nodeBudget) { aborted = true; return }
    if (raw + suffix[i] <= bestRaw + 1e-6) return            // cannot beat the best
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
  goal: OptimizeGoal = 'raw',
): OptimizeResult {
  const finish = (l: Layout): OptimizeResult => {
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

  const rawBest = bestRawLayout(racks, miners, capGh)
  if (goal === 'raw') return finish(rawBest)
  return finish(optimizeForGoal(goal, racks, miners, capGh, rawBest))
}

/** Most raw power under the cap, then the lowest BP. */
function bestRawLayout(racks: RoomRack[], miners: OwnedMiner[], capGh: number): Layout {
  const unlimited = maxRawLayout(racks, miners, miners)
  if (!Number.isFinite(capGh) || unlimited.totalPower <= capGh) return unlimited

  const bpKeys = [...new Set(miners.filter(m => m.bonus > 0).map(m => m.key))]
  const excluded = new Set<string>()
  let best = capFill(racks, miners, miners, capGh)

  for (let round = 0; round < bpKeys.length; round++) {
    let stepKey: string | null = null
    let stepLayout: Layout | null = null
    for (const key of bpKeys) {
      if (excluded.has(key)) continue
      const pool = miners.filter(m => m.key !== key && !excluded.has(m.key))
      const next = capFill(racks, pool, miners, capGh)
      if (!stepLayout || better(next, stepLayout)) { stepLayout = next; stepKey = key }
    }
    if (!stepKey || !stepLayout) break
    excluded.add(stepKey)
    if (better(stepLayout, best)) best = stepLayout
  }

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
