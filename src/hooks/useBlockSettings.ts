import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import type { BlockRewardRow, BlockTimeRow } from '../types'

export function useBlockSettings() {
    const [rewards, setRewards] = useState<BlockRewardRow[]>([])
    const [times, setTimes] = useState<BlockTimeRow[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)

        const [rewardsRes, timesRes] = await Promise.all([
            supabase
                .from('block_rewards')
                .select('*')
                .order('league_order', { ascending: true }),
            supabase
                .from('block_times')
                .select('*')
                .order('league_order', { ascending: true }),
        ])

        if (rewardsRes.error) {
            setError(rewardsRes.error.message)
        } else if (timesRes.error) {
            setError(timesRes.error.message)
        } else {
            setRewards(rewardsRes.data as BlockRewardRow[])
            setTimes(timesRes.data as BlockTimeRow[])
        }
        setLoading(false)
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { rewards, times, loading, error, refetch: fetch }
}