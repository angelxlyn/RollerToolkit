import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { queryTimeout, friendlyError } from '../lib/query'
import type { Miner, MinerRow } from '../types'

// Convert flat DB row to nested Miner shape
function rowToMiner(row: MinerRow): Miner {
    return {
        id: row.id,
        name: row.name,
        cell: row.cell,
        description: row.description,
        tags: row.tags ?? [],
        sellable: row.sellable,
        set_id: row.set_id,
        set_rarities: row.set_rarities?.length ? row.set_rarities : null,

        common: { power: row.common_power, bonus: row.common_bonus, market_id: row.common_market_id },
        uncommon: { power: row.uncommon_power, bonus: row.uncommon_bonus, market_id: row.uncommon_market_id },
        rare: { power: row.rare_power, bonus: row.rare_bonus, market_id: row.rare_market_id },
        epic: { power: row.epic_power, bonus: row.epic_bonus, market_id: row.epic_market_id },
        legendary: { power: row.legendary_power, bonus: row.legendary_bonus, market_id: row.legendary_market_id },
        unreal: { power: row.unreal_power, bonus: row.unreal_bonus, market_id: row.unreal_market_id },
        legacy: { power: row.legacy_power, bonus: row.legacy_bonus, market_id: row.legacy_market_id },

        recipes: row.recipes ?? {},

        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
    }
}

/*
 * The miner list is big (about 3 MB, most of it merge recipes) and several apps need it. So it's downloaded once
 * and kept: in memory for this visit (every app shares it), and in the browser (IndexedDB) for the next visits.
 * Before using a kept copy, one tiny query asks how many miners there are and when one last changed (a database
 * trigger keeps updated_at current); only if that differs is the whole list downloaded again.
 */
const CACHE_VERSION = 1                     // raise when the row shape changes, so old copies aren't used
const IDB_NAME = 'rollertoolkit', IDB_STORE = 'cache', IDB_KEY = 'miners'

function idb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(IDB_NAME, 1)
        req.onupgradeneeded = () => { req.result.createObjectStore(IDB_STORE) }
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
    })
}
async function idbGet<T>(key: string): Promise<T | undefined> {
    try {
        const db = await idb()
        return await new Promise<T | undefined>((resolve, reject) => {
            const r = db.transaction(IDB_STORE, 'readonly').objectStore(IDB_STORE).get(key)
            r.onsuccess = () => resolve(r.result as T | undefined)
            r.onerror = () => reject(r.error)
        })
    } catch { return undefined }              // private mode / storage off: just download
}
async function idbSet(key: string, value: unknown) {
    try {
        const db = await idb()
        db.transaction(IDB_STORE, 'readwrite').objectStore(IDB_STORE).put(value, key)
    } catch { /* storage full or off: the next visit downloads again */ }
}

interface SavedMiners { v: number; stamp: string; rows: MinerRow[] }
let memo: { stamp: string; miners: Miner[] } | null = null
let inflight: Promise<Miner[]> | null = null

/** how many miners there are and when one last changed: tiny, and it changes whenever the list does */
async function currentStamp(): Promise<string> {
    const { data, count, error } = await supabase.from('miners').select('updated_at', { count: 'exact' })
        .is('deleted_at', null).order('updated_at', { ascending: false }).limit(1).abortSignal(queryTimeout())
    if (error) throw error
    return `${count ?? 0}|${(data?.[0] as { updated_at?: string } | undefined)?.updated_at ?? ''}`
}

async function downloadAll(): Promise<MinerRow[]> {
    let allRows: MinerRow[] = []
    const limit = 1000
    for (let page = 0; ; page++) {
        const from = page * limit
        const { data, error: err } = await supabase
            .from('miners')
            .select('*')
            .is('deleted_at', null)
            .order('sort_order', { ascending: true, nullsFirst: false })
            .order('name', { ascending: true })
            .range(from, from + limit - 1)
            .abortSignal(queryTimeout())
        if (err) throw err
        allRows = allRows.concat((data ?? []) as MinerRow[])
        if (!data || data.length < limit) break
    }
    return allRows
}

/** the miners: the kept copy when it's still current, else a fresh download (force: always download) */
async function loadMiners(force: boolean): Promise<Miner[]> {
    const stamp = await currentStamp()
    if (!force && memo?.stamp === stamp) return memo.miners
    if (!force) {
        const saved = await idbGet<SavedMiners>(IDB_KEY)
        if (saved?.v === CACHE_VERSION && saved.stamp === stamp && Array.isArray(saved.rows)) {
            memo = { stamp, miners: saved.rows.map(rowToMiner) }
            return memo.miners
        }
    }
    const rows = await downloadAll()
    memo = { stamp, miners: rows.map(rowToMiner) }
    idbSet(IDB_KEY, { v: CACHE_VERSION, stamp, rows } satisfies SavedMiners)
    return memo.miners
}

export function useMiners() {
    const [miners, setMiners] = useState<Miner[]>(() => memo?.miners ?? [])
    const [loading, setLoading] = useState(!memo)
    const [error, setError] = useState<string | null>(null)

    // refetch (after an admin edit) always downloads; opening an app uses the kept copy when it's current
    const load = useCallback(async (force = false) => {
        if (!memo) setLoading(true)
        setError(null)
        try {
            // apps opening at the same moment share one check / download
            const p = force ? loadMiners(true) : (inflight ??= loadMiners(false).finally(() => { inflight = null }))
            setMiners(await p)
        } catch (err) {
            if (!memo) setError(friendlyError(err))   // a failed check with a list already on screen: keep showing it
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { load() }, [load])

    return { miners, loading, error, refetch: useCallback(() => load(true), [load]) }
}
