import type { PartType, PartRarity, PartPrices } from '../types'

// ============================================
// RollerCoin Toolkit — App Constants
// ============================================

// App info
export const APP_NAME = 'Roller Toolkit'
export const APP_VERSION = '2.0.0'

// Navigation pages (public)
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', path: '/' },
  { id: 'earnings', label: 'Earnings Calculator', path: '/earnings' },
  { id: 'parts', label: 'Merge', path: '/merge' },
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

export const LEAGUE_IMAGES: Record<League, string> = {
  'BRONZE I': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d687.png',
  'BRONZE II': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d686.png',
  'BRONZE III': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d685.png',
  'SILVER I': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d684.png',
  'SILVER II': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d683.png',
  'SILVER III': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d682.png',
  'GOLD I': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d681.png',
  'GOLD II': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d680.png',
  'GOLD III': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67f.png',
  'PLATINUM I': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67e.png',
  'PLATINUM II': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67d.png',
  'PLATINUM III': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67c.png',
  'DIAMOND I': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67b.png',
  'DIAMOND II': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d67a.png',
  'DIAMOND III': 'https://static.rollercoin.com/static/img/icons/leagues/68af01ce48490927df92d679.png',
}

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
  pol: 'POLUSDT',     // POL (ex-MATIC); MATICUSDT stopped trading after the migration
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
  pol: 'polygon-ecosystem-token', // POL (ex-MATIC)
  xrp: 'ripple',
  doge: 'dogecoin',
  eth: 'ethereum',
  trx: 'tron',
  sol: 'solana',
  algo: 'algorand',
  usdt: 'tether',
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
  uncommon: 50,   // 50 common  → 1 uncommon
  rare: 20,   // 20 uncommon → 1 rare
  epic: 10,   // 10 rare    → 1 epic
  legendary: 5,   // 5 epic    → 1 legendary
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
// ============================================
// Parts & Crafting
// ============================================

export const PART_TYPES: PartType[] = ['fan', 'wire', 'hashboard']

export const RARITIES: PartRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary']

export const PART_LABELS: Record<PartType, string> = {
  fan: 'Fans',
  wire: 'Wires',
  hashboard: 'Hashboards',
}

export const RARITY_LABELS: Record<PartRarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
}

export const RARITY_COLORS: Record<PartRarity, string> = {
  common: 'text-slate-400',
  uncommon: 'text-emerald-400',
  rare: 'text-blue-400',
  epic: 'text-purple-400',
  legendary: 'text-amber-400',
}

export interface PartConverter {
  requiredParts: number
  mergeFee: number
}

const STANDARD_CONVERTER: Record<Exclude<PartRarity, 'common'>, PartConverter> = {
  uncommon: { requiredParts: 50, mergeFee: 0.005 },
  rare: { requiredParts: 20, mergeFee: 0.015 },
  epic: { requiredParts: 10, mergeFee: 0.035 },
  legendary: { requiredParts: 5, mergeFee: 0.15 },
}

export const CONVERTERS: Record<PartType, Record<Exclude<PartRarity, 'common'>, PartConverter>> = {
  fan: STANDARD_CONVERTER,
  wire: STANDARD_CONVERTER,
  hashboard: STANDARD_CONVERTER,
}

// Forge level → discount on parts & merge fees
export const FORGE_DISCOUNTS: Record<number, number> = {
  1: 0,
  2: 0.05,
  3: 0.1,
  4: 0.15,
  5: 0.2,
}

const ZERO_PRICES: Record<PartRarity, number> = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }

export const DEFAULT_PRICES: PartPrices = {
  fan: { ...ZERO_PRICES },
  wire: { ...ZERO_PRICES },
  hashboard: { ...ZERO_PRICES },
}

// ============================================
// League power ranges (min Gh/s). A league's real maximum is the next
// league's minimum minus 1 Gh/s (Bronze I tops out at 24,999,999 Gh/s).
// ============================================
export const LEAGUE_RANGES: { name: string; minGh: number }[] = [
  { name: 'Bronze I',     minGh: 0 },
  { name: 'Bronze II',    minGh: 25e6 },     // 25 Ph/s
  { name: 'Bronze III',   minGh: 50e6 },
  { name: 'Silver I',     minGh: 100e6 },
  { name: 'Silver II',    minGh: 150e6 },
  { name: 'Silver III',   minGh: 250e6 },
  { name: 'Gold I',       minGh: 650e6 },
  { name: 'Gold II',      minGh: 1.5e9 },    // 1.5 Eh/s
  { name: 'Gold III',     minGh: 3.5e9 },
  { name: 'Platinum I',   minGh: 16e9 },
  { name: 'Platinum II',  minGh: 50e9 },
  { name: 'Platinum III', minGh: 100e9 },
  { name: 'Diamond I',    minGh: 200e9 },
  { name: 'Diamond II',   minGh: 375e9 },
  { name: 'Diamond III',  minGh: 650e9 },
  { name: 'Titan I',      minGh: 1.15e12 },  // 1.15 Zh/s
  { name: 'Titan II',     minGh: 2.16e12 },
  { name: 'Titan III',    minGh: 4e12 },
  { name: 'Emerald I',    minGh: 13e12 },
  { name: 'Emerald II',   minGh: 25e12 },
  { name: 'Emerald III',  minGh: 70e12 },
  { name: 'Legend',       minGh: 1e15 },     // 1 Yh/s
]

/** Highest power (Gh/s) a player can have and still be in this league; Infinity for the top league. */
export function leagueMaxGh(name: string): number {
  const i = LEAGUE_RANGES.findIndex(l => l.name.toLowerCase() === name.toLowerCase())
  if (i < 0 || i === LEAGUE_RANGES.length - 1) return Infinity
  return LEAGUE_RANGES[i + 1].minGh - 1
}

/** League a given total power falls into. */
export function leagueForPower(gh: number): string {
  let found = LEAGUE_RANGES[0].name
  for (const l of LEAGUE_RANGES) if (gh >= l.minGh) found = l.name
  return found
}
