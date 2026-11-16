import type { VercelRequest, VercelResponse } from '@vercel/node'
import { google } from 'googleapis'
import { getAdminSupabaseClient } from './supabaseClient.js'

function getAuth() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON not configured')
  const credentials = JSON.parse(raw)
  return new google.auth.GoogleAuth({
    credentials,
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
async function syncMiners(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:AB`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0]
  const data   = rows.slice(1)

  // Fetch valid set IDs to safeguard against foreign key violations
  const { data: setRows } = await supabase.from('sets').select('id')
  const validSetIds = new Set((setRows ?? []).map((s: any) => s.id))

  const upserts = data.filter(r => r[0]).map(row => {
    const get = (col: string) => {
      const idx = header.findIndex(h => h.trim().toLowerCase() === col.toLowerCase())
      return idx >= 0 ? (row[idx] ?? '').trim() : ''
    }
    const getNum = (col: string) => {
      const v = get(col)
      return v === '' ? null : parseFloat(v.replace(/,/g, ''))
    }
    const getInt = (col: string) => {
      const v = getNum(col)
      return v === null ? null : Math.round(v)
    }

    let parsedSetId = get('Set') ? get('Set').toLowerCase().replace(/[^a-z0-9]+/g, '_') : null
    if (parsedSetId === 'asgardian' && !validSetIds.has('asgardian') && validSetIds.has('asguardian')) {
      parsedSetId = 'asguardian'
    }
    if (parsedSetId && !validSetIds.has(parsedSetId)) {
      parsedSetId = null
    }

    return {
      id:       get('Image ID') || get('image id'),
      name:     get('Miner'),
      cell:     parseInt(get('Cell') || '1') || 1,
      description: get('Description'),
      tags:     get('Tags') ? get('Tags').split(',').map((t: string) => t.trim()).filter(Boolean) : [],
      sellable: get('Sellable').toLowerCase() !== 'false',
      set_id:   parsedSetId,

      common_power:     getInt('Common Power'),
      common_bonus:     getNum('Common Bonus'),
      common_market_id: get('Common Market ID') || null,

      uncommon_power:     getInt('Uncommon Power'),
      uncommon_bonus:     getNum('Uncommon Bonus'),
      uncommon_market_id: get('Uncommon Market ID') || null,

      rare_power:     getInt('Rare Power'),
      rare_bonus:     getNum('Rare Bonus'),
      rare_market_id: get('Rare Market ID') || null,

      epic_power:     getInt('Epic Power'),
      epic_bonus:     getNum('Epic Bonus'),
      epic_market_id: get('Epic Market ID') || null,

      legendary_power:     getInt('Legendary Power'),
      legendary_bonus:     getNum('Legendary Bonus'),
      legendary_market_id: get('Legendary Market ID') || null,

      unreal_power:     getInt('Unreal Power'),
      unreal_bonus:     getNum('Unreal Bonus'),
      unreal_market_id: get('Unreal Market ID') || null,

      legacy_power:     getInt('Legacy Power'),
      legacy_bonus:     getNum('Legacy Bonus'),
      legacy_market_id: get('Legacy Market ID') || null,

      updated_at: new Date().toISOString(),
    }
  })

  // Deduplicate upserts by id to avoid ON CONFLICT duplicate row error
  const uniqueUpsertsMap = new Map<string, any>()
  for (const item of upserts) {
    if (item.id) {
      uniqueUpsertsMap.set(item.id, item)
    }
  }
  const uniqueUpserts = Array.from(uniqueUpsertsMap.values())

  const { error } = await supabase.from('miners').upsert(uniqueUpserts, { onConflict: 'id' })
  if (error) throw new Error(`Miners upsert failed: ${error.message}`)
  return { count: uniqueUpserts.length }
}

// ── Sync racks ────────────────────────────────
// Racks sheet: rack_id | name | cells | bonus | set_id  (optional: date)
// The sheet shows the bonus as in the game (0.5 = 0.5%); the database keeps RollerCoin's x100 (50).
async function syncRacks(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${sheetTitle}!A:F`,
  })
  const rows: string[][] = res.data.values ?? []
  if (rows.length < 2) return { count: 0 }

  const header = rows[0].map(h => h.trim().toLowerCase())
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

  const leagues = [
    'BRONZE I', 'BRONZE II', 'BRONZE III', 'SILVER I', 'SILVER II', 'SILVER III',
    'GOLD I', 'GOLD II', 'GOLD III', 'PLATINUM I', 'PLATINUM II', 'PLATINUM III',
    'DIAMOND I', 'DIAMOND II', 'DIAMOND III'
  ]

  const upserts = data.filter(r => r[0]).map(row => {
    const league = row[0].trim().toUpperCase()
    const league_order = leagues.indexOf(league) + 1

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

  const leagues = [
    'BRONZE I', 'BRONZE II', 'BRONZE III', 'SILVER I', 'SILVER II', 'SILVER III',
    'GOLD I', 'GOLD II', 'GOLD III', 'PLATINUM I', 'PLATINUM II', 'PLATINUM III',
    'DIAMOND I', 'DIAMOND II', 'DIAMOND III'
  ]

  const upserts = data.filter(r => r[0]).map(row => {
    const league = row[0].trim().toUpperCase()
    const league_order = leagues.indexOf(league) + 1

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

    let result = { count: 0 }

    switch (table) {
      case 'miners':        result = await syncMiners(supabase, sheets, sheetId, sheetTitle); break
      case 'racks':         result = await syncRacks(supabase, sheets, sheetId, sheetTitle);  break
      case 'sets':          result = await syncSets(supabase, sheets, sheetId, sheetTitle);   break
      case 'block_rewards': result = await syncBlockRewards(supabase, sheets, sheetId, sheetTitle); break
      case 'block_times':   result = await syncBlockTimes(supabase, sheets, sheetId, sheetTitle); break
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

    return res.status(200).json({ success: true, count: result.count })
  } catch (error: any) {
    console.error('Sheets sync error:', error)
    return res.status(500).json({ error: error.message ?? 'Sync failed' })
  }
}
