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

// Coins: display config, price ids, RollerCoin codes… all from the one coin list
export { CURRENCY_CONFIG, BINANCE_SYMBOLS, COINGECKO_IDS, MIN_WITHDRAWALS } from './currencies'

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

// RollerCoin's id for each part ("mutation component"): one per part type and rarity. The built-in list: the "parts"
// table (admin → Merges → Parts, or the merges sheet's parts / forge tabs) replaces it when the site opens (src/lib/partsLoader.ts).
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

// a copy per part, so the parts table can change one part's numbers (src/lib/partsLoader.ts fills these in place)
const converterCopy = () => Object.fromEntries(Object.entries(STANDARD_CONVERTER).map(([r, c]) => [r, { ...c }])) as Record<Exclude<PartRarity, 'common'>, PartConverter>
export const CONVERTERS: Record<PartType, Record<Exclude<PartRarity, 'common'>, PartConverter>> = {
  fan: converterCopy(),
  wire: converterCopy(),
  hashboard: converterCopy(),
}

// Forge level → discount on parts & merge fees (the forge_levels table replaces these when the site opens)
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
