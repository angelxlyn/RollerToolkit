import { useState, useCallback, useRef } from 'react'
import type { PriceData, CryptoPrices, PriceSource } from '../types'
import {
    BINANCE_SYMBOLS,
    COINGECKO_IDS,
    COINCAP_IDS,
    FALLBACK_PRICES,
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

// ── CoinCap ───────────────────────────────────
async function fetchFromCoinCap(): Promise<CryptoPrices> {
    const ids = Object.values(COINCAP_IDS).join(',')
    const res = await fetch(
        `https://api.coincap.io/v2/assets?ids=${ids}&limit=20`,
        { signal: AbortSignal.timeout(8000) }
    )
    if (!res.ok) throw new Error('CoinCap failed')
    const { data } = await res.json()

    const map: Record<string, number> = {}
    for (const item of data) {
        map[item.id] = parseFloat(item.priceUsd ?? '0')
    }

    const get = (id: string) => map[id] ?? 0

    return {
        btc: get(COINCAP_IDS.btc),
        ltc: get(COINCAP_IDS.ltc),
        bnb: get(COINCAP_IDS.bnb),
        pol: get(COINCAP_IDS.pol),
        xrp: get(COINCAP_IDS.xrp),
        doge: get(COINCAP_IDS.doge),
        eth: get(COINCAP_IDS.eth),
        trx: get(COINCAP_IDS.trx),
        sol: get(COINCAP_IDS.sol),
        algo: get(COINCAP_IDS.algo),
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
    } catch { }
}

// ── Hook ──────────────────────────────────────
export function usePrices() {
    const [priceData, setPriceData] = useState<PriceData | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const fetchingRef = useRef(false)

    const fetchPrices = useCallback(async () => {
        if (fetchingRef.current) return
        fetchingRef.current = true
        setLoading(true)
        setError(null)

        // Check cache first
        const cached = loadCached()
        if (cached && Date.now() - cached.timestamp < PRICE_CACHE_DURATION) {
            setPriceData(cached)
            setLoading(false)
            fetchingRef.current = false
            return
        }

        // Try APIs in order: Binance → CoinGecko → CoinCap → cached → hardcoded
        const attempts: { name: PriceSource; fn: () => Promise<CryptoPrices> }[] = [
            { name: 'binance', fn: fetchFromBinance },
            { name: 'coingecko', fn: fetchFromCoinGecko },
            { name: 'coincap', fn: fetchFromCoinCap },
        ]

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

        // Final fallback: hardcoded prices
        const fallback: PriceData = {
            prices: FALLBACK_PRICES as CryptoPrices,
            source: 'fallback',
            timestamp: Date.now(),
            isStale: true,
        }
        setPriceData(fallback)
        setError('Using fallback prices — prices may be outdated')
        setLoading(false)
        fetchingRef.current = false
    }, [])

    return { priceData, loading, error, fetchPrices }
}