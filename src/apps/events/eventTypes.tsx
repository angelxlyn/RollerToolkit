import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import { CalendarDays, TrendingUp, Puzzle, Flame, Droplets, Flag, Vote, Trophy, PawPrint, Snowflake, Building2, type LucideIcon } from 'lucide-react'

/** One event, from RollerCoin's live schedule and/or the admin's saved data. */
export interface EventItem {
  id: string
  type: string
  name: string
  start: string | null
  end: string | null
  path: string | null
  /** saved by an admin (event_data.data), shape depends on the type */
  data: unknown | null
}

export interface DetailProps { event: EventItem; now: number }

import { FREON_BACKGROUND } from './details/FreonBanner'

interface EventKind {
  match: RegExp
  label: string
  icon: LucideIcon
  tint: string
  /** a picture for the header icon instead of the lucide icon (Freon's own) */
  image?: string | null
  /** a pattern behind the whole event box (Freon's) */
  background?: string | null
  /** the narrowest the detailed view gets (px): a smaller window scrolls it sideways instead of squeezing it */
  minWidth?: number
  /** detailed view; types without one get the basic view */
  Detail?: LazyExoticComponent<ComponentType<DetailProps>>
}

/**
 * Every event type the app knows. New RollerCoin event types still show
 * (name, countdown, link) through the fallback until a detailed view is added here.
 */
const KINDS: EventKind[] = [
  { match: /progression/i, label: 'Progression', icon: TrendingUp, tint: 'from-fixed-violet-500 to-fixed-fuchsia-600', minWidth: 820, Detail: lazy(() => import('./details/ProgressionDetail')) },
  { match: /puzzle/i, label: 'Puzzle', icon: Puzzle, tint: 'from-emerald-500 to-teal-600', minWidth: 820, Detail: lazy(() => import('./details/PuzzleDetail')) },
  { match: /burn|system_?sales/i, label: 'Burning', /* RollerCoin's type for it is "system_sales" */ icon: Flame, tint: 'from-orange-500 to-red-600', minWidth: 820, Detail: lazy(() => import('./details/BurningDetail')) },
  { match: /resource_?well/i, label: 'Resource Well', icon: Droplets, tint: 'from-cyan-500 to-blue-600' },
  { match: /race/i, label: 'Race', icon: Flag, tint: 'from-sky-500 to-indigo-600', Detail: lazy(() => import('./details/RaceDetail')) },
  // RollerCoin's API calls the puzzle event "spin_event"
  { match: /spin/i, label: 'Puzzle', icon: Puzzle, tint: 'from-emerald-500 to-teal-600', minWidth: 820, Detail: lazy(() => import('./details/PuzzleDetail')) },
  { match: /voting/i, label: 'Voting', icon: Vote, tint: 'from-amber-500 to-orange-600' },
  { match: /season/i, label: 'Season', icon: Trophy, tint: 'from-yellow-500 to-amber-600' },
  { match: /expedition/i, label: 'Expedition', icon: PawPrint, tint: 'from-amber-500 to-orange-600' },
  { match: /freon/i, label: 'Freon', icon: Snowflake, tint: 'from-cyan-400 to-sky-600', background: FREON_BACKGROUND, Detail: lazy(() => import('./details/FreonDetail')) },
  { match: /grand_?building/i, label: 'Grand Building', icon: Building2, tint: 'from-stone-500 to-amber-700' },
]

const titleCase = (t: string) => t.replace(/_event$/, '').replace(/[_-]/g, ' ').replace(/\b\w/g, c => c.toUpperCase()) || 'Event'

export function kindOf(type: string): Omit<EventKind, 'match'> {
  return KINDS.find(k => k.match.test(type)) ?? { label: titleCase(type), icon: CalendarDays, tint: 'from-slate-500 to-slate-700' }
}
