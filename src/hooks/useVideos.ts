import { useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import type { Video } from '../types'

export function useVideos() {
    const [videos, setVideos] = useState<Video[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetch = useCallback(async () => {
        setLoading(true)
        setError(null)
        const { data, error: err } = await supabase
            .from('videos')
            .select('*')
            .is('deleted_at', null)
            .order('order_index', { ascending: true })

        if (err) {
            setError(err.message)
        } else {
            setVideos(data as Video[])
        }
        setLoading(false)
    }, [])

    useEffect(() => { fetch() }, [fetch])

    return { videos, loading, error, refetch: fetch }
}