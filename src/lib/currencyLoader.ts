// Loads the currency list (the "currencies" table) when the site opens. The last list is kept in the browser, so it's
// there at once next time; the table is read again in the background and replaces it when something changed.
import { supabase } from './supabase'
import { BUILT_IN, applyCurrencies, type CurrencyDef } from '../constants/currencies'

const CACHE_KEY = 'rollertoolkit_currencies'

export interface CurrencyTableRow {
  id: string; name: string; symbol: string; in_game: boolean; decimals: number; sort_order: number
  rc_code?: string | null; scale?: number | string | null; min_withdraw?: number | string | null
  binance?: string | null; coingecko?: string | null; usd_price?: number | string | null
  aliases?: string | null; color?: string | null
}

/** a ticker / id made only of the characters it can have (anything else: none, so a typo can't reach the price lookup's address) */
const clean = (v: unknown, re: RegExp) => (typeof v === 'string' && re.test(v.trim()) ? v.trim() : null)
const num = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)

/** a table row as the site's currency (a field the table doesn't have yet comes from the starting list) */
export function rowToCurrency(r: CurrencyTableRow): CurrencyDef {
  const base = BUILT_IN.find(c => c.key === r.id)
  return {
    key: r.id,
    label: r.name || base?.label || r.symbol,
    symbol: r.symbol || base?.symbol || r.id.toUpperCase(),
    inGame: !!r.in_game,
    decimals: Math.min(12, Math.max(0, Math.round(num(r.decimals) ?? base?.decimals ?? 4))),   // toFixed() breaks past 100
    rc: r.rc_code || base?.rc || '',
    scale: num(r.scale) ?? base?.scale ?? 1,
    minWithdraw: 'min_withdraw' in r ? num(r.min_withdraw) : base?.minWithdraw ?? null,
    binance: 'binance' in r ? clean(r.binance?.toUpperCase(), /^[A-Z0-9]{2,20}$/) : base?.binance ?? null,
    coingecko: 'coingecko' in r ? clean(r.coingecko?.toLowerCase(), /^[a-z0-9-]{1,60}$/) : base?.coingecko ?? null,
    usd: 'usd_price' in r ? num(r.usd_price) : base?.usd ?? null,
    aliases: 'aliases' in r ? (r.aliases ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : base?.aliases ?? [],
    color: 'color' in r ? r.color || null : base?.color ?? null,
  }
}

let started = false
/** the saved list at once, then the table's */
export function startCurrencies() {
  if (started) return
  started = true
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null')
    if (Array.isArray(saved)) applyCurrencies(saved)
  } catch { /* storage unavailable */ }
  void reloadCurrencies()
}

/** read the table again (after an admin edit, too) */
export async function reloadCurrencies(): Promise<CurrencyDef[] | null> {
  try {
    const { data, error } = await supabase.from('currencies').select('*').order('sort_order', { ascending: true })
    if (error || !data?.length) return null
    const list = (data as CurrencyTableRow[]).map(rowToCurrency)
    applyCurrencies(list)
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(list)) } catch { /* storage full or unavailable */ }
    return list
  } catch { return null }
}
