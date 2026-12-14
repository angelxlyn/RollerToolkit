import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyError, queryTimeout } from '../lib/query'
import type { Achievement, AchievementLevel } from '../lib/rcAchievements'

export interface AchievementCategory {
  id: string
  label: string
  sort_order: number
}

interface AchievementRow {
  type: string
  category: string
  name: string
  unit: Achievement['unit']
  max_level: number
  levels: AchievementLevel[]
  sort_order: number
}

export function useAchievementCatalog() {
  const [categories, setCategories] = useState<AchievementCategory[]>([])
  const [achievements, setAchievements] = useState<Achievement[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [categoriesResult, achievementsResult] = await Promise.all([
        supabase
          .from('achievement_categories')
          .select('id, label, sort_order')
          .order('sort_order', { ascending: true })
          .abortSignal(queryTimeout()),
        supabase
          .from('achievements')
          .select('type, category, name, unit, max_level, levels, sort_order')
          .order('sort_order', { ascending: true })
          .abortSignal(queryTimeout()),
      ])
      if (categoriesResult.error) throw categoriesResult.error
      if (achievementsResult.error) throw achievementsResult.error

      const categoryRows = (categoriesResult.data ?? []) as AchievementCategory[]
      const achievementRows = (achievementsResult.data ?? []) as AchievementRow[]
      if (categoryRows.length === 0 || achievementRows.length === 0) {
        throw new Error('The achievement catalog is empty in Supabase.')
      }

      const categoryIds = new Set(categoryRows.map(category => category.id))
      if (achievementRows.some(row => !categoryIds.has(row.category) || !Array.isArray(row.levels))) {
        throw new Error('The achievement catalog contains invalid entries.')
      }

      setCategories(categoryRows)
      setAchievements(achievementRows.map(({ max_level, sort_order: _sortOrder, ...row }) => ({
        ...row,
        maxLevel: max_level,
      })))
    } catch (err) {
      setError(friendlyError(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetch() }, [fetch])

  return { categories, achievements, loading, error, refetch: fetch }
}
