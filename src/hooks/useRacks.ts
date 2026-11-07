import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { queryTimeout, friendlyError } from '../lib/query'
import type { Rack } from '../types'

export function useRacks() {
    const [racks, setRacks] = useState<Rack[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const { data, error: err } = await supabase
                .from('racks')
                .select('*, set:sets(id, name)')
                .is('deleted_at', null)
                .order('name', { ascending: true })
                .abortSignal(queryTimeout())
            if (err) throw err
            setRacks((data ?? []) as Rack[])
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { racks, loading, error, refetch: fetch }
}
