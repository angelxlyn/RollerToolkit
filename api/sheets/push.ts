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

async function clearAndWrite(sheets: any, sheetId: string, range: string, values: any[][]) {
  await sheets.spreadsheets.values.clear({ spreadsheetId: sheetId, range })
  await sheets.spreadsheets.values.update({
    spreadsheetId: sheetId,
    range,
    valueInputOption: 'RAW',
    requestBody: { values },
  })
}

// ── Push miners ───────────────────────────────
async function pushMiners(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  let allData: any[] = []
  let page = 0
  const limit = 1000
  let hasMore = true

  while (hasMore) {
    const from = page * limit
    const to = from + limit - 1
    const { data, error } = await supabase
      .from('miners')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(from, to)

    if (error) throw error

    if (data && data.length > 0) {
      allData = [...allData, ...data]
      if (data.length < limit) {
        hasMore = false
      } else {
        page++
      }
    } else {
      hasMore = false
    }
  }

  const header = [
    'Miner', 'Image ID', 'Cell', 'Description', 'Tags', 'Sellable', 'Set',
    'Common Power', 'Common Bonus', 'Common Market ID',
    'Uncommon Power', 'Uncommon Bonus', 'Uncommon Market ID',
    'Rare Power', 'Rare Bonus', 'Rare Market ID',
    'Epic Power', 'Epic Bonus', 'Epic Market ID',
    'Legendary Power', 'Legendary Bonus', 'Legendary Market ID',
    'Unreal Power', 'Unreal Bonus', 'Unreal Market ID',
    'Legacy Power', 'Legacy Bonus', 'Legacy Market ID',
  ]

  const rows = allData.map((m: any) => [
    m.name, m.id, m.cell, m.description,
    (m.tags ?? []).join(', '), m.sellable ? 'TRUE' : 'FALSE', m.set_id ?? '',
    m.common_power ?? '', m.common_bonus ?? '', m.common_market_id ?? '',
    m.uncommon_power ?? '', m.uncommon_bonus ?? '', m.uncommon_market_id ?? '',
    m.rare_power ?? '', m.rare_bonus ?? '', m.rare_market_id ?? '',
    m.epic_power ?? '', m.epic_bonus ?? '', m.epic_market_id ?? '',
    m.legendary_power ?? '', m.legendary_bonus ?? '', m.legendary_market_id ?? '',
    m.unreal_power ?? '', m.unreal_bonus ?? '', m.unreal_market_id ?? '',
    m.legacy_power ?? '', m.legacy_bonus ?? '', m.legacy_market_id ?? '',
  ])

  await clearAndWrite(sheets, sheetId, `${sheetTitle}!A:AB`, [header, ...rows])
  return { count: rows.length }
}

// ── Push racks ────────────────────────────────
async function pushRacks(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  let allData: any[] = []
  let page = 0
  const limit = 1000
  let hasMore = true

  while (hasMore) {
    const from = page * limit
    const to = from + limit - 1
    const { data, error } = await supabase
      .from('racks')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(from, to)

    if (error) throw error

    if (data && data.length > 0) {
      allData = [...allData, ...data]
      if (data.length < limit) {
        hasMore = false
      } else {
        page++
      }
    } else {
      hasMore = false
    }
  }

  // RollerCoin's format
  // bonus shown as in the game, in % (50 in the database = 0.5)
  // same columns and order as the racks sheet
  const header = ['rack_id', 'name', 'cells', 'bonus', 'set_id']
  const rows = allData.map((r: any) => [r.id, r.name, r.cells ?? 8, (r.bonus ?? 0) / 100, r.set_id ?? ''])
  await clearAndWrite(sheets, sheetId, `${sheetTitle}!A:F`, [header, ...rows])
  return { count: rows.length }
}

// ── Push sets ─────────────────────────────────
// percent_power shown as in the game, in % (500 in the database = 5); bonus_power in Gh/s
const SET_COLUMNS = ['set_id', 'name', 'level', 'condition_type', 'condition_amount', 'bonus_power', 'percent_power']
async function pushSets(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  let allData: any[] = []
  let page = 0
  const limit = 1000
  let hasMore = true

  while (hasMore) {
    const from = page * limit
    const to = from + limit - 1
    const { data, error } = await supabase
      .from('sets')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .range(from, to)

    if (error) throw error

    if (data && data.length > 0) {
      allData = [...allData, ...data]
      if (data.length < limit) {
        hasMore = false
      } else {
        page++
      }
    } else {
      hasMore = false
    }
  }

  // RollerCoin's format, one row per set level
  const header = SET_COLUMNS
  const rows = allData.flatMap((s: any) => (s.levels ?? []).map((l: any) => [
    s.id, s.name, l.level, l.condition_type ?? 'unique_miner', l.condition_amount ?? '',
    l.bonus_power ?? 0, (l.percent_power ?? 0) / 100,
  ]))

  await clearAndWrite(sheets, sheetId, `${sheetTitle}!A:M`, [header, ...rows])
  return { count: rows.length }
}

// ── Push block_rewards ─────────────────────────
async function pushBlockRewards(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const { data, error } = await supabase
    .from('block_rewards')
    .select('*')
    .order('league_order')
  if (error) throw error

  const header = ['', 'RLT', 'RST', 'BTC', 'LTC', 'BNB', 'POL', 'XRP', 'DOGE', 'ETH', 'TRX', 'SOL', 'ALGO', 'HMT', 'USDT']
  const rows = (data ?? []).map((b: any) => [
    b.league,
    b.rlt ?? '', b.rst ?? '', b.btc ?? '', b.ltc ?? '', b.bnb ?? '', b.pol ?? '', b.xrp ?? '', b.doge ?? '', b.eth ?? '', b.trx ?? '', b.sol ?? '', b.algo ?? '', b.hmt ?? '', b.usdt ?? '',
  ])

  await clearAndWrite(sheets, sheetId, `${sheetTitle}!A:O`, [header, ...rows])
  return { count: rows.length }
}

// ── Push block_times ───────────────────────────
async function pushBlockTimes(supabase: any, sheets: any, sheetId: string, sheetTitle: string) {
  const { data, error } = await supabase
    .from('block_times')
    .select('*')
    .order('league_order')
  if (error) throw error

  const header = ['', 'RLT', 'RST', 'BTC', 'LTC', 'BNB', 'POL', 'XRP', 'DOGE', 'ETH', 'TRX', 'SOL', 'ALGO', 'HMT', 'USDT']
  const rows = (data ?? []).map((b: any) => [
    b.league,
    b.rlt ?? '', b.rst ?? '', b.btc ?? '', b.ltc ?? '', b.bnb ?? '', b.pol ?? '', b.xrp ?? '', b.doge ?? '', b.eth ?? '', b.trx ?? '', b.sol ?? '', b.algo ?? '', b.hmt ?? '', b.usdt ?? '',
  ])

  await clearAndWrite(sheets, sheetId, `${sheetTitle}!A:O`, [header, ...rows])
  return { count: rows.length }
}

// ── Main handler ──────────────────────────────
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const { table } = req.body
  if (!table) return res.status(400).json({ error: 'table is required' })

  try {
    const { supabase, user } = await getAdminSupabaseClient(req)
    const auth = getAuth()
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
      case 'miners': result = await pushMiners(supabase, sheets, sheetId, sheetTitle); break
      case 'racks': result = await pushRacks(supabase, sheets, sheetId, sheetTitle); break
      case 'sets': result = await pushSets(supabase, sheets, sheetId, sheetTitle); break
      case 'block_rewards': result = await pushBlockRewards(supabase, sheets, sheetId, sheetTitle); break
      case 'block_times': result = await pushBlockTimes(supabase, sheets, sheetId, sheetTitle); break
      default: return res.status(400).json({ error: `Unknown table: ${table}` })
    }

    // Log to history
    await supabase.from('change_history').insert({
      table_name: table,
      action: 'push',
      record_name: `Pushed to Google Sheets`,
      changes: { count: result.count },
      changed_by: user?.email,
    })

    return res.status(200).json({ success: true, count: result.count })
  } catch (error: any) {
    console.error('Sheets push error:', error)
    return res.status(500).json({ error: error.message ?? 'Push failed' })
  }
}
