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

export function useMiners() {
    const [miners, setMiners] = useState<Miner[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            let allRows: MinerRow[] = []
            let page = 0
            const limit = 1000
            let hasMore = true

            while (hasMore) {
                const from = page * limit
                const to = from + limit - 1
                const { data, error: err } = await supabase
                    .from('miners')
                    .select('*')
                    .is('deleted_at', null)
                    .order('sort_order', { ascending: true, nullsFirst: false })
                    .order('name', { ascending: true })
                    .range(from, to)
                    .abortSignal(queryTimeout())

                if (err) {
                    throw err
                }

                if (data && data.length > 0) {
                    allRows = [...allRows, ...data as MinerRow[]]
                    if (data.length < limit) {
                        hasMore = false
                    } else {
                        page++
                    }
                } else {
                    hasMore = false
                }
            }
            setMiners(allRows.map(rowToMiner))
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { miners, loading, error, refetch: fetch }
}