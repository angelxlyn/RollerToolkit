import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { rcImg } from './rcImage'
import { CURRENCIES } from '../constants/currencies'

// Tailwind class merging utility
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}

// Format large numbers (e.g. 1500000 → 1.5 Mh/s)
export function formatPower(gh: number): string {
    if (gh >= 1_000_000_000_000_000) return `${(gh / 1_000_000_000_000_000).toFixed(2)} Yh/s`
    if (gh >= 1_000_000_000_000) return `${(gh / 1_000_000_000_000).toFixed(2)} Zh/s`
    if (gh >= 1_000_000_000) return `${(gh / 1_000_000_000).toFixed(2)} Eh/s`
    if (gh >= 1_000_000) return `${(gh / 1_000_000).toFixed(2)} Ph/s`
    if (gh >= 1_000) return `${(gh / 1_000).toFixed(2)} Th/s`
    if (gh >= 1) return `${gh.toFixed(2)} Gh/s`
    return `${(gh * 1000).toFixed(2)} Mh/s`
}

/** a fixed-decimals number without the extra zeros it ends with, keeping at least 2 decimals: 1.3900 -> 1.39, 175.0000 -> 175.00, 0.0030 -> 0.003 */
function trimZeros(text: string): string {
    const [whole, frac = ''] = text.split('.')
    return `${whole}.${frac.replace(/0+$/, '').padEnd(2, '0')}`
}
const isZero = (text: string) => /^0\.0+$/.test(text)

/**
 * Long runs of zeros after the point written with a small count, like crypto sites do: 0.00000036 -> 0.0₆36
 * (the small number is how many zeros come after the point). Four or more zeros only; anything else is left as it is.
 */
export function subZeros(text: string): string {
    const m = text.match(/^(<?)0\.(0{4,})(\d+)$/)
    if (!m) return text
    const sub = String(m[2].length).replace(/\d/g, d => '₀₁₂₃₄₅₆₇₈₉'[Number(d)])
    return `${m[1]}0.0${sub}${m[3]}`
}

// Format crypto amounts with smart decimal places (zeros at the end left off; long runs of zeros as 0.0₆36)
export function formatCrypto(amount: number, symbol: string): string {
    return subZeros(formatCryptoPlain(amount, symbol))
}
/** formatCrypto without the small zero count (for places that need plain digits) */
export function formatCryptoPlain(amount: number, symbol: string): string {
    const upperSymbol = symbol.toUpperCase()
    let places = 4                                                         // default
    const inGame = CURRENCIES.some(c => c.inGame && c.symbol.toUpperCase() === upperSymbol)
    if (inGame) places = amount < 1 ? 4 : 2   // in-game currencies
    else if (upperSymbol === 'BTC') places = 8
    else if (upperSymbol === 'ETH') places = 6
    const text = trimZeros(amount.toFixed(places))
    if (!isZero(text) || amount <= 0) return text
    // too small for those decimals: more of them (3 significant digits), down to the coin's own smallest unit
    const most = inGame || upperSymbol === 'USDT' ? 6 : upperSymbol === 'BTC' ? 10 : 8
    const small = trimZeros(amount.toFixed(Math.min(most, Math.max(places, 2 - Math.floor(Math.log10(amount))))))
    return !isZero(small) ? small : `<${(1 / 10 ** most).toFixed(most)}`
}

// Format USD values (cents always shown from $1 up; smaller amounts without zeros at the end)
export function formatUSD(amount: number): string {
    // full amount with thousands separators: $3,300.12 (no K / M)
    if (amount >= 1) return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    if (amount >= 0.01) return `$${trimZeros(amount.toFixed(4))}`
    const text = trimZeros(amount.toFixed(8))
    return isZero(text) && amount > 0 ? '<$0.00000001' : `$${text}`
}

// Format percentage
export function formatPercent(value: number): string {
    return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

// Slugify a string (for IDs)
export function slugify(str: string): string {
    return str
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
}

// Capitalize first letter
export function capitalize(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1)
}

// Truncate long text
export function truncate(str: string, length: number): string {
    return str.length > length ? `${str.slice(0, length)}...` : str
}

// Debounce function
export function debounce<T extends (...args: any[]) => any>(
    fn: T,
    delay: number
): (...args: Parameters<T>) => void {
    let timer: ReturnType<typeof setTimeout>
    return (...args) => {
        clearTimeout(timer)
        timer = setTimeout(() => fn(...args), delay)
    }
}

// Parse power input string to Gh/s number
// e.g. "1.5 Th/s" → 1500, "500 Gh/s" → 500
export function parsePowerToGh(value: string): number {
    const match = value.trim().match(/^([\d.]+)\s*(Gh|Th|Ph|Eh|Zh|Yh)?/i)
    if (!match) return 0
    const num = parseFloat(match[1])
    const unit = (match[2] || 'Gh').toLowerCase()
    switch (unit) {
        case 'yh': return num * 1_000_000_000_000_000
        case 'zh': return num * 1_000_000_000_000
        case 'eh': return num * 1_000_000_000
        case 'ph': return num * 1_000_000
        case 'th': return num * 1_000
        default: return num
    }
}

// RollerCoin image URLs
/** coin icons pasted in src/assets/coins, by file name without the extension */
const LOCAL_COINS: Record<string, string> = Object.fromEntries(
    Object.entries(import.meta.glob('../assets/coins/*.{svg,png,webp}', { eager: true, import: 'default' }) as Record<string, string>)
        .map(([path, url]) => [path.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]),
)

export const RC = {
    // imageId = the miner's RollerCoin `filename` (a few contain & ! ’ or non-Latin letters, so encode it)
    minerImage: (imageId: string) =>
        rcImg(`https://static.rollercoin.com/static/img/market/miners/${encodeURI(imageId)}.gif`),

    // Some miners only have a static picture
    minerImagePng: (imageId: string) =>
        rcImg(`https://static.rollercoin.com/static/img/market/miners/${encodeURI(imageId)}.png`),

    rackImage: (id: string) =>
        rcImg(`https://static.rollercoin.com/static/img/market/racks/${id}.png`),

    minerMarket: (marketId: string) =>
        `https://rollercoin.com/marketplace/buy/miner/${marketId}`,

    rackMarket: (id: string) =>
        `https://rollercoin.com/marketplace/buy/rack/${id}`,

    /** a part's marketplace page (commons aren't sold) */
    partMarket: (id: string) =>
        `https://rollercoin.com/marketplace/buy/mutation_component/${id}`,

    rarityIcon: (level: number) =>
        rcImg(`https://rollercoin.com/static/img/storage/rarity_icons/level_${level}.png`),

    legacyIcon: () =>
        rcImg(`https://productionassets.rollercoin.com/main-app/c44c5a724873d7f236a0d5193ee5c4aa/assets/img/D_5qvuWhkX-PFUFKeh0mq.png`),

    // the icons in assets/coins (btc.svg, rlt.svg, …) first; RollerCoin's wallet icon for any other coin
    currencyIcon: (symbol: string) => {
        const s = symbol.toLowerCase();
        const iconName = s === 'pol' ? 'matic' : s;
        return LOCAL_COINS[iconName] ?? rcImg(`https://rollercoin.com/static/img/wallet/${encodeURIComponent(iconName)}.svg`);
    },

    partImage: (id: string) =>
        rcImg(`https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png`),
}

// Rarity config
export const RARITIES = [
    { key: 'common', label: 'Common', level: 1, color: 'text-slate-300', bg: 'bg-slate-700' },
    { key: 'uncommon', label: 'Uncommon', level: 2, color: 'text-green-400', bg: 'bg-green-900' },
    { key: 'rare', label: 'Rare', level: 3, color: 'text-blue-400', bg: 'bg-blue-900' },
    { key: 'epic', label: 'Epic', level: 4, color: 'text-fixed-purple-400', bg: 'bg-fixed-purple-900' },
    { key: 'legendary', label: 'Legendary', level: 5, color: 'text-amber-400', bg: 'bg-amber-900' },
    { key: 'unreal', label: 'Unreal', level: 6, color: 'text-red-400', bg: 'bg-red-900' },
    { key: 'legacy', label: 'Legacy', level: 0, color: 'text-rose-300', bg: 'bg-rose-950' },
] as const

export type RarityKey = typeof RARITIES[number]['key']

// Get rarity config by key
export function getRarity(key: string) {
    return RARITIES.find(r => r.key === key) ?? RARITIES[0]
}

// Copy text to clipboard
export async function copyToClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text)
        return true
    } catch {
        return false
    }
}

// Sleep utility for async flows
export const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** Gh/s → a readable SI hashrate (3 decimals, Gh/Th/Ph/Eh/Zh/Yh). */
export function formatHashrate(gh: number): string {
  if (!gh || gh <= 0) return '0 Gh/s'
  if (gh >= 1e15) return `${(gh / 1e15).toFixed(3)} Yh/s`
  if (gh >= 1e12) return `${(gh / 1e12).toFixed(3)} Zh/s`
  if (gh >= 1e9) return `${(gh / 1e9).toFixed(3)} Eh/s`
  if (gh >= 1e6) return `${(gh / 1e6).toFixed(3)} Ph/s`
  if (gh >= 1e3) return `${(gh / 1e3).toFixed(3)} Th/s`
  // Gh/s is the base unit: no padded decimals (1 Gh/s, not 1.000 Gh/s)
  return `${Number(gh.toFixed(3)).toLocaleString()} Gh/s`
}

/** whether this rarity of a miner counts for its set (some sets only include the higher rarities) */
export function inSet(m: { set_id: string | null; set_rarities?: string[] | null }, rarity: string): boolean {
  return !!m.set_id && (!m.set_rarities || m.set_rarities.includes(rarity))
}
