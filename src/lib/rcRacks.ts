import { rcImg } from './rcImage'

// Racks from RollerCoin responses -> rows for `racks`.
//
// Sources (paste one or many, one after another):
//   set-info  (/api/storage/sets/set-info?id=…, Storage → Sets → click a set): the set's rack,
//             which is the only place that says WHICH set a rack belongs to
//   rack detail (click a rack in your room): one rack with its cells, bonus and set
//   room-config (/api/game/room-config/<id>, public): every rack in a room, with its shelves
//   marketplace (Marketplace → Racks, sale list): sellable racks with rack_percent and release date
//
// sellable: marketplace racks are sellable; the others say so when they have RollerCoin's
// is_can_be_sold_on_mp flag, otherwise it stays unknown (null).
//
// bonus (power_percent in set-info) = rack bonus % x100 (50 = 0.5%), on the miners on that rack.

export interface RackRow {
  id: string
  name: string
  cells: number
  bonus: number
  released_at: string | null  // YYYY-MM-DD
  set_name: string | null   // resolved to set_id against the sets table on import
  sellable?: boolean | null
}

/** Every top-level JSON object/array in a paste, so several responses can be pasted one after another. */
export function jsonChunks(text: string): unknown[] {
  const out: unknown[] = []
  let depth = 0, start = -1, inStr = false, esc = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue }
    if (c === '"') { inStr = true; continue }
    if (c === '{' || c === '[') { if (depth === 0) start = i; depth++ }
    else if ((c === '}' || c === ']') && depth > 0) {
      depth--
      if (depth === 0 && start >= 0) {
        try { out.push(JSON.parse(text.slice(start, i + 1))) } catch { /* not JSON, skip */ }
        start = -1
      }
    }
  }
  return out
}

/** "Alien Rack 8" -> 8 cells */
const cellsFromName = (name: string) => {
  const m = name.match(/(\d+)\s*$/)
  const n = m ? Number(m[1]) : NaN
  return Number.isFinite(n) && n > 0 && n <= 40 ? n : null
}
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const en = (t: any) => String(t?.en ?? t ?? '').trim()
/** RollerCoin's "can be sold on the marketplace" flag, when the object has one */
const sellFlag = (o: any): boolean | null => {
  const v = o?.is_can_be_sold_on_mp ?? o?.is_can_be_sold ?? o?.sellable
  return typeof v === 'boolean' ? v : null
}

export function parseRacks(text: string): { rows: RackRow[]; fromSets: number; fromRooms: number } {
  const chunks = jsonChunks(text)
  if (chunks.length === 0) throw new Error('No JSON found. Paste set-info, rack, room-config or marketplace responses.')
  const byId = new Map<string, RackRow>()
  let fromSets = 0, fromRooms = 0
  const merge = (r: RackRow) => {
    const prev = byId.get(r.id)
    byId.set(r.id, prev ? {
      ...prev,
      name: prev.name || r.name,
      cells: r.cells || prev.cells,
      bonus: r.bonus || prev.bonus,
      released_at: r.released_at ?? prev.released_at,
      set_name: r.set_name ?? prev.set_name,
      sellable: r.sellable ?? prev.sellable ?? null,
    } : r)
  }
  for (const chunk of chunks) {
    const data: any = (chunk as any)?.data ?? chunk
    // set-info: { title, rack: { id, power_percent, title }, levels, miners }
    if (data?.rack?.id) {
      const name = en(data.rack.title)
      merge({ id: String(data.rack.id), name, cells: cellsFromName(name) ?? 8, bonus: num(data.rack.power_percent), released_at: null, set_name: en(data.title) || null, sellable: sellFlag(data.rack) })
      fromSets++
    }
    // rack detail: { rack_id, name, cells, bonus, rack_info, is_in_set, set: { title } }
    if (data?.rack_id && !Array.isArray(data?.racks)) {
      const name = en(data.name)
      const w = num(data.rack_info?.width), h = num(data.rack_info?.height)
      merge({
        id: String(data.rack_id), name,
        cells: num(data.cells) || (w && h ? w * h : cellsFromName(name) ?? 8),
        bonus: num(data.bonus),
        released_at: null,
        set_name: data.is_in_set ? en(data.set?.title) || null : null,
        sellable: sellFlag(data) ?? sellFlag(data.rack_info),
      })
      fromSets++
    }
    // room-config: { racks: [{ rack_id, name, bonus, rack_info: { width, height } }] }
    if (Array.isArray(data?.racks)) {
      for (const r of data.racks) {
        if (!r?.rack_id) continue
        const name = en(r.name)
        const w = num(r.rack_info?.width), h = num(r.rack_info?.height)
        merge({ id: String(r.rack_id), name, cells: num(r.cells) || (w && h ? w * h : cellsFromName(name) ?? 8), bonus: num(r.bonus), released_at: null, set_name: null, sellable: sellFlag(r) ?? sellFlag(r.rack_info) })
        fromRooms++
      }
    }
    // marketplace: { items: [{ itemId, itemType: "rack", name, rack_percent, date, is_in_set }] }
    if (Array.isArray(data?.items)) {
      for (const it of data.items) {
        if (it?.itemType !== 'rack' || !it?.itemId) continue
        const name = en(it.name)
        merge({ id: String(it.itemId), name, cells: cellsFromName(name) ?? 8, bonus: num(it.rack_percent), released_at: it.date ? String(it.date).slice(0, 10) : null, set_name: null, sellable: true })
        fromRooms++
      }
    }
  }
  return { rows: [...byId.values()].filter(r => r.name), fromSets, fromRooms }
}

export const rackImageUrl = (id: string) => rcImg(`https://static.rollercoin.com/static/img/market/racks/${id}.png`)
