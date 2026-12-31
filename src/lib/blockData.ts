// Block rewards and block times: one row per league and currency in the "league_currency_data" table. The site still
// works with a row per league and a column per currency (BlockRewardRow / BlockTimeRow), built here.
import { supabase } from './supabase'
import { adminMutate } from './adminApi'
import { queryTimeout } from './query'
import type { BlockRewardRow, BlockTimeRow } from '../types'

export type BlockKind = 'rewards' | 'times'
const COLUMN: Record<BlockKind, 'block_reward' | 'block_time_seconds'> = { rewards: 'block_reward', times: 'block_time_seconds' }

interface LeagueRow { id: string; name: string; sort_order: number }
interface DataRow { league_id: string; currency_id: string; block_reward: number | string | null; block_time_seconds: number | string | null; updated_at: string }

const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

/** every league (in order) with its block rewards and block times, a column per currency */
export async function loadBlockRows(): Promise<{ rewards: BlockRewardRow[]; times: BlockTimeRow[] }> {
  const [leaguesRes, dataRes] = await Promise.all([
    supabase.from('leagues').select('id, name, sort_order').order('sort_order', { ascending: true }).abortSignal(queryTimeout()),
    supabase.from('league_currency_data').select('league_id, currency_id, block_reward, block_time_seconds, updated_at').abortSignal(queryTimeout()),
  ])
  if (leaguesRes.error) throw leaguesRes.error
  if (dataRes.error) throw dataRes.error
  const byLeague = new Map<string, DataRow[]>()
  for (const d of (dataRes.data ?? []) as DataRow[]) byLeague.set(d.league_id, [...(byLeague.get(d.league_id) ?? []), d])
  const rewards: BlockRewardRow[] = [], times: BlockTimeRow[] = []
  for (const l of (leaguesRes.data ?? []) as LeagueRow[]) {
    const rows = byLeague.get(l.id) ?? []
    const updated = rows.reduce((a, d) => (d.updated_at > a ? d.updated_at : a), '')
    const base = { id: l.id, league: l.name, league_order: l.sort_order, updated_at: updated }
    rewards.push({ ...base, ...Object.fromEntries(rows.map(d => [d.currency_id, num(d.block_reward)])) } as unknown as BlockRewardRow)
    times.push({ ...base, ...Object.fromEntries(rows.map(d => [d.currency_id, num(d.block_time_seconds)])) } as unknown as BlockTimeRow)
  }
  return { rewards, times }
}

/** save block rewards or times (admin only): league name → currency → value (null clears it); others keep theirs */
export async function saveBlockValues(kind: BlockKind, byLeague: Record<string, Record<string, number | null>>, nowIso = new Date().toISOString()) {
  const { data, error } = await supabase.from('leagues').select('id, name')
  if (error) throw error
  const idOf = new Map((data ?? []).map((l: { id: string; name: string }) => [l.name.toUpperCase(), l.id]))
  const rows = Object.entries(byLeague).flatMap(([league, values]) => {
    const leagueId = idOf.get(league.toUpperCase())
    if (!leagueId) return []
    return Object.entries(values).map(([currency, v]) => ({
      league_id: leagueId, currency_id: currency, [COLUMN[kind]]: v === null || !Number.isFinite(v) ? null : v, updated_at: nowIso,
    }))
  })
  if (rows.length) await adminMutate('upsert', 'league_currency_data', rows, { onConflict: 'league_id,currency_id' })
}
