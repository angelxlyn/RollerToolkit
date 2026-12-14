// ============================================
// RollerToolkit — TypeScript Types
// ============================================

// ── Auth ──────────────────────────────────────
export interface AllowedUser {
    id: string
    email: string
    created_at: string
}

// ── Sets ──────────────────────────────────────
export interface SetLevel {
    miners: number | null
    power: number | null
    bonus: number | null
}

/** A RollerCoin set (from /api/storage/sets/list). */
export interface SetLevel {
    level: number
    condition_type: string      // "unique_miner"
    condition_amount: number    // different miners of the set needed
    bonus_power: number         // Gh/s added
    percent_power: number       // bonus % x100 (500 = 5%); levels stack
}
export interface MinerSet {
    id: string                  // RollerCoin set_id
    name: string
    levels: SetLevel[]
    rc_updated_at: string | null
    created_at: string
    updated_at: string
    deleted_at: string | null
}

// ── Miners ────────────────────────────────────
export interface RarityData {
    power: number | null
    bonus: number | null
    market_id: string | null
}

/** a merge recipe exactly as RollerCoin gives it (the key in MergeRecipes is the result's rarity) */
export interface MergeRecipe {
    result_id: string                    // the miner you craft (RollerCoin miner_id)
    miners: { id: string; count: number }[] // the miner(s) it needs
    parts: { id: string; count: number }[]  // the part(s) it needs: some recipes need 2 or 3 kinds (see PART_IDS)
    currency: string; price: number       // price in whole coins, as RollerCoin shows it (40 = 40 RLT)
    other?: string                        // any other kind of required item, "type:id:count|…" (normally none)
}
export type MergeRecipes = Partial<Record<'uncommon' | 'rare' | 'epic' | 'legendary' | 'unreal', MergeRecipe>>

export interface Miner {
    id: string
    name: string
    cell: number
    description: string
    tags: string[]
    sellable: boolean
    set_id: string | null
    /** rarities that count for the set (some sets only include e.g. the Legendary and Unreal versions); null = every rarity */
    set_rarities: string[] | null
    set?: MinerSet | null

    common: RarityData
    uncommon: RarityData
    rare: RarityData
    epic: RarityData
    legendary: RarityData
    unreal: RarityData
    legacy: RarityData

    recipes: MergeRecipes

    created_at: string
    updated_at: string
    deleted_at: string | null
}

// Raw DB row shape (flat columns from Supabase)
export interface MinerRow {
    id: string
    name: string
    cell: number
    description: string
    tags: string[]
    sellable: boolean
    set_id: string | null
    set_rarities?: string[] | null
    sort_order?: number | null

    common_power: number | null
    common_bonus: number | null
    common_market_id: string | null

    uncommon_power: number | null
    uncommon_bonus: number | null
    uncommon_market_id: string | null

    rare_power: number | null
    rare_bonus: number | null
    rare_market_id: string | null

    epic_power: number | null
    epic_bonus: number | null
    epic_market_id: string | null

    legendary_power: number | null
    legendary_bonus: number | null
    legendary_market_id: string | null

    unreal_power: number | null
    unreal_bonus: number | null
    unreal_market_id: string | null

    legacy_power: number | null
    legacy_bonus: number | null
    legacy_market_id: string | null

    recipes?: MergeRecipes | null

    created_at: string
    updated_at: string
    deleted_at: string | null
}

// ── Racks ─────────────────────────────────────
/** A RollerCoin rack (from set-info / room-config). */
export interface Rack {
    id: string                  // RollerCoin rack id (also the picture name)
    name: string
    cells: number               // miner cells (8 = 4 shelves of 2)
    bonus: number               // rack bonus % x100 (50 = 0.5%), on the miners placed on it
    set_id: string | null       // the set this rack belongs to
    released_at: string | null  // release date (YYYY-MM-DD)
    sellable?: boolean | null   // can be sold on the marketplace (null = not known)
    set?: Pick<MinerSet, 'id' | 'name'> | null
    created_at: string
    updated_at: string
    deleted_at: string | null
}

// ── Block Settings ────────────────────────────
export type CurrencyKey =
    | 'rlt' | 'rst' | 'btc' | 'ltc' | 'bnb'
    | 'pol' | 'xrp' | 'doge' | 'eth' | 'trx'
    | 'sol' | 'algo' | 'hmt' | 'usdt'

export const CURRENCY_ORDER: CurrencyKey[] = [
    'rlt', 'rst', 'btc', 'ltc', 'bnb',
    'pol', 'xrp', 'doge', 'eth', 'trx',
    'sol', 'algo', 'hmt', 'usdt',
]

export const IN_GAME_CURRENCIES: CurrencyKey[] = ['rlt', 'rst', 'hmt']

export const MARKET_CURRENCIES: CurrencyKey[] = [
    'btc', 'ltc', 'bnb', 'pol', 'xrp',
    'doge', 'eth', 'trx', 'sol', 'algo', 'usdt',
]

export interface BlockRewardRow {
    id: string
    league: string
    league_order: number
    rlt: number | null
    rst: number | null
    btc: number | null
    ltc: number | null
    bnb: number | null
    pol: number | null
    xrp: number | null
    doge: number | null
    eth: number | null
    trx: number | null
    sol: number | null
    algo: number | null
    hmt: number | null
    usdt: number | null
    updated_at: string
}

export interface BlockTimeRow {
    id: string
    league: string
    league_order: number
    rlt: number | null
    rst: number | null
    btc: number | null
    ltc: number | null
    bnb: number | null
    pol: number | null
    xrp: number | null
    doge: number | null
    eth: number | null
    trx: number | null
    sol: number | null
    algo: number | null
    hmt: number | null
    usdt: number | null
    updated_at: string
}

// ── Earnings Calculator ───────────────────────
export type PowerUnit = 'Gh/s' | 'Th/s' | 'Ph/s' | 'Eh/s'

export interface EarningsResult {
    currency: CurrencyKey
    perBlock: number
    perDay: number
    perMonth: number
    perYear: number
    usdPerDay: number | null  // null for in-game currencies
    blockTime: number
    reward: number
}

export interface CryptoPrices {
    btc: number
    ltc: number
    bnb: number
    pol: number
    xrp: number
    doge: number
    eth: number
    trx: number
    sol: number
    algo: number
    usdt: number
}

export type PriceSource = 'binance' | 'coingecko' | 'cached' | 'fallback'

export interface PriceData {
    prices: CryptoPrices
    source: PriceSource
    timestamp: number
    isStale: boolean
    /** % change per coin since today's open at 00:00 UTC ('utc-day'), or over the last 24h ('24h') */
    changes?: Partial<Record<keyof CryptoPrices, number>>
    changeBasis?: 'utc-day' | '24h'
}

// ── Parts Calculator ──────────────────────────
export type PartType = 'fan' | 'hashboard' | 'wire'
export type PartRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

export interface PartPrices {
    fan: Record<PartRarity, number>
    hashboard: Record<PartRarity, number>
    wire: Record<PartRarity, number>
}

export interface CraftResult {
    part: PartType
    targetRarity: PartRarity
    craftCost: number
    buyCost: number
    savings: number
    bestValue: 'craft' | 'buy'
}

// ── Room Simulator ────────────────────────────
export interface PlacedMiner {
    instanceId: string
    minerId: string
    rarity: string
    power: number
    bonus: number
}

export interface PlacedRack {
    instanceId: string
    rackId: string
    slotCount: number
    bonus: number
    miners: (PlacedMiner | null)[]
    setBonus: number
}

export interface SimulatorStats {
    totalRawPower: number
    totalBonus: number
    totalPower: number
    rackBonuses: { rackName: string; bonus: number }[]
    setBonuses: { setName: string; level: number; bonus: number; power: number }[]
}

// ── Videos ────────────────────────────────────
export interface Video {
    id: string
    title: string
    youtube_id: string
    order_index: number
    created_at: string
    deleted_at: string | null
}

// ── Parts Prices ──────────────────────────────
export interface PartsPrice {
    id: string
    data: PartPrices
    updated_at: string
}

// ── Sheets Config ─────────────────────────────
export interface SheetsConfig {
    id: string
    table_name: string
    sheet_id: string
    last_synced_at: string | null
    updated_at: string
}

// ── Change History ────────────────────────────
export type ChangeAction =
    | 'insert' | 'update' | 'delete'
    | 'sync' | 'push' | 'bulk_import'

export interface ChangeHistory {
    id: string
    table_name: string
    action: ChangeAction
    record_id: string | null
    record_name: string | null
    changed_by: string | null
    changes: Record<string, any>
    created_at: string
}

// ── UI Helpers ────────────────────────────────
export interface SelectOption<T = string> {
    label: string
    value: T
}

export interface PaginationState {
    page: number
    pageSize: number
    total: number
}

export type SortDirection = 'asc' | 'desc'

export interface SortState<T = string> {
    field: T
    direction: SortDirection
}

export type ToastType = 'success' | 'error' | 'warning' | 'info'

export interface Toast {
    id: string
    type: ToastType
    message: string
}