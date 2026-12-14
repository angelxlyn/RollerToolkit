import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError, queryTimeout } from '../lib/query'
import type { LeagueCatalogEntry } from '../lib/leagues'

export function useLeagues() {
  const [leagues, setLeagues] = useState<LeagueCatalogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: queryError } = await supabase
        .from('leagues')
        .select('id, name, min_power_gh, sort_order')
        .order('sort_order', { ascending: true })
        .abortSignal(queryTimeout())
      if (queryError) throw queryError
      if (!data?.length) throw new Error('No leagues are configured in Supabase.')
      setLeagues(data.map(row => ({ ...row, min_power_gh: Number(row.min_power_gh) })))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  return { leagues, loading, error, refetch: fetch }
}
