import { useEffect, useState, useCallback } from 'react'
import { friendlyError } from '../lib/query'
import { loadBlockRows } from '../lib/blockData'
import type { BlockRewardRow, BlockTimeRow } from '../types'

export function useBlockSettings() {
    const [rewards, setRewards] = useState<BlockRewardRow[]>([])
    const [times, setTimes] = useState<BlockTimeRow[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            // a row per league, a column per currency (src/lib/blockData.ts)
            const rows = await loadBlockRows()
            setRewards(rows.rewards)
            setTimes(rows.times)
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { rewards, times, loading, error, refetch: fetch }
}
