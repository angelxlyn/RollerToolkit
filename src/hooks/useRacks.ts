import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import type { Rack } from '../types'

export function useRacks() {
    const [racks, setRacks] = useState<Rack[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        const { data, error: err } = await supabase
            .from('racks')
            .select('*, set:sets(id, name)')
            .is('deleted_at', null)
            .order('name', { ascending: true })

        if (err) {
            setError(err.message)
        } else {
            setRacks(data as Rack[])
        }
        setLoading(false)
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { racks, loading, error, refetch: fetch }
}