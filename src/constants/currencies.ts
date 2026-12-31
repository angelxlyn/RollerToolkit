// ============================================
// Every currency the site knows, in one place.
//
// The list comes from the "currencies" table (edited on the admin page's Currencies tab, or in the Currencies tab
// of the Google Sheet), loaded when the site opens (src/lib/currencyLoader.ts). BUILT_IN below is only the
// starting list: what the site uses until the table has loaded, or when it can't be reached.
//
// The exports below are filled in place (same arrays and objects), so code that keeps one still sees a new list.
// Code that copies one at load time (a module-level .map/.filter) won't: work it out inside the component instead.
// ============================================
import { useSyncExternalStore } from 'react'

export interface CurrencyDef {
  key: string                  // our key: lowercase, e.g. btc
  label: string                // full name
  symbol: string               // as RollerCoin shows it
  inGame: boolean              // RLT, RST, HMT: no market price, can't be withdrawn
  decimals: number             // how many decimals amounts show
  rc: string                   // RollerCoin's currency code (SAT, ETH_SMALL…)
  scale: number                // how many of RollerCoin's smallest unit make one coin
  minWithdraw?: number | null  // the smallest withdrawal (none: can't be withdrawn, or no minimum known)
  binance?: string | null      // Binance ticker for its USD price
  coingecko?: string | null    // CoinGecko id for its USD price
  usd?: number | null          // a fixed USD price (USDT = 1)
  aliases?: string[]           // other names it goes by in pasted text (POL was MATIC)
  color?: string | null        // its colour on the shared earnings picture
}

/** the starting list, in the base order (the table's sort order replaces it) */
export const BUILT_IN: CurrencyDef[] = [
  { key: 'rlt', label: 'RLT', symbol: 'RLT', inGame: true, decimals: 4, rc: 'RLT', scale: 1e6, color: '#a855f7' },
  { key: 'rst', label: 'RST', symbol: 'RST', inGame: true, decimals: 4, rc: 'RST', scale: 1e6, color: '#e879f9' },
  { key: 'btc', label: 'Bitcoin', symbol: 'BTC', inGame: false, decimals: 8, rc: 'SAT', scale: 1e10, minWithdraw: 0.00085, binance: 'BTCUSDT', coingecko: 'bitcoin', color: '#f7931a' },
  { key: 'ltc', label: 'Litecoin', symbol: 'LTC', inGame: false, decimals: 6, rc: 'LTC_SMALL', scale: 1e8, minWithdraw: 3, binance: 'LTCUSDT', coingecko: 'litecoin', color: '#345d9d' },
  { key: 'bnb', label: 'BNB', symbol: 'BNB', inGame: false, decimals: 6, rc: 'BNB_SMALL', scale: 1e10, minWithdraw: 0.06, binance: 'BNBUSDT', coingecko: 'binancecoin', color: '#f3ba2f' },
  // POL (ex-MATIC): RollerCoin still calls it MATIC_SMALL; MATICUSDT stopped trading after the migration
  { key: 'pol', label: 'POL', symbol: 'POL', inGame: false, decimals: 4, rc: 'MATIC_SMALL', scale: 1e10, minWithdraw: 300, binance: 'POLUSDT', coingecko: 'polygon-ecosystem-token', aliases: ['matic'], color: '#8247e5' },
  { key: 'xrp', label: 'XRP', symbol: 'XRP', inGame: false, decimals: 4, rc: 'XRP_SMALL', scale: 1e6, minWithdraw: 40, binance: 'XRPUSDT', coingecko: 'ripple', color: '#23292f' },
  { key: 'doge', label: 'Dogecoin', symbol: 'DOGE', inGame: false, decimals: 4, rc: 'DOGE_SMALL', scale: 1e4, minWithdraw: 220, binance: 'DOGEUSDT', coingecko: 'dogecoin', color: '#c2a633' },
  { key: 'eth', label: 'Ethereum', symbol: 'ETH', inGame: false, decimals: 6, rc: 'ETH_SMALL', scale: 1e10, minWithdraw: 0.014, binance: 'ETHUSDT', coingecko: 'ethereum', color: '#627eea' },
  { key: 'trx', label: 'TRON', symbol: 'TRX', inGame: false, decimals: 4, rc: 'TRX_SMALL', scale: 1e10, minWithdraw: 300, binance: 'TRXUSDT', coingecko: 'tron', color: '#ef0027' },
  { key: 'sol', label: 'Solana', symbol: 'SOL', inGame: false, decimals: 6, rc: 'SOL_SMALL', scale: 1e9, minWithdraw: 0.6, binance: 'SOLUSDT', coingecko: 'solana', color: '#14f195' },
  { key: 'algo', label: 'Algorand', symbol: 'ALGO', inGame: false, decimals: 4, rc: 'ALGO_SMALL', scale: 1e6, binance: 'ALGOUSDT', coingecko: 'algorand', color: '#6b7280' },
  { key: 'hmt', label: 'HMT', symbol: 'HMT', inGame: true, decimals: 2, rc: 'HMT', scale: 1e6, color: '#f59e0b' },
  { key: 'usdt', label: 'USDT', symbol: 'USDT', inGame: false, decimals: 4, rc: 'USDT_SMALL', scale: 1e6, usd: 1, coingecko: 'tether', color: '#26a17b' },
]

/** a currency's key (any currency in the list, so a plain string) */
export type CurrencyKey = string
/** a currency with a market price (not in-game) */
export type MarketCurrencyKey = string

/** every currency, in the base order (in-game first) */
export const CURRENCIES: CurrencyDef[] = []
/** a currency's details by key */
export const COIN: Record<CurrencyKey, CurrencyDef> = {}
/** every key, in the base order */
export const CURRENCY_ORDER: CurrencyKey[] = []
export const IN_GAME_CURRENCIES: CurrencyKey[] = []
/** currencies with a market price */
export const MARKET_CURRENCIES: MarketCurrencyKey[] = []
/** market currencies first, in-game ones (RLT, RST, HMT) last */
export const MARKET_FIRST: CurrencyKey[] = []
/** display details per currency */
export const CURRENCY_CONFIG: Record<CurrencyKey, { label: string; symbol: string; inGame: boolean; decimals: number }> = {}
/** the smallest withdrawal per market currency (null: no minimum known) */
export const MIN_WITHDRAWALS: Partial<Record<CurrencyKey, number | null>> = {}
/** Binance tickers and CoinGecko ids, for USD prices */
export const BINANCE_SYMBOLS: Partial<Record<CurrencyKey, string>> = {}
export const COINGECKO_IDS: Partial<Record<CurrencyKey, string>> = {}
/** RollerCoin currency code → our key, and how many of its smallest unit make one coin */
export const LIVE_CODES: Record<string, { key: CurrencyKey; scale: number }> = {}
/** a name in pasted text (any case: "btc", "MATIC") → our key */
export const SYMBOL_TO_KEY: Record<string, CurrencyKey> = {}

/** these currencies first (a page's own order), then every other one in the market-first order, so a new one still shows */
export const coinsStartingWith = (first: CurrencyKey[]): CurrencyKey[] =>
  [...first.filter(k => k in COIN), ...MARKET_FIRST.filter(k => !first.includes(k))]

const clear = (o: Record<string, unknown>) => { for (const k of Object.keys(o)) delete o[k] }
const refill = <T,>(a: T[], items: T[]) => { a.splice(0, a.length, ...items) }

function fill(list: CurrencyDef[]) {
  refill(CURRENCIES, list)
  for (const o of [COIN, CURRENCY_CONFIG, MIN_WITHDRAWALS, BINANCE_SYMBOLS, COINGECKO_IDS, LIVE_CODES, SYMBOL_TO_KEY]) clear(o)
  for (const c of list) {
    COIN[c.key] = c
    CURRENCY_CONFIG[c.key] = { label: c.label, symbol: c.symbol, inGame: c.inGame, decimals: c.decimals }
    if (!c.inGame) MIN_WITHDRAWALS[c.key] = c.minWithdraw ?? null
    if (c.binance) BINANCE_SYMBOLS[c.key] = c.binance
    if (c.coingecko) COINGECKO_IDS[c.key] = c.coingecko
    if (c.rc) LIVE_CODES[c.rc] = { key: c.key, scale: c.scale }
    for (const n of [c.key, c.symbol.toLowerCase(), ...(c.aliases ?? [])]) SYMBOL_TO_KEY[n.toLowerCase()] = c.key
  }
  refill(CURRENCY_ORDER, list.map(c => c.key))
  refill(IN_GAME_CURRENCIES, list.filter(c => c.inGame).map(c => c.key))
  refill(MARKET_CURRENCIES, list.filter(c => !c.inGame).map(c => c.key))
  refill(MARKET_FIRST, [...MARKET_CURRENCIES, ...IN_GAME_CURRENCIES])
}
fill(BUILT_IN)

// ── a new list (from the table) ───────────────
let version = 0
const listeners = new Set<() => void>()

/** use this list from now on (an empty or broken one is ignored); pages that use useCurrencies() draw again */
export function applyCurrencies(list: CurrencyDef[]) {
  const ok = list.filter(c => c && /^[a-z0-9_]+$/.test(c.key) && c.symbol && Number.isInteger(c.decimals) && c.decimals >= 0 && c.decimals <= 12 && Number.isFinite(c.scale) && c.scale > 0)
  if (!ok.length || JSON.stringify(ok) === JSON.stringify(CURRENCIES)) return
  fill(ok)
  version++
  listeners.forEach(l => l())
}

/** draws the component again when the currency list changes (returns a number that changes with it) */
export function useCurrencies(): number {
  return useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l) } }, () => version)
}
