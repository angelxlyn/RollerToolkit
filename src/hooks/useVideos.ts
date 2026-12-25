import { useEffect, useState, useCallback } from 'react'
import type { Video } from '../types'

/**
 * The "RollerCoin 101" videos on the About page: the YouTube playlist, oldest first, read through
 * /api/youtube/creator-videos?playlist=rc-101 (cached an hour). Adding or removing a video in the playlist on
 * YouTube updates the site by itself.
 */
export function useVideos() {
    const [videos, setVideos] = useState<Video[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const fetchVideos = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const r = await fetch('/api/youtube/creator-videos?playlist=rc-101', { signal: AbortSignal.timeout(15000) })
            const j = await r.json().catch(() => ({}))
            if (!r.ok || !Array.isArray(j.videos)) throw new Error('Couldn\'t load the videos right now.')
            // oldest first (the playlist lists the newest first): 101 before 102…
            setVideos([...(j.videos as { youtube_id: string; title: string }[])].reverse().map((v, i) => ({
                id: v.youtube_id, title: v.title, youtube_id: v.youtube_id, order_index: i, created_at: '', deleted_at: null,
            })))
        } catch (err) {
            setError(err instanceof Error && err.name !== 'TimeoutError' ? err.message : 'Couldn\'t load the videos right now.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => { fetchVideos() }, [fetchVideos])

    return { videos, loading, error, refetch: fetchVideos }
}
