import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { createServiceSupabase } from './_supabase.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  try {
    const supabase = createServiceSupabase()
    const { data, error } = await supabase
      .from('change_history')
      .select('id, created_at, action, changes')
      .eq('table_name', 'block_rewards')
      // live reports only: the old daily sync wrote part-day averages, so its reports showed changes that weren't real
      .eq('action', 'live_upload')
      .eq('record_id', 'all_leagues')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw new Error(`Could not read the latest block reward report: ${error.message}`)
    const changes = Array.isArray(data?.changes?.reward_changes) ? data.changes.reward_changes : []
    // this report is public: say which sheet or league failed, never the raw error (it can name accounts or sheet ids)
    const SHEET_NAMES: Record<string, string> = { block_rewards: 'Block rewards', block_times: 'Block times' }
    const sheetPushErrors = Array.isArray(data?.changes?.sheet_push_errors)
      ? [...new Set((data.changes.sheet_push_errors as unknown[]).map(e => SHEET_NAMES[String(e).split(':')[0].trim()] ?? 'Google Sheets'))]
      : []
    const failedLeagues = Array.isArray(data?.changes?.failed_leagues)
      ? (data.changes.failed_leagues as { league?: unknown }[]).map(f => ({ league: String(f?.league ?? ''), error: '' })).filter(f => f.league)
      : []
    return res.status(200).json({
      update: data ? {
        id: data.id, syncedAt: data.created_at, source: data.action === 'live_upload' ? 'live' : 'daily',
        changes, sheetPushErrors, failedLeagues,
      } : null,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown lookup error'
    console.error('Block reward report lookup failed:', message)
    return res.status(500).json({ error: 'Could not load the latest block reward report.' })
  }
}
