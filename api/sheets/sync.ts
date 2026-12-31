import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { google } from 'googleapis'
import { getAdminSupabaseClient } from './_supabaseClient.js'
import { sheetToMiners, sheetToRecipes, findTab } from './_miners.js'
import { syncHamsters } from './_hamsters.js'
import { loadCurrencies, saveBlocks, CURRENCY_SHEET_COLUMNS, LEAGUE_SHEET_COLUMNS, PART_SHEET_COLUMNS, FORGE_SHEET_COLUMNS, type BlockKind } from '../_gameData.js'

function getAuth() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON not configured')
  const credentials = JSON.parse(raw)
  // the service account's own login (the credentials option of GoogleAuth is deprecated)
  return new google.auth.JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
}

async function getBestSheetTitle(sheets: any, sheetId: string, candidateNames: string[]): Promise<string> {
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId })
  const sheetList = meta.data.sheets ?? []
  if (sheetList.length === 0) {
    throw new Error('The spreadsheet does not contain any sheets.')
  }
  
  for (const candidate of candidateNames) {
    const found = sheetList.find((s: any) => s.properties?.title?.trim().toLowerCase() === candidate.toLowerCase())
    if (found) {
      return found.properties.title
    }
  }

  // Fallback to the first sheet's title
  return sheetList[0].properties?.title || 'Sheet1'
}

// parts and forge levels are tabs of the merges spreadsheet
const SHEET_OF: Record<string, string> = { parts: 'merges' }

async function getSheetId(supabase: any, tableName: string): Promise<string> {
  const { data, error } = await supabase
    .from('sheets_config')
    .select('sheet_id')
    .eq('table_name', SHEET_OF[tableName] ?? tableName)
    .single()
  
  if (error) {
    throw new Error(`Database error fetching sheets_config: ${error.message} (${error.code})`)
  }
  if (!data?.sheet_id) throw new Error(`No Sheet ID configured for ${tableName}`)
  return data.sheet_id
}

// ── Sync miners ───────────────────────────────
// The "miners" spreadsheet has two tabs in RollerCoin's format (see _miners.ts).
async function syncMiners(supabase: any, sheets: any, sheetId: string) {
  const basicTab = await findTab(sheets, sheetId, ['basic', 'miners_basic'])
  const mergeTab = await findTab(sheets, sheetId, ['merge', 'miners_merge'])
  if (!basicTab && !mergeTab) throw new Error('The miners spreadsheet needs a "basic" tab and/or a "merge" tab.')
  const read = async (tab: string | null) => tab
    ? ((await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `'${tab}'!A:Z` })).data.values ?? []) as string[][]
    : []
  const [basic, merge] = await Promise.all([read(basicTab), read(mergeTab)])

  const { data: setRows } = await supabase.from('sets').select('id')
  const validSetIds = new Set<string>((setRows ?? []).map((s: any) => s.id))
  const { rows } = sheetToMiners(basic, merge, validSetIds)
  if (!rows.length) return { count: 0 }

  // upsert in chunks (a few thousand rows)
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('miners').upsert(rows.slice(i, i + 500), { onConflict: 'id' })
    if (error) throw new Error(`Miners upsert failed: ${error.message}`)
  }
  return { count: rows.length }
}

// ── Sync merges (miner merge recipes) ─────────
// Its own spreadsheet (merges): the "miners" tab (or "recipes", or the first tab) for the miner recipes; it also has the
// parts and forge tabs. Updates only each miner's recipes.
async function syncMerges(supabase: any, sheets: any, sheetId: string) {
  const tab = await findTab(sheets, sheetId, ['miners', 'recipes', 'merges', 'merge_recipes'])
    ?? (await sheets.spreadsheets.get({ spreadsheetId: sheetId })).data.sheets?.[0]?.properties?.title
  if (!tab) throw new Error('The merges spreadsheet has no tabs.')
  const sheet = ((await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `'${tab}'!A:Z` })).data.values ?? []) as string[][]
  if (sheet.length < 2) throw new Error(`The "${tab}" tab is empty.`)

  // the miners already in the database, to match recipes to (sync miners first)
  const cols = ['id', 'name', ...['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'].map(r => `${r}_market_id`)].join(',')
  const miners: any[] = []
  for (let page = 0; ; page++) {
    const { data, error } = await supabase.from('miners').select(cols).range(page * 1000, page * 1000 + 999)
    if (error) throw error
    miners.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  if (!miners.length) throw new Error('No miners in the database yet: sync miners first.')

  const { rows, matched, unmatched, skippedIds } = sheetToRecipes(sheet, miners)
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from('miners').upsert(rows.slice(i, i + 500), { onConflict: 'id' })
    if (error) throw new Error(`Recipes update failed: ${error.message}`)
  }
  return { count: matched, unmatched, skippedIds: skippedIds.slice(0, 50) }
}

// ── Sync racks ────────────────────────────────
// Racks sheet: rack_id | name | cells | bonus | set_id | sellable  (optional: date)
// The sheet shows the bonus as in the game (0.5 = 0.5%); the database keeps RollerCoin's x100 (50).
async function syncRacks(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:H`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0].map(h => h.trim().toLowerCase())
  // TRUE / FALSE (or yes / no, 1 / 0); empty = not known
  const sell = (row: string[]) => { const v = col(row, 'sellable').toLowerCase(); return /^(true|yes|y|1)$/.test(v) ? true : /^(false|no|n|0)$/.test(v) ? false : null }
  const col = (row: string[], name: string) => { const i = header.indexOf(name); return i >= 0 ? (row[i] ?? '').trim() : '' }
  const num = (row: string[], name: string, fallback: number) => { const v = col(row, name).replace(/,/g, ''); return v === '' ? fallback : Number(v) || fallback }
  // percent column: header "bonus (%)", "bonus %" or "bonus"; value "0.5" or "0.5%"
  const pct = (row: string[], name: string) => {
    const i = header.findIndex(h => h.replace(/\s*\(?%\)?\s*$/, '') === name)
    const v = i >= 0 ? (row[i] ?? '').trim().replace(/[,%\s]/g, '') : ''
    return v === '' ? 0 : Number(v) || 0
  }

  // only link sets that exist (racks.set_id references sets.id)
  const { data: setRows } = await supabase.from('sets').select('id')
  const validSetIds = new Set((setRows ?? []).map((s: any) => s.id))

  const byId = new Map<string, any>()
  for (const row of rows.slice(1)) {
    const id = col(row, 'rack_id')
    if (!id || !col(row, 'name')) continue
    const setId = col(row, 'set_id')
    byId.set(id, {
      id,
      name: col(row, 'name'),
      cells: num(row, 'cells', 8),
      bonus: Math.round(pct(row, 'bonus') * 100),
      set_id: setId && validSetIds.has(setId) ? setId : null,
      // only when the sheet has a sellable column; otherwise keep what's in the database
      ...(header.includes('sellable') ? { sellable: sell(row) } : {}),
      // only when the sheet has a date column; otherwise keep the dates already in the database
      ...(header.includes('date') ? { released_at: /^\d{4}-\d{2}-\d{2}/.test(col(row, 'date')) ? col(row, 'date').slice(0, 10) : null } : {}),
      updated_at: new Date().toISOString(),
    })
  }
  const upserts = [...byId.values()]
  if (upserts.length === 0) return { count: 0 }

  const { error } = await supabase.from('racks').upsert(upserts, { onConflict: 'id' })
  if (error) throw new Error(`Racks upsert failed: ${error.message}`)
  return { count: upserts.length }
}

// ── Sync sets ─────────────────────────────────
// RollerCoin's format, one row per set level:
// set_id | name | level | condition_type | condition_amount | bonus_power | percent_power (%)
// percent_power is shown as in the game (5 = 5%); the database keeps RollerCoin's x100 (500).
async function syncSets(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:M`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0].map(h => h.trim().toLowerCase())
  const col = (row: string[], name: string) => { const i = header.indexOf(name); return i >= 0 ? (row[i] ?? '').trim() : '' }
  const num = (row: string[], name: string) => { const v = col(row, name).replace(/,/g, ''); return v === '' ? 0 : Number(v) || 0 }
  const pctOf = (row: string[], name: string) => {
    const i = header.findIndex(h => h.replace(/\s*\(?%\)?\s*$/, '') === name)
    const v = i >= 0 ? (row[i] ?? '').trim().replace(/[,%\s]/g, '') : ''
    return v === '' ? 0 : Number(v) || 0
  }

  const bySet = new Map<string, any>()
  for (const row of rows.slice(1)) {
    const id = col(row, 'set_id')
    if (!id) continue
    const set = bySet.get(id) ?? { id, name: col(row, 'name'), levels: [], updated_at: new Date().toISOString() }
    if (!set.name) set.name = col(row, 'name')
    if (col(row, 'level') !== '') {
      set.levels.push({
        level: num(row, 'level'),
        condition_type: col(row, 'condition_type') || 'unique_miner',
        condition_amount: num(row, 'condition_amount'),
        bonus_power: num(row, 'bonus_power'),
        percent_power: Math.round(pctOf(row, 'percent_power') * 100),
      })
    }
    bySet.set(id, set)
  }
  const upserts = [...bySet.values()].filter(s => s.name).map(s => ({ ...s, levels: s.levels.sort((a: any, b: any) => a.level - b.level) }))
  if (upserts.length === 0) return { count: 0 }

  const { error } = await supabase.from('sets').upsert(upserts, { onConflict: 'id' })
  if (error) throw new Error(`Sets upsert failed: ${error.message}`)
  return { count: upserts.length }
}

// ── Sync block_rewards / block_times ────────────
// a row per league (its name in column A), then a column per currency, headed by its key in capitals (BTC, ETH…).
// A currency's empty cell clears its value; a column the sheet doesn't have leaves the value as it is.
async function syncBlocks(kind: BlockKind, supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `${sheetTitle}!A:ZZ` })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }
  const header = rows[0].map(h => String(h ?? '').trim().toLowerCase())
  const columns = (await loadCurrencies(supabase)).map(cur => [cur.key, header.indexOf(cur.key)] as const).filter(([, idx]) => idx > 0)

  const byLeague: Record<string, Record<string, number | null>> = {}
  for (const row of rows.slice(1)) {
    const league = String(row[0] ?? '').trim().toUpperCase()
    if (!league) continue
    byLeague[league] = Object.fromEntries(columns.map(([key, idx]) => {
      const v = String(row[idx] ?? '').trim().replace(/,/g, '')
      const n = v === '' ? null : parseFloat(v)
      return [key, n === null || !Number.isFinite(n) ? null : kind === 'times' ? Math.round(n) : n]
    }))
  }
  await saveBlocks(supabase, kind, byLeague)
  return { count: Object.keys(byLeague).length }
}

// ── Sync currencies ─────────────────────────────
// a row per currency, in the site's order. A row taken out of the sheet is NOT deleted here (that would delete its block
// rewards too): delete it on the admin page's Currencies tab.
async function syncCurrencies(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `${sheetTitle}!A:Z` })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }
  const header = rows[0].map(h => String(h ?? '').trim().toLowerCase())
  const at = (row: string[], title: string) => { const i = header.indexOf(title.toLowerCase()); return i < 0 ? '' : String(row[i] ?? '').trim() }
  const num = (v: string) => { const n = parseFloat(v.replace(/,/g, '')); return v === '' || !Number.isFinite(n) ? null : n }

  const upserts: Record<string, unknown>[] = []
  const skipped: string[] = []
  for (const row of rows.slice(1)) {
    const get = (col: string) => at(row, CURRENCY_SHEET_COLUMNS.find(([, c]) => c === col)![0])
    const id = get('id').toLowerCase()
    if (!id) continue
    const decimals = num(get('decimals')), scale = num(get('scale'))
    if (!/^[a-z0-9_]+$/.test(id) || !get('symbol') || decimals === null || decimals < 0 || decimals > 12 || scale === null || scale <= 0) { skipped.push(id); continue }
    upserts.push({
      id, name: get('name') || get('symbol'), symbol: get('symbol').toUpperCase(),
      in_game: /^(true|yes|1|y)$/i.test(get('in_game')), decimals: Math.round(decimals), sort_order: upserts.length + 1,
      rc_code: get('rc_code') || null, scale, min_withdraw: num(get('min_withdraw')), binance: /^[A-Z0-9]{2,20}$/.test(get('binance').toUpperCase()) ? get('binance').toUpperCase() : null,
      coingecko: /^[a-z0-9-]{1,60}$/.test(get('coingecko').toLowerCase()) ? get('coingecko').toLowerCase() : null, usd_price: num(get('usd_price')),
      aliases: get('aliases').toLowerCase(), color: get('color') || null, updated_at: new Date().toISOString(),
    })
  }
  if (upserts.length) {
    const { error } = await supabase.from('currencies').upsert(upserts, { onConflict: 'id' })
    if (error) throw new Error(`Currencies upsert failed: ${error.message}`)
  }
  return { count: upserts.length, skippedIds: skipped }
}

// ── Sync leagues / parts ────────────────────────
/** a tab's rows, each as column → text (columns found by their header, any case) */
async function readColumns(sheets: any, sheetId: string, tab: string, columns: readonly (readonly [string, string])[]) {
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range: `'${tab}'!A:Z` })
  const [head = [], ...rows] = (res.data.values ?? []) as string[][]
  const header = head.map(h => String(h ?? '').trim().toLowerCase())
  return rows.map(row => Object.fromEntries(columns.map(([title, col]) => {
    const i = header.indexOf(title)
    return [col, i < 0 ? '' : String(row[i] ?? '').trim()]
  })) as Record<string, string>)
}
const numOrNull = (v: string) => { const n = parseFloat(v.replace(/,/g, '')); return v === '' || !Number.isFinite(n) ? null : n }

// a row per league, in order. A league taken out of the sheet is NOT deleted (that would delete its block rewards):
// delete it on the admin page.
async function syncLeagues(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const rows = (await readColumns(sheets, sheetId, sheetTitle, LEAGUE_SHEET_COLUMNS)).filter(r => r.id && r.name)
  const skipped: string[] = []
  const upserts = rows.flatMap((r, i) => {
    const min = numOrNull(r.min_power_gh)
    // RollerCoin's league ids are 24 hex characters (anything else couldn't read the league's stats)
    if (min === null || min < 0 || !/^[a-f0-9]{24}$/i.test(r.id)) { skipped.push(r.name); return [] }
    return [{ id: r.id, name: r.name.toUpperCase().replace(/\s+/g, ' '), min_power_gh: min, sort_order: i + 1, updated_at: new Date().toISOString() }]
  })
  if (upserts.length) {
    const { error } = await supabase.from('leagues').upsert(upserts, { onConflict: 'id' })
    if (error) throw new Error(`Leagues upsert failed: ${error.message}`)
  }
  return { count: upserts.length, skippedIds: skipped }
}

const PART_TYPES = ['fan', 'wire', 'hashboard'], PART_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary']
// tabs "parts" (a row per part and rarity) and "forge" (the discount per forge level) of the merges spreadsheet.
// Nothing is deleted. optional: a spreadsheet without those tabs is fine (syncing the recipes)
async function syncParts(supabase: any, sheets: any, sheetId: string, optional = false) {
  const partsTab = await findTab(sheets, sheetId, ['parts'])
  const forgeTab = await findTab(sheets, sheetId, ['forge', 'forge levels', 'forge_levels'])
  if (!partsTab && !forgeTab) {
    if (optional) return { count: 0 }
    throw new Error('The merges spreadsheet needs a "parts" tab and/or a "forge" tab.')
  }
  const now = new Date().toISOString()
  const skipped: string[] = []
  let count = 0
  if (partsTab) {
    const upserts = (await readColumns(sheets, sheetId, partsTab, PART_SHEET_COLUMNS)).filter(r => r.part_id).flatMap((r, i) => {
      const type = r.part_type.toLowerCase(), rarity = r.rarity.toLowerCase()
      if (!PART_TYPES.includes(type) || !PART_RARITIES.includes(rarity)) { skipped.push(r.part_id); return [] }
      const req = numOrNull(r.required_parts), fee = numOrNull(r.merge_fee)
      if (rarity !== 'common' && ((req !== null && req < 1) || (fee !== null && fee < 0))) { skipped.push(r.part_id); return [] }
      return [{ part_id: r.part_id, part_type: type, rarity, required_parts: req === null ? null : Math.round(req), merge_fee: fee, sort_order: i + 1, updated_at: now }]
    })
    if (upserts.length) {
      const { error } = await supabase.from('parts').upsert(upserts, { onConflict: 'part_id' })
      if (error) throw new Error(`Parts upsert failed: ${error.message}`)
    }
    count = upserts.length
  }
  if (forgeTab) {
    const upserts = (await readColumns(sheets, sheetId, forgeTab, FORGE_SHEET_COLUMNS)).flatMap(r => {
      const level = numOrNull(r.level), discount = numOrNull(r.discount_percent)
      return level === null || level < 1 || discount === null || discount < 0 || discount > 100 ? [] : [{ level: Math.round(level), discount_percent: discount, updated_at: now }]
    })
    if (upserts.length) {
      const { error } = await supabase.from('forge_levels').upsert(upserts, { onConflict: 'level' })
      if (error) throw new Error(`Forge levels upsert failed: ${error.message}`)
    }
  }
  return { count, skippedIds: skipped }
}

// ── Main handler ──────────────────────────────
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { table } = req.body
  if (!table) return res.status(400).json({ error: 'table is required' })

  try {
    const { supabase, user } = await getAdminSupabaseClient(req)
    const auth   = getAuth()
    const sheets = google.sheets({ version: 'v4', auth })
    const sheetId = await getSheetId(supabase, table)

    // Resolve sheet title dynamically from document to prevent parsing errors
    let candidates = ['Sheet1', 'Sheet 1']
    if (table === 'miners') candidates = ['miners', 'miner', 'sheet1', 'sheet 1']
    if (table === 'racks') candidates = ['racks', 'rack', 'sheet1', 'sheet 1']
    if (table === 'sets') candidates = ['sets', 'set', 'sheet1', 'sheet 1']
    if (table === 'block_rewards') candidates = ['sheet1', 'sheet 1', 'block rewards', 'rewards', 'block_rewards']
    if (table === 'block_times') candidates = ['sheet1', 'sheet 1', 'block times', 'times', 'block_times']
    if (table === 'currencies') candidates = ['currencies', 'currency', 'sheet1', 'sheet 1']
    if (table === 'leagues') candidates = ['leagues', 'league', 'sheet1', 'sheet 1']

    const sheetTitle = await getBestSheetTitle(sheets, sheetId, candidates)

    let result: { count: number; unmatched?: number; skippedIds?: string[] } = { count: 0 }

    switch (table) {
      case 'miners':        result = await syncMiners(supabase, sheets, sheetId); break
      // the recipes tab, and the parts and forge tabs when it has them
      case 'merges':        result = await syncMerges(supabase, sheets, sheetId); await syncParts(supabase, sheets, sheetId, true); break
      case 'racks':         result = await syncRacks(supabase, sheets, sheetId, sheetTitle);  break
      case 'sets':          result = await syncSets(supabase, sheets, sheetId, sheetTitle);   break
      case 'block_rewards': result = await syncBlocks('rewards', supabase, sheets, sheetId, sheetTitle); break
      case 'block_times':   result = await syncBlocks('times', supabase, sheets, sheetId, sheetTitle); break
      case 'currencies':    result = await syncCurrencies(supabase, sheets, sheetId, sheetTitle); break
      case 'leagues':       result = await syncLeagues(supabase, sheets, sheetId, sheetTitle); break
      case 'parts':         result = await syncParts(supabase, sheets, sheetId); break
      case 'expedition':    result = await syncHamsters(supabase, sheets, sheetId); break
      default: return res.status(400).json({ error: `Unknown table: ${table}` })
    }

    // Update last_synced_at
    await supabase
      .from('sheets_config')
      .update({ last_synced_at: new Date().toISOString() })
      .eq('table_name', table)

    // Log to history
    await supabase.from('change_history').insert({
      table_name:  table,
      action:      'sync',
      record_name: `Synced from Google Sheets`,
      changes:     { count: result.count },
      changed_by:  user?.email,
    })

    return res.status(200).json({ success: true, count: result.count, unmatched: result.unmatched, skippedIds: result.skippedIds })
  } catch (error: any) {
    console.error('Sheets sync error:', error)
    return res.status(500).json({ error: error.message ?? 'Sync failed' })
  }
}
