import { useState, useCallback, useRef } from 'react'
import type { PriceData, CryptoPrices, PriceSource } from '../types'
import {
    BINANCE_SYMBOLS,
    COINGECKO_IDS,
    PRICE_CACHE_DURATION,
    LS_KEYS,
} from '../constants'

// ── Binance ───────────────────────────────────
async function fetchFromBinance(): Promise<CryptoPrices> {
    const symbols = Object.values(BINANCE_SYMBOLS).filter(s => s !== 'USDTUSDT')
    const query = JSON.stringify(symbols)
    const res = await fetch(
        `https://api.binance.com/api/v3/ticker/price?symbols=${encodeURIComponent(query)}`,
        { signal: AbortSignal.timeout(5000) }
    )
    if (!res.ok) throw new Error('Binance failed')
    const data: { symbol: string; price: string }[] = await res.json()

    const map: Record<string, number> = {}
    for (const item of data) {
        map[item.symbol] = parseFloat(item.price)
    }

    return {
        btc: map['BTCUSDT'] ?? 0,
        ltc: map['LTCUSDT'] ?? 0,
        bnb: map['BNBUSDT'] ?? 0,
        pol: map['MATICUSDT'] ?? 0,
        xrp: map['XRPUSDT'] ?? 0,
        doge: map['DOGEUSDT'] ?? 0,
        eth: map['ETHUSDT'] ?? 0,
        trx: map['TRXUSDT'] ?? 0,
        sol: map['SOLUSDT'] ?? 0,
        algo: map['ALGOUSDT'] ?? 0,
        usdt: 1,
    }
}

// ── CoinGecko ─────────────────────────────────
async function fetchFromCoinGecko(): Promise<CryptoPrices> {
    const ids = Object.values(COINGECKO_IDS).join(',')
    const res = await fetch(
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd`,
        { signal: AbortSignal.timeout(8000) }
    )
    if (!res.ok) throw new Error('CoinGecko failed')
    const data = await res.json()

    const get = (id: string) => data[id]?.usd ?? 0

    return {
        btc: get(COINGECKO_IDS.btc),
        ltc: get(COINGECKO_IDS.ltc),
        bnb: get(COINGECKO_IDS.bnb),
        pol: get(COINGECKO_IDS.pol),
        xrp: get(COINGECKO_IDS.xrp),
        doge: get(COINGECKO_IDS.doge),
        eth: get(COINGECKO_IDS.eth),
        trx: get(COINGECKO_IDS.trx),
        sol: get(COINGECKO_IDS.sol),
        algo: get(COINGECKO_IDS.algo),
        usdt: 1,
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
        let preferred = localStorage.getItem('roller_toolkit_preferred_api') as PriceSource | null
        if (preferred === 'coincap' as any || preferred === 'auto' as any || !preferred) {
            preferred = 'binance'
        }
        const attempts: { name: PriceSource; fn: () => Promise<CryptoPrices> }[] = [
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
                const prices = await attempt.fn()
                const data: PriceData = {
                    prices,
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
        const emptyPrices: CryptoPrices = {
            btc: 0, ltc: 0, bnb: 0, pol: 0, xrp: 0, doge: 0, eth: 0, trx: 0, sol: 0, algo: 0, usdt: 1
        }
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
    }, [])

    return { priceData, loading, error, fetchPrices }
}