import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import {
  Calculator, Monitor, Merge, Search, PawPrint, CalendarDays, Heart, Sparkles, Palette, Trophy, Ticket, Newspaper,
  type LucideIcon,
} from 'lucide-react'

/**
 * Every app the desktop can open. Each app's code lives in its own folder
 * under src/apps; the desktop (src/desktop) only knows how to show it in a window.
 */
export type AppId =
  | 'earnings' | 'simulator' | 'merge' | 'miners'
  | 'hamsters' | 'events' | 'achievements' | 'season_pass' | 'blog' | 'support' | 'welcome' | 'personalize'

export interface AppDef {
  id: AppId
  title: string
  /** Shorter label under the desktop icon (defaults to title) */
  label?: string
  /** Shown while no custom icon image is in src/assets/desktop-icons */
  icon: LucideIcon
  /** Tile colours for the fallback icon */
  tint: string
  component: LazyExoticComponent<ComponentType>
  /** Preferred window size in px (clamped to the screen) */
  size: { w: number; h: number }
  /** Shown as a desktop shortcut */
  onDesktop: boolean
  /** Words the taskbar search also matches */
  keywords?: string
}

export const APPS: AppDef[] = [
  {
    id: 'earnings', title: 'Earnings Calculator', icon: Calculator, tint: 'from-fixed-violet-500 to-fixed-fuchsia-600',
    component: lazy(() => import('./earnings/EarningsCalculator')),
    size: { w: 1180, h: 820 }, onDesktop: true, keywords: 'income profit block league power',
  },
  {
    id: 'simulator', title: 'Room Simulator', icon: Monitor, tint: 'from-fixed-purple-500 to-indigo-600',
    component: lazy(() => import('./room-simulator/RoomSimulator')),
    size: { w: 1320, h: 860 }, onDesktop: true, keywords: 'room optimizer racks miners layout',
  },
  {
    id: 'merge', title: 'Merges', icon: Merge, tint: 'from-fixed-fuchsia-500 to-pink-600',
    component: lazy(() => import('./merge/Merge')),
    size: { w: 1180, h: 820 }, onDesktop: true, keywords: 'parts crafting forge merge miner miners craft',
  },
  {
    id: 'miners', title: 'Miner Collection', label: 'Miner Collection', icon: Search, tint: 'from-indigo-500 to-fixed-violet-600',
    component: lazy(() => import('./miner-collection/MinerCollection')),
    size: { w: 1100, h: 800 }, onDesktop: true, keywords: 'miner collection search database find description rarity',
  },
  {
    id: 'hamsters', title: 'Expedition', label: 'Expedition', icon: PawPrint, tint: 'from-amber-500 to-orange-600',
    component: lazy(() => import('./hamsters/HamstersApp')),
    size: { w: 1180, h: 800 }, onDesktop: true, keywords: 'hamster expedition pets sets survival',
  },
  {
    id: 'events', title: 'Events', icon: CalendarDays, tint: 'from-sky-500 to-fixed-violet-600',
    component: lazy(() => import('./events/EventsApp')),
    size: { w: 860, h: 760 }, onDesktop: true, keywords: 'event calendar',
  },
  {
    id: 'achievements', title: 'Achievements', icon: Trophy, tint: 'from-amber-400 to-yellow-600',
    component: lazy(() => import('./achievements/AchievementsApp')),
    size: { w: 760, h: 600 }, onDesktop: true, keywords: 'achievement badges trophies',
  },
  {
    id: 'season_pass', title: 'Season Pass', icon: Ticket, tint: 'from-fixed-fuchsia-500 to-fixed-violet-700',
    component: lazy(() => import('./season-pass/SeasonPassApp')),
    size: { w: 960, h: 740 }, onDesktop: true, keywords: 'season pass xp levels rewards',
  },
  {
    id: 'blog', title: 'RollerCoin Blog', label: 'RC Blog', icon: Newspaper, tint: 'from-cyan-500 to-fixed-violet-600',
    component: lazy(() => import('./blog/BlogApp')),
    size: { w: 1000, h: 760 }, onDesktop: true, keywords: 'blog news announcements updates guides posts articles',
  },
  {
    id: 'support', title: 'Support', icon: Heart, tint: 'from-pink-500 to-fixed-fuchsia-600',
    component: lazy(() => import('./support/SupportApp')),
    size: { w: 520, h: 680 }, onDesktop: true, keywords: 'donate help contact discord',
  },
  {
    id: 'welcome', title: 'About', label: 'About', icon: Sparkles, tint: 'from-fixed-purple-400 to-fixed-fuchsia-500',
    component: lazy(() => import('./welcome/WelcomeApp')),
    size: { w: 1100, h: 780 }, onDesktop: true, keywords: 'about welcome guide videos',
  },
  {
    id: 'personalize', title: 'Personalize', icon: Palette, tint: 'from-fixed-violet-500 to-fixed-purple-700',
    component: lazy(() => import('./personalize/PersonalizeApp')),
    size: { w: 760, h: 600 }, onDesktop: false, keywords: 'wallpaper background theme settings customize',
  },
]

export const APP_BY_ID = Object.fromEntries(APPS.map(a => [a.id, a])) as Record<AppId, AppDef>
export const isAppId = (v: unknown): v is AppId => typeof v === 'string' && v in APP_BY_ID

/** the choices for the app opened at start (desktop/prefs.ts PREF_START_APP): none, About, then every other app
 *  (not Personalize) */
export const START_OPTIONS: [string, string][] = [
  ['none', 'None'],
  ['welcome', APP_BY_ID.welcome.title],
  ...APPS.filter(a => a.id !== 'welcome' && a.id !== 'personalize').map(a => [a.id, a.title] as [string, string]),
]
