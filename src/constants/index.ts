// ============================================
// RollerCoin Toolkit — App Constants
// ============================================

// App info
export const APP_NAME = 'Roller Toolkit'
export const APP_VERSION = '2.0.0'

// Navigation pages (public)
export const NAV_ITEMS = [
    { id: 'dashboard', label: 'Dashboard', path: '/' },
    { id: 'earnings', label: 'Earnings Calc', path: '/earnings' },
    { id: 'parts', label: 'Parts & Crafting', path: '/parts' },
    { id: 'simulator', label: 'Room Simulator', path: '/simulator' },
    { id: 'miners', label: 'Miner Search', path: '/miners' },
] as const

// Admin route (not linked in public nav)
export const ADMIN_PATH = '/admin'

// League order
export const LEAGUES = [
    'BRONZE I', 'BRONZE II', 'BRONZE III',
    'SILVER I', 'SILVER II', 'SILVER III',
    'GOLD I', 'GOLD II', 'GOLD III',
    'PLATINUM I', 'PLATINUM II', 'PLATINUM III',
    'DIAMOND I', 'DIAMOND II', 'DIAMOND III',
] as const

export type League = typeof LEAGUES[number]

// Currency display config
export const CURRENCY_CONFIG = {
    rlt: { label: 'RLT', symbol: 'RLT', inGame: true, decimals: 4 },
    rst: { label: 'RST', symbol: 'RST', inGame: true, decimals: 4 },
    btc: { label: 'Bitcoin', symbol: 'BTC', inGame: false, decimals: 8 },
    ltc: { label: 'Litecoin', symbol: 'LTC', inGame: false, decimals: 6 },
    bnb: { label: 'BNB', symbol: 'BNB', inGame: false, decimals: 6 },
    pol: { label: 'POL', symbol: 'POL', inGame: false, decimals: 4 },
    xrp: { label: 'XRP', symbol: 'XRP', inGame: false, decimals: 4 },
    doge: { label: 'Dogecoin', symbol: 'DOGE', inGame: false, decimals: 4 },
    eth: { label: 'Ethereum', symbol: 'ETH', inGame: false, decimals: 6 },
    trx: { label: 'TRON', symbol: 'TRX', inGame: false, decimals: 4 },
    sol: { label: 'Solana', symbol: 'SOL', inGame: false, decimals: 6 },
    algo: { label: 'Algorand', symbol: 'ALGO', inGame: false, decimals: 4 },
    hmt: { label: 'HMT', symbol: 'HMT', inGame: true, decimals: 2 },
    usdt: { label: 'USDT', symbol: 'USDT', inGame: false, decimals: 4 },
} as const

// Binance ticker symbols (POL uses MATIC ticker on Binance)
export const BINANCE_SYMBOLS: Record<string, string> = {
    btc: 'BTCUSDT',
    ltc: 'LTCUSDT',
    bnb: 'BNBUSDT',
    pol: 'MATICUSDT',   // POL is ex-MATIC on Binance
    xrp: 'XRPUSDT',
    doge: 'DOGEUSDT',
    eth: 'ETHUSDT',
    trx: 'TRXUSDT',
    sol: 'SOLUSDT',
    algo: 'ALGOUSDT',
    usdt: 'USDTUSDT',    // always 1
}

// CoinGecko IDs
export const COINGECKO_IDS: Record<string, string> = {
    btc: 'bitcoin',
    ltc: 'litecoin',
    bnb: 'binancecoin',
    pol: 'matic-network',
    xrp: 'ripple',
    doge: 'dogecoin',
    eth: 'ethereum',
    trx: 'tron',
    sol: 'solana',
    algo: 'algorand',
    usdt: 'tether',
}

// CoinCap IDs
export const COINCAP_IDS: Record<string, string> = {
    btc: 'bitcoin',
    ltc: 'litecoin',
    bnb: 'binance-coin',
    pol: 'polygon',
    xrp: 'xrp',
    doge: 'dogecoin',
    eth: 'ethereum',
    trx: 'tron',
    sol: 'solana',
    algo: 'algorand',
    usdt: 'tether',
}

// Hardcoded fallback prices (last known, used if all APIs fail)
export const FALLBACK_PRICES = {
    btc: 95000,
    ltc: 85,
    bnb: 600,
    pol: 0.25,
    xrp: 2.2,
    doge: 0.17,
    eth: 1800,
    trx: 0.23,
    sol: 150,
    algo: 0.22,
    usdt: 1,
}

// Parts forge fee multiplier per rarity
export const FORGE_FEES: Record<string, number> = {
    uncommon: 0.1,
    rare: 0.15,
    epic: 0.2,
    legendary: 0.25,
}

// Parts crafting requirements (how many of current rarity to make next)
export const CRAFT_REQUIREMENTS: Record<string, number> = {
    uncommon: 3,   // 3 common  → 1 uncommon
    rare: 3,   // 3 uncommon → 1 rare
    epic: 3,   // 3 rare    → 1 epic
    legendary: 3,   // 3 epic    → 1 legendary
}

// Cache duration for crypto prices (5 minutes)
export const PRICE_CACHE_DURATION = 5 * 60 * 1000

// LocalStorage keys
export const LS_KEYS = {
    PARTS_PRICES: 'roller_toolkit_parts_prices',
    PRICE_CACHE: 'roller_toolkit_price_cache',
    THEME: 'roller_toolkit_theme',
    SIMULATOR_ROOMS: 'roller_toolkit_simulator_rooms',
} as const

// Pagination defaults
export const PAGE_SIZE = 20

// Admin path (hidden from public nav)
export const ADMIN_ROUTE = '/admin'