// The hamster backup spreadsheet: one tab per table (hamsters, hamster_sets, hamster_expeditions), one row per
// database row, the same column names as the database. Lists and objects are written as JSON text.
// (Starts with "_", so Vercel doesn't count it as a server function.)

interface TableSpec {
  table: string
  /** columns in the order they're written; any other column found in the database goes after them */
  columns: string[]
  json: string[]
  bool: string[]
  num: string[]
}

export const HAMSTER_TABLES: TableSpec[] = [
  {
    table: 'hamsters',
    columns: ['id', 'name', 'slug', 'image', 'set_id', 'generation', 'generation_manual', 'base_stats', 'base_level', 'base_manual',
      'extra_characteristics', 'loot_items', 'ultimate_abilities', 'passive_ability_groups', 'detailed', 'background', 'skins',
      'blog', 'released_on', 'sort_order', 'updated_at'],
    json: ['base_stats', 'extra_characteristics', 'loot_items', 'ultimate_abilities', 'passive_ability_groups', 'skins'],
    bool: ['generation_manual', 'base_manual', 'detailed'],
    num: ['generation', 'base_level', 'sort_order'],
  },
  {
    table: 'hamster_sets',
    columns: ['id', 'name', 'image', 'levels', 'members', 'updated_at'],
    json: ['levels', 'members'],
    bool: [],
    num: [],
  },
  {
    table: 'hamster_expeditions',
    columns: ['id', 'name', 'seconds', 'difficulty', 'loot_chance', 'loot_value', 'image', 'tag', 'sort', 'updated_at'],
    json: [],
    bool: [],
    num: ['seconds', 'difficulty', 'loot_chance', 'loot_value', 'sort'],
  },
]

/** Google Sheets refuses cells longer than this */
const CELL_LIMIT = 50000

async function tabTitles(sheets: any, spreadsheetId: string): Promise<string[]> {
  const meta = await sheets.spreadsheets.get({ spreadsheetId })
  return (meta.data.sheets ?? []).map((s: any) => s.properties?.title ?? '')
}

const findTitle = (titles: string[], name: string) => titles.find(t => t.trim().toLowerCase() === name)

async function allRows(supabase: any, table: string): Promise<Record<string, any>[]> {
  const out: Record<string, any>[] = []
  for (let page = 0; ; page++) {
    const { data, error } = await supabase.from(table).select('*').order('id').range(page * 1000, page * 1000 + 999)
    if (error) throw new Error(`Could not read ${table}: ${error.message}`)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

function toCell(value: any): string | number | boolean {
  if (value == null) return ''
  if (typeof value === 'object') return JSON.stringify(value)
  return value
}

function fromCell(spec: TableSpec, column: string, raw: string): any {
  const text = (raw ?? '').trim()
  if (spec.json.includes(column)) {
    // empty → what the database uses for "nothing" (these columns can't be empty, except base_stats)
    if (!text) return column === 'base_stats' ? null : column === 'extra_characteristics' ? {} : []
    try { return JSON.parse(text) } catch { throw new Error(`${spec.table}: "${column}" isn't valid JSON (${text.slice(0, 40)}…)`) }
  }
  if (spec.bool.includes(column)) return text.toUpperCase() === 'TRUE'
  if (!text) return column === 'base_level' ? 1 : spec.num.includes(column) && spec.table === 'hamster_expeditions' && column !== 'sort' ? 0 : null
  if (spec.num.includes(column)) {
    const n = Number(text.replace(/,/g, ''))
    return Number.isFinite(n) ? n : null
  }
  return text
}

/**
 * Writes the hamster tables to the spreadsheet, making any missing tab. Rows already in the sheet that aren't in
 * the database are kept (so a wiped table can't wipe the backup too), except the ids listed in `remove`.
 */
export async function pushHamsters(supabase: any, sheets: any, spreadsheetId: string, remove: Record<string, string[]> = {}) {
  let titles = await tabTitles(sheets, spreadsheetId)
  const missing = HAMSTER_TABLES.filter(spec => !findTitle(titles, spec.table))
  if (missing.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: missing.map(spec => ({ addSheet: { properties: { title: spec.table, gridProperties: { frozenRowCount: 1 } } } })),
      },
    })
    titles = await tabTitles(sheets, spreadsheetId)
  }

  let count = 0
  for (const spec of HAMSTER_TABLES) {
    const title = findTitle(titles, spec.table)!
    const dbRows = await allRows(supabase, spec.table)
    const extra = [...new Set(dbRows.flatMap(r => Object.keys(r)))].filter(c => !spec.columns.includes(c))
    const columns = [...spec.columns, ...extra]

    // keep what the sheet has that the database doesn't (unless the admin deleted it)
    const existing = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${title}'!A:ZZ` })
    const [oldHeader = [], ...oldRows] = (existing.data.values ?? []) as string[][]
    const idCol = oldHeader.indexOf('id')
    const inDb = new Set(dbRows.map(r => String(r.id)))
    const removed = new Set(remove[spec.table] ?? [])
    const keptRows = idCol < 0 ? [] : oldRows
      .filter(r => r[idCol] && !inDb.has(String(r[idCol])) && !removed.has(String(r[idCol])))
      .map(r => columns.map(c => { const i = oldHeader.indexOf(c); return i < 0 ? '' : (r[i] ?? '') }))

    const rows = dbRows.map(r => columns.map(c => toCell(r[c])))
    for (const row of rows) {
      for (let i = 0; i < row.length; i++) {
        if (typeof row[i] === 'string' && (row[i] as string).length > CELL_LIMIT) {
          throw new Error(`${spec.table} ${row[0]}: "${columns[i]}" is too long for one Google Sheets cell`)
        }
      }
    }

    await sheets.spreadsheets.values.clear({ spreadsheetId, range: `'${title}'!A:ZZ` })
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `'${title}'!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [columns, ...rows, ...keptRows] },
    })
    count += rows.length
  }
  return { count }
}

/** Restores the hamster tables from the spreadsheet: adds or updates every row in it, never deletes anything. */
export async function syncHamsters(supabase: any, sheets: any, spreadsheetId: string) {
  const titles = await tabTitles(sheets, spreadsheetId)
  let count = 0
  for (const spec of HAMSTER_TABLES) {
    const title = findTitle(titles, spec.table)
    if (!title) continue
    const res = await sheets.spreadsheets.values.get({ spreadsheetId, range: `'${title}'!A:ZZ` })
    const [header = [], ...rows] = (res.data.values ?? []) as string[][]
    const columns = header.map(h => String(h).trim()).filter(Boolean)
    if (!columns.includes('id') || !columns.includes('name')) continue

    const records = rows
      .filter(r => (r[header.indexOf('id')] ?? '').trim())
      .map(r => {
        const rec: Record<string, any> = {}
        for (const c of columns) rec[c] = fromCell(spec, c, r[header.indexOf(c)] ?? '')
        rec.updated_at = rec.updated_at || new Date().toISOString()
        return rec
      })
    for (let i = 0; i < records.length; i += 200) {
      const { error } = await supabase.from(spec.table).upsert(records.slice(i, i + 200), { onConflict: 'id' })
      if (error) throw new Error(`Restoring ${spec.table} failed: ${error.message}`)
    }
    count += records.length
  }
  if (count === 0) throw new Error('No hamster rows found: the sheet needs tabs named hamsters, hamster_sets and hamster_expeditions.')
  return { count }
}
