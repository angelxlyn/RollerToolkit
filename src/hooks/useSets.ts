import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import type { MinerSet } from '../types'

export function useSets() {
    const [sets, setSets] = useState<MinerSet[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        const { data, error: err } = await supabase
            .from('sets')
            .select('*')
            .is('deleted_at', null)
            .order('name', { ascending: true })

        if (err) {
            setError(err.message)
        } else {
            setSets(data as MinerSet[])
        }
        setLoading(false)
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { sets, loading, error, refetch: fetch }
}