import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { google } from 'googleapis'
import { getAdminSupabaseClient } from './_supabaseClient.js'
import { sheetToMiners, sheetToRecipes, findTab } from './_miners.js'
import { syncHamsters } from './_hamsters.js'

const LEAGUE_ORDER = [
  'BRONZE I', 'BRONZE II', 'BRONZE III', 'SILVER I', 'SILVER II', 'SILVER III',
  'GOLD I', 'GOLD II', 'GOLD III', 'PLATINUM I', 'PLATINUM II', 'PLATINUM III',
  'DIAMOND I', 'DIAMOND II', 'DIAMOND III', 'TITAN I', 'TITAN II', 'TITAN III',
  'EMERALD I', 'EMERALD II', 'EMERALD III', 'LEGEND',
]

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

async function getSheetId(supabase: any, tableName: string): Promise<string> {
  const { data, error } = await supabase
    .from('sheets_config')
    .select('sheet_id')
    .eq('table_name', tableName)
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
// Its own spreadsheet; the "recipes" tab (or the first tab). Updates only each miner's recipes.
async function syncMerges(supabase: any, sheets: any, sheetId: string) {
  const tab = await findTab(sheets, sheetId, ['recipes', 'merges', 'merge_recipes'])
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

// ── Sync block_rewards ──────────────────────────
async function syncBlockRewards(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:O`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0]
  const data   = rows.slice(1)

  const upserts = data.filter(r => r[0]).map(row => {
    const league = row[0].trim().toUpperCase()
    const league_order = LEAGUE_ORDER.indexOf(league) + 1

    const getNum = (col: string) => {
      const idx = header.findIndex(h => h.trim().toUpperCase() === col.toUpperCase())
      if (idx < 0) return null
      const v = (row[idx] ?? '').trim()
      return v === '' ? null : parseFloat(v.replace(/,/g, ''))
    }

    return {
      league,
      league_order: league_order > 0 ? league_order : 99,
      rlt:  getNum('RLT'),
      rst:  getNum('RST'),
      btc:  getNum('BTC'),
      ltc:  getNum('LTC'),
      bnb:  getNum('BNB'),
      pol:  getNum('POL'),
      xrp:  getNum('XRP'),
      doge: getNum('DOGE'),
      eth:  getNum('ETH'),
      trx:  getNum('TRX'),
      sol:  getNum('SOL'),
      algo: getNum('ALGO'),
      hmt:  getNum('HMT'),
      usdt: getNum('USDT'),
    }
  })

  // Deduplicate upserts by league to avoid ON CONFLICT duplicate row error
  const uniqueUpsertsMap = new Map<string, any>()
  for (const item of upserts) {
    if (item.league) {
      uniqueUpsertsMap.set(item.league, item)
    }
  }
  const uniqueUpserts = Array.from(uniqueUpsertsMap.values())

  const { error } = await supabase.from('block_rewards').upsert(uniqueUpserts, { onConflict: 'league' })
  if (error) throw new Error(`Block rewards upsert failed: ${error.message}`)
  return { count: uniqueUpserts.length }
}

// ── Sync block_times ────────────────────────────
async function syncBlockTimes(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:O`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0]
  const data   = rows.slice(1)

  const upserts = data.filter(r => r[0]).map(row => {
    const league = row[0].trim().toUpperCase()
    const league_order = LEAGUE_ORDER.indexOf(league) + 1

    const getInt = (col: string) => {
      const idx = header.findIndex(h => h.trim().toUpperCase() === col.toUpperCase())
      if (idx < 0) return null
      const v = (row[idx] ?? '').trim()
      return v === '' ? null : Math.round(parseFloat(v.replace(/,/g, '')))
    }

    return {
      league,
      league_order: league_order > 0 ? league_order : 99,
      rlt:  getInt('RLT'),
      rst:  getInt('RST'),
      btc:  getInt('BTC'),
      ltc:  getInt('LTC'),
      bnb:  getInt('BNB'),
      pol:  getInt('POL'),
      xrp:  getInt('XRP'),
      doge: getInt('DOGE'),
      eth:  getInt('ETH'),
      trx:  getInt('TRX'),
      sol:  getInt('SOL'),
      algo: getInt('ALGO'),
      hmt:  getInt('HMT'),
      usdt: getInt('USDT'),
    }
  })

  // Deduplicate upserts by league to avoid ON CONFLICT duplicate row error
  const uniqueUpsertsMap = new Map<string, any>()
  for (const item of upserts) {
    if (item.league) {
      uniqueUpsertsMap.set(item.league, item)
    }
  }
  const uniqueUpserts = Array.from(uniqueUpsertsMap.values())

  const { error } = await supabase.from('block_times').upsert(uniqueUpserts, { onConflict: 'league' })
  if (error) throw new Error(`Block times upsert failed: ${error.message}`)
  return { count: uniqueUpserts.length }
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

    const sheetTitle = await getBestSheetTitle(sheets, sheetId, candidates)

    let result: { count: number; unmatched?: number; skippedIds?: string[] } = { count: 0 }

    switch (table) {
      case 'miners':        result = await syncMiners(supabase, sheets, sheetId); break
      case 'merges':        result = await syncMerges(supabase, sheets, sheetId); break
      case 'racks':         result = await syncRacks(supabase, sheets, sheetId, sheetTitle);  break
      case 'sets':          result = await syncSets(supabase, sheets, sheetId, sheetTitle);   break
      case 'block_rewards': result = await syncBlockRewards(supabase, sheets, sheetId, sheetTitle); break
      case 'block_times':   result = await syncBlockTimes(supabase, sheets, sheetId, sheetTitle); break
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
