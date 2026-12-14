import { mapLimit, rcGet } from './_rollercoin.js'

export const LEAGUE_IDS: Record<string, string> = {
  'BRONZE I': '6a846d84d4be9e1aa9a15591', 'BRONZE II': '6a846d84d4be9e1aa9a15592', 'BRONZE III': '6a846d84d4be9e1aa9a15593',
  'SILVER I': '6a846d84d4be9e1aa9a15594', 'SILVER II': '6a846d84d4be9e1aa9a15595', 'SILVER III': '6a846d84d4be9e1aa9a15596',
  'GOLD I': '6a846d84d4be9e1aa9a15597', 'GOLD II': '6a846d84d4be9e1aa9a15598', 'GOLD III': '6a846d84d4be9e1aa9a15599',
  'PLATINUM I': '6a846d84d4be9e1aa9a1559a', 'PLATINUM II': '6a846d84d4be9e1aa9a1559b', 'PLATINUM III': '6a846d84d4be9e1aa9a1559c',
  'DIAMOND I': '6a846d84d4be9e1aa9a1559d', 'DIAMOND II': '6a846d84d4be9e1aa9a1559e', 'DIAMOND III': '6a846d84d4be9e1aa9a1559f',
  'TITAN I': '6a846d84d4be9e1aa9a155a0', 'TITAN II': '6a846d84d4be9e1aa9a155a1', 'TITAN III': '6a846d84d4be9e1aa9a155a2',
  'EMERALD I': '6a846d84d4be9e1aa9a155a3', 'EMERALD II': '6a846d84d4be9e1aa9a155a4', 'EMERALD III': '6a846d84d4be9e1aa9a155a5',
  'LEGEND': '6a846d84d4be9e1aa9a155a6',
}

export const CURRENCIES = [
  { code: 'RLT', key: 'rlt', scale: 1e6 },
  { code: 'RST', key: 'rst', scale: 1e6 },
  { code: 'HMT', key: 'hmt', scale: 1e6 },
  { code: 'SAT', key: 'btc', scale: 1e10 },
  { code: 'LTC_SMALL', key: 'ltc', scale: 1e8 },
  { code: 'BNB_SMALL', key: 'bnb', scale: 1e10 },
  { code: 'MATIC_SMALL', key: 'pol', scale: 1e10 },
  { code: 'XRP_SMALL', key: 'xrp', scale: 1e6 },
  { code: 'DOGE_SMALL', key: 'doge', scale: 1e4 },
  { code: 'ETH_SMALL', key: 'eth', scale: 1e10 },
  { code: 'TRX_SMALL', key: 'trx', scale: 1e10 },
  { code: 'SOL_SMALL', key: 'sol', scale: 1e9 },
  { code: 'ALGO_SMALL', key: 'algo', scale: 1e6 },
  { code: 'USDT_SMALL', key: 'usdt', scale: 1e6 },
] as const

const METRICS = ['total_power', 'block_reward', 'duration'] as const
export type LeagueMetric = typeof METRICS[number]
export type LeagueCurrencyData = {
  networkPowerGh?: number
  perBlock?: number
  blockTimeSec?: number
  date: string
  code: string
}

let scaleCache: { at: number; scales: Record<string, number> } | null = null
const ymd = (date: Date) => date.toISOString().slice(0, 10)

async function currencyScales(): Promise<Record<string, number>> {
  if (scaleCache && Date.now() - scaleCache.at < 6 * 60 * 60 * 1000) return scaleCache.scales
  const scales: Record<string, number> = Object.fromEntries(CURRENCIES.map(currency => [currency.code, currency.scale]))
  try {
    const data = await rcGet('/api/wallet/get-currencies-config')
    const list: any[] = Array.isArray(data) ? data : (data?.currencies_config ?? [])
    for (const currency of list) {
      const code = String(currency?.balance_key ?? '')
      const toSmall = Number(currency?.to_small), divider = Number(currency?.divider) || 1
      if (code in scales && toSmall > 0) scales[code] = toSmall * divider
    }
  } catch {
    // Keep the known fallback scales if RollerCoin's config is unavailable.
  }
  scaleCache = { at: Date.now(), scales }
  return scales
}

export async function getLeagueData(
  league: string,
  metrics: readonly LeagueMetric[] = METRICS,
): Promise<{ currencies: Record<string, LeagueCurrencyData>; date: string; requestErrors: string[] }> {
  const leagueId = LEAGUE_IDS[league]
  if (!leagueId) throw new Error(`Unknown league "${league}".`)

  const today = new Date()
  const from = ymd(new Date(today.getTime() - 3 * 86400000))
  const to = ymd(today)
  const scales = await currencyScales()
  const jobs = CURRENCIES.flatMap(currency => metrics.map(metric => ({ currency, metric })))
  const requestErrors: string[] = []
  const results = await mapLimit(jobs, 6, async ({ currency, metric }) => {
    const query = `from=${from}&to=${to}&currency=${encodeURIComponent(currency.code)}&groupBy=${metric}&leagueId=${leagueId}`
    try {
      const rows: { date: string; value: number }[] = await rcGet(`/api/league/network-info-by-day?${query}`)
      const valid = Array.isArray(rows) ? rows.filter(row => Number(row.value) > 0) : []
      return { currency, metric, point: valid[valid.length - 1] ?? null }
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'status' in error
        ? error.status
        : undefined
      if (status !== 404) {
        requestErrors.push(`${currency.code}/${metric}: ${error instanceof Error ? error.message : 'RollerCoin request failed'}`)
      }
      return { currency, metric, point: null }
    }
  })

  const byCurrency: Record<string, Partial<Record<LeagueMetric, { date: string; value: number }>>> = {}
  for (const { currency, metric, point } of results) {
    if (point) (byCurrency[currency.code] ??= {})[metric] = point
  }

  const currencies: Record<string, LeagueCurrencyData> = {}
  let date = ''
  for (const currency of CURRENCIES) {
    const values = byCurrency[currency.code]
    if (!values || !metrics.every(metric => values[metric])) continue
    const stat: LeagueCurrencyData = {
      date: values.total_power?.date ?? values.block_reward?.date ?? values.duration?.date ?? '',
      code: currency.code,
    }
    if (values.total_power) stat.networkPowerGh = Number(values.total_power.value)
    if (values.block_reward) stat.perBlock = Number(values.block_reward.value) / (scales[currency.code] || currency.scale)
    if (values.duration) stat.blockTimeSec = Number(values.duration.value)
    currencies[currency.key] = stat
    if (stat.date > date) date = stat.date
  }

  return { currencies, date, requestErrors }
}
