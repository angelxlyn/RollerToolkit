import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { randomUUID } from 'node:crypto'
import { google } from 'googleapis'
import { CURRENCIES, getLeagueData, LEAGUE_IDS } from './_leagueData.js'
import { mapLimit } from './_rollercoin.js'
import { createServiceSupabase } from './_supabase.js'

const BLOCK_METRICS = ['block_reward', 'duration'] as const
type RewardChange = { league: string; currency: string; previous: number; next: number }
const BLOCK_COLUMNS = ['RLT', 'RST', 'BTC', 'LTC', 'BNB', 'POL', 'XRP', 'DOGE', 'ETH', 'TRX', 'SOL', 'ALGO', 'HMT', 'USDT']

async function pushBlockTableToSheet(
  supabase: ReturnType<typeof createServiceSupabase>,
  sheets: ReturnType<typeof google.sheets>,
  table: 'block_rewards' | 'block_times',
  rows: Record<string, unknown>[],
) {
  const { data: config, error: configError } = await supabase
    .from('sheets_config')
    .select('sheet_id')
    .eq('table_name', table)
    .maybeSingle()
  if (configError) throw new Error(`Could not read the ${table} Google Sheets configuration: ${configError.message}`)
  if (!config?.sheet_id) throw new Error(`No Google Sheet is configured for ${table}.`)

  const { data: spreadsheet, error: spreadsheetError } = await sheets.spreadsheets.get({ spreadsheetId: config.sheet_id })
    .then(result => ({ data: result.data, error: null }))
    .catch(error => ({ data: null, error }))
  if (spreadsheetError) throw new Error(`Could not open the ${table} spreadsheet: ${spreadsheetError.message ?? spreadsheetError}`)
  const tabs = spreadsheet?.sheets ?? []
  if (tabs.length === 0) throw new Error(`The ${table} spreadsheet has no tabs.`)

  const candidates = table === 'block_rewards'
    ? ['sheet1', 'sheet 1', 'block rewards', 'rewards', 'block_rewards']
    : ['sheet1', 'sheet 1', 'block times', 'times', 'block_times']
  const tab = tabs.find(sheet => candidates.includes((sheet.properties?.title ?? '').trim().toLowerCase()))
    ?.properties?.title ?? tabs[0].properties?.title
  if (!tab) throw new Error(`Could not determine the tab name for ${table}.`)

  const values = [
    ['', ...BLOCK_COLUMNS],
    ...rows.map(row => [
      row.league,
      ...BLOCK_COLUMNS.map(column => row[column.toLowerCase()] ?? ''),
    ]),
  ]
  const range = `'${tab.replace(/'/g, "''")}'!A:O`
  await sheets.spreadsheets.values.clear({ spreadsheetId: config.sheet_id, range })
  await sheets.spreadsheets.values.update({
    spreadsheetId: config.sheet_id,
    range,
    valueInputOption: 'RAW',
    requestBody: { values },
  })
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('CRON_SECRET is not configured for the daily league sync')
    return res.status(500).json({ error: 'Daily league sync is not configured.' })
  }
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: 'Unauthorized' })
  }

  try {
    const supabase = createServiceSupabase()
    const now = new Date()
    const utcDayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString()
    const { data: existingRun, error: existingRunError } = await supabase
      .from('change_history')
      .select('id, created_at')
      .eq('table_name', 'block_rewards')
      .eq('action', 'daily_sync')
      .eq('record_id', 'all_leagues')
      .gte('created_at', utcDayStart)
      .limit(1)
      .maybeSingle()
    if (existingRunError) throw new Error(`Could not check the previous daily sync: ${existingRunError.message}`)
    if (existingRun) return res.status(200).json({ skipped: true, reason: 'Already synced today', syncedAt: existingRun.created_at })

    const [previousRewards, previousTimes] = await Promise.all([
      supabase.from('block_rewards').select('*'),
      supabase.from('block_times').select('*'),
    ])
    if (previousRewards.error) throw new Error(`Could not read block_rewards: ${previousRewards.error.message}`)
    if (previousTimes.error) throw new Error(`Could not read block_times: ${previousTimes.error.message}`)

    const previousRewardsByLeague = new Map((previousRewards.data ?? []).map(row => [row.league, row]))
    const previousTimesByLeague = new Map((previousTimes.data ?? []).map(row => [row.league, row]))
    const leagues = Object.keys(LEAGUE_IDS)
    const fetchResults = await mapLimit(leagues, 1, async league => {
      let bestResult: Awaited<ReturnType<typeof getLeagueData>> | null = null
      let lastError = ''
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const result = await getLeagueData(league, BLOCK_METRICS)
          if (Object.keys(result.currencies).length === 0) {
            throw new Error('RollerCoin returned no block stats.')
          }
          if (!bestResult
            || result.requestErrors.length < bestResult.requestErrors.length
            || (result.requestErrors.length === bestResult.requestErrors.length
              && Object.keys(result.currencies).length > Object.keys(bestResult.currencies).length)) {
            bestResult = result
          }
          if (result.requestErrors.length === 0) break
          lastError = result.requestErrors.join('; ')
        } catch (error) {
          lastError = error instanceof Error ? error.message : 'Unknown RollerCoin error'
        }
      }
      if (bestResult) return { league, ...bestResult }
      return { league, error: lastError || 'No block stats were returned.' }
    })
    const stats = fetchResults.flatMap(result => ('currencies' in result ? [result] : []))
    const failedLeagues = fetchResults.flatMap(result => {
      if ('error' in result) return [{ league: result.league, error: result.error }]
      if (result.requestErrors.length > 0) return [{ league: result.league, error: result.requestErrors.join('; ') }]
      return []
    })

    const updatedAt = new Date().toISOString()
    const rewardChanges: RewardChange[] = []
    const rewardRows: Record<string, unknown>[] = []
    const timeRows: Record<string, unknown>[] = []

    for (const [leagueIndex, result] of stats.entries()) {
      const oldRewards = previousRewardsByLeague.get(result.league)
      const oldTimes = previousTimesByLeague.get(result.league)
      const rewardRow: Record<string, unknown> = {
        id: oldRewards?.id ?? randomUUID(),
        league: result.league,
        league_order: leagueIndex + 1,
        created_at: oldRewards?.created_at ?? updatedAt,
        updated_at: updatedAt,
      }
      const timeRow: Record<string, unknown> = {
        id: oldTimes?.id ?? randomUUID(),
        league: result.league,
        league_order: leagueIndex + 1,
        created_at: oldTimes?.created_at ?? updatedAt,
        updated_at: updatedAt,
      }

      for (const currency of CURRENCIES) {
        const previousReward = oldRewards?.[currency.key]
        const previousTime = oldTimes?.[currency.key]
        rewardRow[currency.key] = previousReward ?? null
        timeRow[currency.key] = previousTime ?? null

        const stat = result.currencies[currency.key]
        if (stat?.perBlock == null || stat.blockTimeSec == null) continue

        rewardRow[currency.key] = stat.perBlock
        timeRow[currency.key] = stat.blockTimeSec
        if (previousReward != null && Number(previousReward) !== stat.perBlock) {
          rewardChanges.push({
            league: result.league,
            currency: currency.key,
            previous: Number(previousReward),
            next: stat.perBlock,
          })
        }
      }
      rewardRows.push(rewardRow)
      timeRows.push(timeRow)
    }

    if (rewardRows.length > 0) {
      const [rewardsWrite, timesWrite] = await Promise.all([
        supabase.from('block_rewards').upsert(rewardRows, { onConflict: 'league' }),
        supabase.from('block_times').upsert(timeRows, { onConflict: 'league' }),
      ])
      if (rewardsWrite.error) throw new Error(`Could not update block_rewards: ${rewardsWrite.error.message}`)
      if (timesWrite.error) throw new Error(`Could not update block_times: ${timesWrite.error.message}`)
    }

    const sheetPushErrors: string[] = []
    if (failedLeagues.length === 0 && rewardRows.length === leagues.length) try {
      const rawCredentials = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
      if (!rawCredentials) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not configured.')
      const credentials = JSON.parse(rawCredentials)
      // the service account's own login (the credentials option of GoogleAuth is deprecated)
      const auth = new google.auth.JWT({
        email: credentials.client_email,
        key: credentials.private_key,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
      })
      const sheets = google.sheets({ version: 'v4', auth })
      const results = await Promise.allSettled([
        pushBlockTableToSheet(supabase, sheets, 'block_rewards', rewardRows),
        pushBlockTableToSheet(supabase, sheets, 'block_times', timeRows),
      ])
      for (const [index, result] of results.entries()) {
        if (result.status === 'rejected') {
          const table = index === 0 ? 'block_rewards' : 'block_times'
          const message = result.reason instanceof Error ? result.reason.message : String(result.reason)
          sheetPushErrors.push(`${table}: ${message}`)
        }
      }
    } catch (error) {
      sheetPushErrors.push(error instanceof Error ? error.message : String(error))
    }
    if (sheetPushErrors.length > 0) console.error('Daily block settings Google Sheets push failed:', sheetPushErrors)

    const { error: historyError } = await supabase.from('change_history').insert({
      table_name: 'block_rewards',
      action: failedLeagues.length > 0 || rewardRows.length !== leagues.length ? 'daily_sync_partial' : 'daily_sync',
      record_id: 'all_leagues',
      record_name: 'Daily RollerCoin update',
      changed_by: 'RollerToolkit',
      changes: { reward_changes: rewardChanges, sheet_push_errors: sheetPushErrors, failed_leagues: failedLeagues },
    })
    if (historyError) throw new Error(`Could not save the reward-change report: ${historyError.message}`)

    return res.status(200).json({
      syncedAt: updatedAt,
      leaguesUpdated: rewardRows.length,
      failedLeagues,
      rewardChanges: rewardChanges.length,
      sheetPushErrors,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown sync error'
    console.error('Daily league sync failed:', message)
    return res.status(502).json({ error: message })
  }
}
