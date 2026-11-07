import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { queryTimeout, friendlyError } from '../lib/query'
import type { MinerSet } from '../types'

export function useSets() {
    const [sets, setSets] = useState<MinerSet[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const { data, error: err } = await supabase
                .from('sets')
                .select('*')
                .is('deleted_at', null)
                .order('name', { ascending: true })
                .abortSignal(queryTimeout())
            if (err) throw err
            setSets((data ?? []) as MinerSet[])
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { sets, loading, error, refetch: fetch }
}
