import { useState, useCallback, useRef } from 'react'
import type { PriceData, CryptoPrices, PriceSource } from '../types'
import {
    BINANCE_SYMBOLS,
    COINGECKO_IDS,
    PRICE_CACHE_DURATION,
    LS_KEYS,
} from '../constants'
import { COIN, MARKET_CURRENCIES } from '../constants/currencies'

type Fetched = { prices: CryptoPrices; changes?: PriceData['changes']; changeBasis?: PriceData['changeBasis'] }
type CoinKey = keyof CryptoPrices
/** a price per market coin from a lookup (a coin with a fixed price, USDT, always has it) */
const pricesFrom = (get: (coin: CoinKey) => number | undefined): CryptoPrices =>
    Object.fromEntries(MARKET_CURRENCIES.map(k => [k, COIN[k].usd ?? get(k) ?? 0])) as CryptoPrices

// ── Binance ───────────────────────────────────
// rolling 24-hour ticker: last price plus the price 24 hours ago (its open)
async function fetchBinanceDay(): Promise<Record<string, { last: number; open: number }>> {
    const symbols = Object.values(BINANCE_SYMBOLS).filter(s => s !== 'USDTUSDT')
    const query = JSON.stringify(symbols)
    const res = await fetch(
        `https://api.binance.com/api/v3/ticker?symbols=${encodeURIComponent(query)}&windowSize=1d&type=MINI`,
        { signal: AbortSignal.timeout(5000) }
    )
    if (!res.ok) throw new Error('Binance failed')
    const data: { symbol: string; lastPrice: string; openPrice: string }[] = await res.json()
    const map: Record<string, { last: number; open: number }> = {}
    for (const item of data) map[item.symbol] = { last: parseFloat(item.lastPrice), open: parseFloat(item.openPrice) }
    return map
}

/** % change over the last 24 hours per coin, from Binance's rolling ticker. */
function utcChanges(day: Record<string, { last: number; open: number }>): PriceData['changes'] {
    const out: PriceData['changes'] = {}
    for (const [coin, symbol] of Object.entries(BINANCE_SYMBOLS) as [CoinKey, string][]) {
        const d = day[symbol]
        if (d && d.open > 0) out[coin] = ((d.last - d.open) / d.open) * 100
    }
    return out
}

async function fetchFromBinance(): Promise<Fetched> {
    const day = await fetchBinanceDay()
    const map: Record<string, number> = {}
    for (const [symbol, d] of Object.entries(day)) map[symbol] = d.last

    const prices = pricesFrom(k => BINANCE_SYMBOLS[k] ? map[BINANCE_SYMBOLS[k]!] : undefined)
    return { prices, changes: utcChanges(day), changeBasis: '24h' }
}

// ── CoinGecko ─────────────────────────────────
async function fetchFromCoinGecko(): Promise<Fetched> {
    const ids = encodeURIComponent(Object.values(COINGECKO_IDS).join(','))
    const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
        { signal: AbortSignal.timeout(8000) }
    )
    if (!res.ok) throw new Error('CoinGecko failed')
    const data = await res.json()

    const get = (id: string) => data[id]?.usd ?? 0

    const prices = pricesFrom(k => COINGECKO_IDS[k] ? get(COINGECKO_IDS[k]!) : undefined)
    // Changes since 00:00 UTC come from Binance; CoinGecko only has a rolling 24h change
    try {
        return { prices, changes: utcChanges(await fetchBinanceDay()), changeBasis: 'utc-day' }
    } catch {
        const changes: PriceData['changes'] = {}
        for (const [coin, id] of Object.entries(COINGECKO_IDS) as [CoinKey, string][]) {
            const ch = data[id]?.usd_24h_change
            if (typeof ch === 'number') changes[coin] = ch
        }
        return { prices, changes, changeBasis: '24h' }
    }
}

// ── Cache helpers ─────────────────────────────
function loadCached(): PriceData | null {
    try {
        const raw = localStorage.getItem(LS_KEYS.PRICE_CACHE)
        if (!raw) return null
        const cached: PriceData = JSON.parse(raw)
        return cached
    } catch {
        return null
    }
}

function saveCache(data: PriceData) {
    try {
        localStorage.setItem(LS_KEYS.PRICE_CACHE, JSON.stringify(data))
    } catch { /* storage full or unavailable */ }
}

// ── Hook ──────────────────────────────────────
export function usePrices() {
    const [priceData, setPriceData] = useState<PriceData | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const fetchingRef = useRef(false)
    const retriesRef = useRef(0)
    const fetchPricesRef = useRef<(() => Promise<void>) | null>(null)

    const fetchPrices = useCallback(async (ignoreCache = false) => {
        if (fetchingRef.current) return
        fetchingRef.current = true
        setLoading(true)
        setError(null)

        // Check cache first
        const cached = loadCached()
        if (!ignoreCache && cached && Date.now() - cached.timestamp < PRICE_CACHE_DURATION) {
            setPriceData(cached)
            setLoading(false)
            fetchingRef.current = false
            return
        }

        // Try APIs in order: user preferred first, then others
        let preferred = localStorage.getItem('rollertoolkit_preferred_api') as PriceSource | null
        if (preferred === 'coincap' as any || preferred === 'auto' as any || !preferred) {
            preferred = 'binance'
        }
        const attempts: { name: PriceSource; fn: () => Promise<Fetched> }[] = [
            { name: 'binance', fn: fetchFromBinance },
            { name: 'coingecko', fn: fetchFromCoinGecko },
        ]

        if (preferred) {
            const idx = attempts.findIndex(a => a.name === preferred)
            if (idx > -1) {
                const [item] = attempts.splice(idx, 1)
                attempts.unshift(item)
            }
        }

        for (const attempt of attempts) {
            try {
                const { prices, changes, changeBasis } = await attempt.fn()
                const data: PriceData = {
                    prices,
                    changes,
                    changeBasis,
                    source: attempt.name,
                    timestamp: Date.now(),
                    isStale: false,
                }
                saveCache(data)
                setPriceData(data)
                setLoading(false)
                fetchingRef.current = false
                return
            } catch {
                // try next
            }
        }

        // Use cached (stale) if available
        if (cached) {
            setPriceData({ ...cached, isStale: true })
            setError('Using cached prices — all APIs unavailable')
            setLoading(false)
            fetchingRef.current = false
            return
        }

        // Final fallback: return zeros and alert player
        const emptyPrices = pricesFrom(() => 0)
        const fallback: PriceData = {
            prices: emptyPrices,
            source: 'fallback',
            timestamp: Date.now(),
            isStale: true,
        }
        setPriceData(fallback)
        setError('APIs unavailable — prices initialized to zero')
        setLoading(false)
        fetchingRef.current = false
        // nothing loaded (a cut-off request, a moment offline): try again by itself, up to 3 times
        if (retriesRef.current < 3) { retriesRef.current++; window.setTimeout(() => { void fetchPricesRef.current?.() }, 20000 * retriesRef.current) }
    }, [])

    fetchPricesRef.current = () => fetchPrices(true)
    return { priceData, loading, error, fetchPrices }
}