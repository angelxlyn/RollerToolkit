/**
 * Custom pictures, picked up automatically at build time:
 *
 *   src/assets/wallpapers/       any .png / .jpg / .webp / .gif / .avif  → shows up in Personalize
 *   src/assets/wallpapers/thumbs/ optional small preview with the same name (else the full picture is used)
 *   src/assets/desktop-icons/    <app id>.png (or .webp/.gif/.svg)       → replaces that app's icon
 *
 * App ids: earnings, simulator, merge, miners, hamsters, events, support, welcome, personalize,
 *          achievements, season_pass (widgets: bonus_quest, promocode, goal)
 */
import type { AppId } from '../apps/registry'

const wallpaperFiles = import.meta.glob('../assets/wallpapers/*.{png,jpg,jpeg,webp,gif,avif}', {
  eager: true, import: 'default',
}) as Record<string, string>

const thumbFiles = import.meta.glob('../assets/wallpapers/thumbs/*.{png,jpg,jpeg,webp,gif,avif}', {
  eager: true, import: 'default',
}) as Record<string, string>

const iconFiles = import.meta.glob('../assets/desktop-icons/*.{png,jpg,jpeg,webp,gif,svg}', {
  eager: true, import: 'default',
}) as Record<string, string>

const baseName = (path: string) => path.split('/').pop()!.replace(/\.[^.]+$/, '')
const prettyName = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

const thumbByName = Object.fromEntries(Object.entries(thumbFiles).map(([p, url]) => [baseName(p), url]))

export interface Wallpaper { id: string; name: string; url: string | null; thumb: string | null }

/** The built-in wallpaper (drawn in code; it takes the theme's colour), then every picture in
 *  src/assets/wallpapers, by file name. The id stays 'purple-night' so saved choices keep working. */
export const WALLPAPERS: Wallpaper[] = [
  { id: 'purple-night', name: 'Night Glow', url: null, thumb: null },
  ...Object.entries(wallpaperFiles)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, url]) => ({ id: baseName(path), name: prettyName(baseName(path)), url, thumb: thumbByName[baseName(path)] ?? url })),
]

/** the built-in one is the default */
export const DEFAULT_WALLPAPER_ID = 'purple-night'

/** every picture in src/assets/desktop-icons, by file name (apps and widgets) */
export const ICON_URL: Record<string, string> = Object.fromEntries(
  Object.entries(iconFiles).map(([path, url]) => [baseName(path), url]),
)
export const APP_ICON_URL = ICON_URL as Partial<Record<AppId, string>>
