// RollerCoin's live league stats (league-power-distribution-info), as pasted by a user or uploaded by an admin.
import type { CurrencyKey } from '../types'

/** RollerCoin currency code → our key, and how many of its smallest unit make one coin */
export const LIVE_CODES: Record<string, { key: CurrencyKey; scale: number }> = {
  RLT: { key: 'rlt', scale: 1e6 }, RST: { key: 'rst', scale: 1e6 }, HMT: { key: 'hmt', scale: 1e6 },
  SAT: { key: 'btc', scale: 1e10 }, LTC_SMALL: { key: 'ltc', scale: 1e8 }, BNB_SMALL: { key: 'bnb', scale: 1e10 },
  MATIC_SMALL: { key: 'pol', scale: 1e10 }, XRP_SMALL: { key: 'xrp', scale: 1e6 }, DOGE_SMALL: { key: 'doge', scale: 1e4 },
  ETH_SMALL: { key: 'eth', scale: 1e10 }, TRX_SMALL: { key: 'trx', scale: 1e10 }, SOL_SMALL: { key: 'sol', scale: 1e9 },
  ALGO_SMALL: { key: 'algo', scale: 1e6 }, USDT_SMALL: { key: 'usdt', scale: 1e6 },
}

export const LEAGUE_NAMES = [
  'BRONZE I', 'BRONZE II', 'BRONZE III', 'SILVER I', 'SILVER II', 'SILVER III', 'GOLD I', 'GOLD II', 'GOLD III',
  'PLATINUM I', 'PLATINUM II', 'PLATINUM III', 'DIAMOND I', 'DIAMOND II', 'DIAMOND III', 'TITAN I', 'TITAN II', 'TITAN III',
  'EMERALD I', 'EMERALD II', 'EMERALD III', 'LEGEND',
]

export interface LiveCurrency {
  networkPowerGh: number  // the league's current network power, Gh/s (0 = nobody mines it now)
  perBlock: number        // reward per block, whole coins
  blockTimeSec?: number   // the last block's length
  code: string            // RollerCoin's currency code
}
export type LiveCurrencies = Partial<Record<CurrencyKey, LiveCurrency>>

/** The currency rows inside one RollerCoin response (league or user power distribution) */
export function rowsOf(json: any): any[] {
  const d = json?.data ?? json
  return Array.isArray(d) ? d : Array.isArray(d?.power_distribution) ? d.power_distribution : []
}

export function liveCurrencies(rows: any[]): LiveCurrencies {
  const out: LiveCurrencies = {}
  for (const row of rows) {
    const code = String(row?.currency ?? '')
    const known = LIVE_CODES[code]
    const power = Number(row?.total_power ?? row?.total_block_power)
    const payout = Number(row?.block_payout)
    // 0 power is real: nobody in the league mines that coin right now (Legend is often all zeros)
    if (!known || !Number.isFinite(power) || power < 0 || !Number.isFinite(payout)) continue
    const seconds = Number(row?.last_block_duration)
    out[known.key] = { networkPowerGh: power, perBlock: payout / known.scale, code, ...(seconds > 0 ? { blockTimeSec: seconds } : {}) }
  }
  return out
}

export interface AllLeaguesPaste {
  capturedAt: string
  leagues: Record<string, LiveCurrencies>
  missing: string[]   // leagues the paste had no usable stats for
}

/** The all-leagues JSON the RollerCoin console script copies: { capturedAt, leagues: { "BRONZE I": response, … } } */
export function parseAllLeagues(text: string): AllLeaguesPaste | null {
  let json: any
  try { json = JSON.parse(text.trim()) } catch { return null }
  if (!json || typeof json.leagues !== 'object') return null
  const captured = new Date(json.capturedAt)
  const leagues: Record<string, LiveCurrencies> = {}
  for (const [name, response] of Object.entries(json.leagues)) {
    const league = name.trim().toUpperCase().replace(/\s+/g, ' ')
    if (!LEAGUE_NAMES.includes(league)) continue
    const currencies = liveCurrencies(rowsOf(response))
    if (Object.keys(currencies).length) leagues[league] = currencies
  }
  return {
    capturedAt: Number.isNaN(captured.getTime()) ? new Date().toISOString() : captured.toISOString(),
    leagues,
    missing: LEAGUE_NAMES.filter(l => !leagues[l]),
  }
}
