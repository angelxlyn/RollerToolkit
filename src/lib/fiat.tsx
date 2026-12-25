// Money in the player's own currency. Prices are fetched in US dollars; this multiplies them by one exchange rate
// (US dollar → the chosen currency, from CoinGecko, refreshed hourly). US dollars is the default; the choice is kept
// per browser. Hovering an amount in another currency shows it in US dollars too.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { formatUSD } from './utils'
import { HoverTip, type TipRow } from '../components/HoverTip'

/** CoinGecko's fiat currencies (the ones it can price USDT in) */
export const FIAT_CODES = [
  'USD', 'AED', 'ARS', 'AUD', 'BDT', 'BHD', 'BRL', 'CAD', 'CHF', 'CLP', 'CNY', 'CZK', 'DKK', 'EUR', 'GBP', 'GEL', 'HKD',
  'HUF', 'IDR', 'ILS', 'INR', 'JPY', 'KRW', 'KWD', 'LKR', 'MMK', 'MXN', 'MYR', 'NGN', 'NOK', 'NZD', 'PHP', 'PKR', 'PLN',
  'RUB', 'SAR', 'SEK', 'SGD', 'THB', 'TRY', 'TWD', 'UAH', 'VND', 'ZAR',
] as const

const LS_CUR = 'rollertoolkit_currency'
const LS_RATES = 'rollertoolkit_fiat_rates'
const FRESH_MS = 60 * 60 * 1000

type Rates = Record<string, { rate: number; at: number }>   // per 1 US dollar

const read = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback } }
let code: string = (() => { const c = read<string>(LS_CUR, 'USD'); return (FIAT_CODES as readonly string[]).includes(c) ? c : 'USD' })()
let rates: Rates = read<Rates>(LS_RATES, {})
let snapshot = { code, rate: code === 'USD' ? 1 : rates[code]?.rate ?? null }
const listeners = new Set<() => void>()
const emit = () => { snapshot = { code, rate: code === 'USD' ? 1 : rates[code]?.rate ?? null }; listeners.forEach(l => l()) }

let inflight: Promise<void> | null = null
/** the rate for the chosen currency, if it's missing or over an hour old */
function ensureRate() {
  const c = code
  if (c === 'USD' || inflight) return
  if (rates[c] && Date.now() - rates[c].at < FRESH_MS) return
  inflight = fetch(`https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=usd,${c.toLowerCase()}`, { signal: AbortSignal.timeout(8000) })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      const usd = Number(j?.tether?.usd), local = Number(j?.tether?.[c.toLowerCase()])
      if (usd > 0 && local > 0) {
        rates = { ...rates, [c]: { rate: local / usd, at: Date.now() } }
        try { localStorage.setItem(LS_RATES, JSON.stringify(rates)) } catch { /* storage full */ }
        emit()
      }
    })
    .catch(() => { /* keep the last rate (or show dollars) */ })
    .finally(() => { inflight = null })
}

export function setCurrency(next: string) {
  code = (FIAT_CODES as readonly string[]).includes(next) ? next : 'USD'
  try { localStorage.setItem(LS_CUR, JSON.stringify(code)) } catch { /* storage full */ }
  emit()
  ensureRate()
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }
// another tab changed it
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key === LS_CUR || e.key === LS_RATES) { code = read<string>(LS_CUR, 'USD'); rates = read<Rates>(LS_RATES, {}); emit() }
})

/** the currency's name, e.g. "Philippine Peso" */
export function currencyName(c: string) {
  try { return new Intl.DisplayNames(['en'], { type: 'currency' }).of(c) ?? c } catch { return c }
}

const digits = (amount: number) => (Math.abs(amount) >= 1 ? 2 : Math.abs(amount) >= 0.01 ? 4 : 8)
/** an amount in a currency, with its symbol (₱1,234.50, €21.30); the same decimals as formatUSD */
export function formatFiat(amount: number, c: string, plain = false) {
  if (c === 'USD' && !plain) return formatUSD(amount)
  const d = digits(amount)
  // like USD: cents always shown from 1 up; smaller amounts without the zeros they end with
  const min = Math.abs(amount) >= 1 ? Math.min(2, d) : 0
  try {
    const n = new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol', minimumFractionDigits: min, maximumFractionDigits: d }).format(amount)
    return plain ? `${c} ${amount.toLocaleString('en-US', { minimumFractionDigits: min, maximumFractionDigits: d })}` : n
  } catch {
    return `${c} ${Number(amount.toFixed(d))}`
  }
}

export interface MoneyText { text: string; tip: TipRow[] | null }

/**
 * Money in the chosen currency: money(usd) → { text: "₱1,234.50", tip: [['USD', '$21.30'], ['PHP', '₱1,234.50']] }.
 * In US dollars (or before the rate arrives) it's formatUSD and no tip.
 */
export function useMoney() {
  const s = useSyncExternalStore(subscribe, () => snapshot, () => snapshot)
  useEffect(() => { ensureRate() }, [s.code])
  const money = useCallback((usd: number): MoneyText => {
    if (s.code === 'USD' || !s.rate) return { text: formatUSD(usd), tip: null }
    const local = formatFiat(usd * s.rate, s.code)
    return { text: local, tip: [['USD', formatUSD(usd)], [s.code, local]] }
  }, [s.code, s.rate])
  return Object.assign(money, { code: s.code, rate: s.rate })
}

/** <Money usd={21.3} />: the amount in the chosen currency; hovering shows it in US dollars too */
export function Money({ usd, className }: { usd: number; className?: string }) {
  const m = useMoney()(usd)
  return <HoverTip rows={m.tip} className={className}>{m.text}</HoverTip>
}
