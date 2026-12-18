import type { PartType, PartRarity, PartPrices } from '../types'

// ============================================
// RollerToolkit — App Constants
// ============================================

// App info
export const APP_NAME = 'RollerToolkit'
export const APP_VERSION = '2.0.0'

// Navigation pages (public)
export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', path: '/' },
  { id: 'earnings', label: 'Earnings Calculator', path: '/earnings' },
  { id: 'parts', label: 'Merge', path: '/merge' },
  { id: 'simulator', label: 'Room Simulator', path: '/simulator' },
  { id: 'miners', label: 'Miner Collection', path: '/miners' },
] as const

// Admin route (not linked in public nav)
export const ADMIN_PATH = '/admin'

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
  PARTS_PRICES: 'rollertoolkit_parts_prices',
  PRICE_CACHE: 'rollertoolkit_price_cache',
  THEME: 'rollertoolkit_theme',
  SIMULATOR_ROOMS: 'rollertoolkit_simulator_rooms',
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

// RollerCoin's id for each part ("mutation component"): one per part type and rarity.
// Merge recipes name their part by this id. Picture: RC.partImage(id).
export const PART_IDS: Record<string, { part: PartType; rarity: PartRarity }> = {
  '61b3606767433d2dc58913a9': { part: 'hashboard', rarity: 'common' },
  '6319f840a8ce530569ef82b7': { part: 'hashboard', rarity: 'uncommon' },
  '61b35e3767433d2dc57f86a2': { part: 'hashboard', rarity: 'rare' },
  '6319fc56a8ce530569024d79': { part: 'hashboard', rarity: 'epic' },
  '6196289f67433d2dc53c0c5d': { part: 'hashboard', rarity: 'legendary' },
  '61b3604967433d2dc58893b0': { part: 'wire', rarity: 'common' },
  '6319f81fa8ce530569eee9dd': { part: 'wire', rarity: 'uncommon' },
  '61b35dcd67433d2dc57daca3': { part: 'wire', rarity: 'rare' },
  '6319f969a8ce530569f4b3e8': { part: 'wire', rarity: 'epic' },
  '6196281467433d2dc53872b3': { part: 'wire', rarity: 'legendary' },
  '61b35fea67433d2dc586f7fe': { part: 'fan', rarity: 'common' },
  '6319f7baa8ce530569ed16b9': { part: 'fan', rarity: 'uncommon' },
  '61b35dac67433d2dc57d1156': { part: 'fan', rarity: 'rare' },
  '6319f918a8ce530569f33dd5': { part: 'fan', rarity: 'epic' },
  '6196269b67433d2dc52e0130': { part: 'fan', rarity: 'legendary' },
}

export const PART_LABELS: Record<PartType, string> = {
  fan: 'Fan',
  wire: 'Wire',
  hashboard: 'Hashboard',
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
  epic: 'text-fixed-purple-400',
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
