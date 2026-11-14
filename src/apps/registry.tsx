import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import {
  Calculator, Monitor, Merge, Search, PawPrint, CalendarDays, Heart, Sparkles, Palette,
  type LucideIcon,
} from 'lucide-react'

/**
 * Every app the desktop can open. Each app's code lives in its own folder
 * under src/apps; the desktop (src/desktop) only knows how to show it in a window.
 */
export type AppId =
  | 'earnings' | 'simulator' | 'merge' | 'miners'
  | 'hamsters' | 'events' | 'support' | 'welcome' | 'personalize'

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
    id: 'earnings', title: 'Earnings Calculator', icon: Calculator, tint: 'from-violet-500 to-fuchsia-600',
    component: lazy(() => import('./earnings/EarningsCalculator')),
    size: { w: 1180, h: 820 }, onDesktop: true, keywords: 'income profit block league power',
  },
  {
    id: 'simulator', title: 'Room Simulator', icon: Monitor, tint: 'from-purple-500 to-indigo-600',
    component: lazy(() => import('./room-simulator/RoomSimulator')),
    size: { w: 1320, h: 860 }, onDesktop: true, keywords: 'room optimizer racks miners layout',
  },
  {
    id: 'merge', title: 'Merges', icon: Merge, tint: 'from-fuchsia-500 to-pink-600',
    component: lazy(() => import('./merge/Merge')),
    size: { w: 1180, h: 820 }, onDesktop: true, keywords: 'parts crafting forge merge',
  },
  {
    id: 'miners', title: 'Miner Search', icon: Search, tint: 'from-indigo-500 to-violet-600',
    component: lazy(() => import('./miner-search/MinerSearch')),
    size: { w: 1100, h: 800 }, onDesktop: true, keywords: 'miner database find',
  },
  {
    id: 'hamsters', title: 'Hamsters / Expedition', label: 'Hamsters / Expedition', icon: PawPrint, tint: 'from-amber-500 to-orange-600',
    component: lazy(() => import('./coming-soon/ComingSoon').then(m => ({ default: m.HamstersApp }))),
    size: { w: 720, h: 520 }, onDesktop: true, keywords: 'hamster expedition',
  },
  {
    id: 'events', title: 'Events', icon: CalendarDays, tint: 'from-sky-500 to-violet-600',
    component: lazy(() => import('./coming-soon/ComingSoon').then(m => ({ default: m.EventsApp }))),
    size: { w: 720, h: 520 }, onDesktop: true, keywords: 'event calendar',
  },
  {
    id: 'support', title: 'Support', icon: Heart, tint: 'from-pink-500 to-fuchsia-600',
    component: lazy(() => import('./support/SupportApp')),
    size: { w: 520, h: 680 }, onDesktop: true, keywords: 'donate help contact discord',
  },
  {
    id: 'welcome', title: 'Welcome', label: 'About / Welcome', icon: Sparkles, tint: 'from-purple-400 to-fuchsia-500',
    component: lazy(() => import('./welcome/WelcomeApp')),
    size: { w: 1100, h: 780 }, onDesktop: true, keywords: 'about welcome guide videos',
  },
  {
    id: 'personalize', title: 'Personalize', icon: Palette, tint: 'from-violet-500 to-purple-700',
    component: lazy(() => import('./personalize/PersonalizeApp')),
    size: { w: 760, h: 600 }, onDesktop: false, keywords: 'wallpaper background theme settings',
  },
]

export const APP_BY_ID = Object.fromEntries(APPS.map(a => [a.id, a])) as Record<AppId, AppDef>
export const isAppId = (v: unknown): v is AppId => typeof v === 'string' && v in APP_BY_ID
