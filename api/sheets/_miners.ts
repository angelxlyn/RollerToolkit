/**
 * The "miners" spreadsheet in RollerCoin's format: one row per RollerCoin miner_id, in two tabs.
 *   basic:  miner_id | name | filename | cell | description | power | bonus | sellable | set_id
 *   merge:  miner_id | name | filename | cell | type | level | power | bonus | sellable | set_id
 * power is Gh/s, bonus is % as RollerCoin shows it (5 = 5%). Rows are newest first (top = newest).
 *
 * The database keeps one row per miner (id = filename) with every rarity side by side:
 *   basic            -> common          merge level 1..5 -> uncommon, rare, epic, legendary, unreal
 *   old_merge        -> legacy          (each rarity's miner_id goes to <rarity>_market_id)
 *
 * Merge recipes live in their own spreadsheet ("merges" on the admin Sheets tab; made with the
 * rollercoin-merge-recipes.js script), synced separately into each miner's `recipes`:
 *   recipes: result_id | miner_id | miner_count | miner2_id | miner2_count |
 *            part_id | part_count | part2_id | part2_count | part3_id | part3_count | currency | price
 *   Most recipes fill only the first miner and part; a few need 2 miners or 3 parts.
 *   (miner3_… / part4_… columns are read too, if RollerCoin ever needs them.)
 *   price = in whole coins, as RollerCoin shows it (40 = 40 RLT).
 *   = RollerCoin's recipe as is: the miner you craft, the miner and part it needs (with counts),
 *     the price (RollerCoin's units). Matched to a miner and rarity by result_id
 *     (the miner_id in the basic/merge tabs), and stored in that miner's `recipes` field.
 * The leading underscore keeps Vercel from deploying this file as its own endpoint.
 */

const MERGE_RARITIES = ['uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const
const ALL_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const
type Rarity = typeof ALL_RARITIES[number]

export const BASIC_HEADER = ['miner_id', 'name', 'filename', 'cell', 'description', 'power', 'bonus', 'sellable', 'set_id']
export const MERGE_HEADER = ['miner_id', 'name', 'filename', 'cell', 'type', 'level', 'power', 'bonus', 'sellable', 'set_id']
export const RECIPES_HEADER = ['result_id', 'miner_id', 'miner_count', 'miner2_id', 'miner2_count',
  'part_id', 'part_count', 'part2_id', 'part2_count', 'part3_id', 'part3_count', 'currency', 'price']

function reader(header: string[]) {
  const idx = (col: string) => header.findIndex(h => (h ?? '').trim().toLowerCase().replace(/\s*\(%\)\s*$/, '') === col)
  return (row: string[], col: string) => { const i = idx(col); return i >= 0 ? String(row[i] ?? '').trim() : '' }
}
const num = (v: string) => { if (v === '') return null; const n = parseFloat(v.replace(/[,%\s]/g, '')); return Number.isFinite(n) ? n : null }
const bool = (v: string) => !['false', 'no', '0', 'n'].includes(v.toLowerCase())

function rarityOfMerge(type: string, level: number | null): Rarity | null {
  const t = type.toLowerCase()
  if ((ALL_RARITIES as readonly string[]).includes(t)) return t as Rarity       // a rarity name typed directly
  if (t === 'old_merge' || t === 'legacy') return 'legacy'
  if (level != null && level >= 1 && level <= 5) return MERGE_RARITIES[level - 1]
  return null
}

/** Both tabs -> database rows (one per filename). Tags are left alone; description comes from "basic". */
export function sheetToMiners(basic: string[][], merge: string[][], validSetIds: Set<string>) {
  const out = new Map<string, Record<string, any>>()
  const now = new Date().toISOString()
  const base = (filename: string) => {
    if (!out.has(filename)) out.set(filename, { id: filename, updated_at: now })
    return out.get(filename)!
  }
  const setId = (v: string) => (v && validSetIds.has(v) ? v : null)
  let skipped = 0
  // per miner: the rarities with a row, and those whose row has a set_id (some sets only include e.g. Legendary + Unreal)
  const rowRarities = new Map<string, Set<string>>(), setRarities = new Map<string, Set<string>>()
  const note = (filename: string, rarity: string, sid: string | null) => {
    if (!rowRarities.has(filename)) rowRarities.set(filename, new Set())
    rowRarities.get(filename)!.add(rarity)
    if (sid) { if (!setRarities.has(filename)) setRarities.set(filename, new Set()); setRarities.get(filename)!.add(rarity) }
  }

  if (basic.length > 1) {
    const get = reader(basic[0])
    basic.slice(1).forEach((row, i) => {
      const filename = get(row, 'filename')
      if (!filename) { if (row.some(c => String(c ?? '').trim())) skipped++; return }
      const m = base(filename)
      m.name = get(row, 'name') || m.name || filename
      m.cell = Math.round(num(get(row, 'cell')) ?? 1) || 1
      m.description = get(row, 'description')
      m.sellable = bool(get(row, 'sellable'))
      const sid = setId(get(row, 'set_id'))
      m.set_id = sid ?? m.set_id ?? null
      note(filename, 'common', sid)
      m.sort_order = i
      m.common_power = num(get(row, 'power'))
      m.common_bonus = num(get(row, 'bonus'))
      m.common_market_id = get(row, 'miner_id') || null
    })
  }
  if (merge.length > 1) {
    const get = reader(merge[0])
    merge.slice(1).forEach((row, i) => {
      const filename = get(row, 'filename')
      const rarity = rarityOfMerge(get(row, 'type'), num(get(row, 'level')))
      if (!filename || !rarity) { if (row.some(c => String(c ?? '').trim())) skipped++; return }
      const m = base(filename)
      if (!m.name) m.name = get(row, 'name') || filename
      if (m.cell == null) m.cell = Math.round(num(get(row, 'cell')) ?? 1) || 1
      if (m.sellable == null) m.sellable = bool(get(row, 'sellable'))
      const sid = setId(get(row, 'set_id'))
      if (!m.set_id) m.set_id = sid
      note(filename, rarity, sid)
      if (m.sort_order == null) m.sort_order = 100000 + i       // only in "merge": after the basic ones
      m[`${rarity}_power`] = num(get(row, 'power'))
      m[`${rarity}_bonus`] = num(get(row, 'bonus'))
      m[`${rarity}_market_id`] = get(row, 'miner_id') || null
    })
  }
  // every row carries every column, so one rarity missing from the sheet is cleared, not left stale
  const rows = [...out.values()].map(m => {
    const inSet = setRarities.get(m.id), withRow = rowRarities.get(m.id)
    m.set_rarities = m.set_id && inSet && withRow && inSet.size < withRow.size ? ALL_RARITIES.filter(r => inSet.has(r)) : null
    const full: Record<string, any> = { description: '', sellable: true, cell: 1, set_id: null, set_rarities: null, ...m }
    for (const r of ALL_RARITIES) for (const f of ['power', 'bonus', 'market_id']) if (!(`${r}_${f}` in full)) full[`${r}_${f}`] = null
    return full
  })
  return { rows, skipped }
}

/** Database rows -> both tabs (same columns as above, newest first). */
export function minersToSheet(miners: any[]) {
  const sorted = [...miners].sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || String(b.created_at).localeCompare(String(a.created_at)))
  const basic: any[][] = [BASIC_HEADER]
  const merge: any[][] = [MERGE_HEADER]
  const recipes: any[][] = [RECIPES_HEADER]
  for (const m of sorted) {
    const sellable = m.sellable ? 'TRUE' : 'FALSE'
    // the set goes only on the rows of rarities that are in it
    const setFor = (r: string) => (m.set_id && (!m.set_rarities?.length || m.set_rarities.includes(r)) ? m.set_id : '')
    if (m.common_power != null || m.common_market_id)
      basic.push([m.common_market_id ?? '', m.name, m.id, m.cell, m.description ?? '', m.common_power ?? '', m.common_bonus ?? '', sellable, setFor('common')])
    // in the sheet, each miner's rarities go highest first: Unreal (level 5) down to Uncommon (level 1)
    MERGE_RARITIES.map((r, i) => [r, i + 1] as const).reverse().forEach(([r, level]) => {
      if (m[`${r}_power`] != null || m[`${r}_market_id`])
        merge.push([m[`${r}_market_id`] ?? '', m.name, m.id, m.cell, 'merge', level, m[`${r}_power`] ?? '', m[`${r}_bonus`] ?? '', sellable, setFor(r)])
    })
    // same order as the merge tab: this miner's Unreal recipe first, down to Uncommon (the database keeps them in no set order)
    for (const r of [...MERGE_RARITIES].reverse()) {
      const rc = (m.recipes ?? {})[r] as any
      if (!rc) continue
      const slots = (xs: any[] = [], n: number) => Array.from({ length: n }, (_, k) => xs[k] ? [xs[k].id, xs[k].count] : ['', '']).flat()
      recipes.push([rc.result_id, ...slots(rc.miners, 2), ...slots(rc.parts, 3), rc.currency, rc.price])
      if ((rc.miners?.length ?? 0) > 2 || (rc.parts?.length ?? 0) > 3) console.warn(`recipe ${rc.result_id}: more miners/parts than the sheet has columns for`)
      if (rc.other) console.warn(`recipe ${rc.result_id}: other required items not written back: ${rc.other}`)
    }
    if (m.legacy_power != null || m.legacy_market_id)
      merge.push([m.legacy_market_id ?? '', m.name, m.id, m.cell, 'old_merge', '', m.legacy_power ?? '', m.legacy_bonus ?? '', sellable, setFor('legacy')])
  }
  return { basic, merge, recipes }
}

/** exact tab title for a name (case-insensitive), or null */
export async function findTab(sheets: any, spreadsheetId: string, names: string[]): Promise<string | null> {
  const meta = await sheets.spreadsheets.get({ spreadsheetId })
  const titles: string[] = (meta.data.sheets ?? []).map((s: any) => s.properties?.title ?? '')
  for (const n of names) {
    const t = titles.find(x => x.trim().toLowerCase() === n.toLowerCase())
    if (t) return t
  }
  return null
}

/** One recipes-sheet row -> a recipe (every miner and part it needs, the price). */
function recipeFromRow(get: (row: string[], col: string) => string, row: string[]) {
  const miners: { id: string; count: number }[] = []
  const parts: { id: string; count: number }[] = []
  const other: string[] = []
  // numbered columns: miner_id/miner_count, miner2_id/miner2_count, … and part_id, part2_id, …
  for (let k = 1; k <= 9; k++) {
    const n = k === 1 ? '' : String(k)
    const mId = get(row, `miner${n}_id`), pId = get(row, `part${n}_id`)
    if (mId) miners.push({ id: mId, count: num(get(row, `miner${n}_count`)) ?? 0 })
    if (pId) parts.push({ id: pId, count: num(get(row, `part${n}_count`)) ?? 0 })
  }
  // an earlier layout put extra items in an "extra" column ("type:id:count|…"): still read
  for (const item of get(row, 'extra').split('|').map(x => x.trim()).filter(Boolean)) {
    const [type, id, count] = item.split(':')
    if (type === 'miners' && id) miners.push({ id, count: num(count ?? '') ?? 0 })
    else if (type === 'mutation_components' && id) parts.push({ id, count: num(count ?? '') ?? 0 })
    else other.push(item)                                  // anything new is kept as it was
  }
  return {
    result_id: get(row, 'result_id'),
    miners, parts,
    currency: get(row, 'currency'), price: num(get(row, 'price')) ?? 0,
    ...(other.length ? { other: other.join('|') } : {}),
  }
}

/**
 * The recipes sheet -> each miner's `recipes`, keyed by the rarity crafted. A recipe is matched to
 * a miner by its result_id (the <rarity>_market_id columns). Every miner gets a row, so recipes
 * removed from the sheet are cleared too. Returns [{ id, name, recipes }] ready to upsert.
 */
export function sheetToRecipes(sheet: string[][], miners: Record<string, any>[]) {
  const byMinerId = new Map<string, { id: string; rarity: string }>()
  for (const m of miners) for (const r of ALL_RARITIES) if (m[`${r}_market_id`]) byMinerId.set(m[`${r}_market_id`], { id: m.id, rarity: r })
  const recipes = new Map<string, Record<string, any>>()
  let matched = 0, unmatched = 0
  const skippedIds: string[] = []
  if (sheet.length > 1) {
    const get = reader(sheet[0])
    for (const row of sheet.slice(1)) {
      if (!row.some(c => String(c ?? '').trim())) continue
      const hit = byMinerId.get(get(row, 'result_id'))
      if (!hit) { unmatched++; skippedIds.push(get(row, 'result_id')); continue }   // its miner isn't in the database yet
      recipes.set(hit.id, { ...(recipes.get(hit.id) ?? {}), [hit.rarity]: recipeFromRow(get, row) })
      matched++
    }
  }
  const now = new Date().toISOString()
  return {
    rows: miners.map(m => ({ id: m.id, name: m.name, recipes: recipes.get(m.id) ?? {}, updated_at: now })),
    matched, unmatched, skippedIds,
  }
}
