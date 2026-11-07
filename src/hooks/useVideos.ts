import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { queryTimeout, friendlyError } from '../lib/query'
import type { Video } from '../types'

export function useVideos() {
    const [videos, setVideos] = useState<Video[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const { data, error: err } = await supabase
                .from('videos')
                .select('*')
                .is('deleted_at', null)
                .order('order_index', { ascending: true })
                .abortSignal(queryTimeout())
            if (err) throw err
            setVideos((data ?? []) as Video[])
        } catch (err) {
            setError(friendlyError(err))
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { videos, loading, error, refetch: fetch }
}
