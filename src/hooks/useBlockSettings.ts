import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { queryTimeout, friendlyError } from '../lib/query'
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
            const [rewardsRes, timesRes] = await Promise.all([
                supabase
                    .from('block_rewards')
                    .select('*')
                    .order('league_order', { ascending: true })
                    .abortSignal(queryTimeout()),
                supabase
                    .from('block_times')
                    .select('*')
                    .order('league_order', { ascending: true })
                    .abortSignal(queryTimeout()),
            ])
            if (rewardsRes.error) throw rewardsRes.error
            if (timesRes.error) throw timesRes.error
            setRewards((rewardsRes.data ?? []) as BlockRewardRow[])
            setTimes((timesRes.data ?? []) as BlockTimeRow[])
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { rewards, times, loading, error, refetch: fetch }
}
