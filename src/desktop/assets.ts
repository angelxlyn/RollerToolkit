/**
 * Custom pictures, picked up automatically at build time:
 *
 *   src/assets/wallpapers/       any .png / .jpg / .webp / .gif / .avif  → shows up in Personalize
 *   src/assets/desktop-icons/    <app id>.png (or .webp/.gif/.svg)       → replaces that app's icon
 *
 * App ids: earnings, simulator, merge, miners, hamsters, events, support, welcome, personalize
 */
import type { AppId } from './apps'

const wallpaperFiles = import.meta.glob('../assets/wallpapers/*.{png,jpg,jpeg,webp,gif,avif}', {
  eager: true, import: 'default',
}) as Record<string, string>

const iconFiles = import.meta.glob('../assets/desktop-icons/*.{png,jpg,jpeg,webp,gif,svg}', {
  eager: true, import: 'default',
}) as Record<string, string>

const baseName = (path: string) => path.split('/').pop()!.replace(/\.[^.]+$/, '')
const prettyName = (name: string) => name.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

export interface Wallpaper { id: string; name: string; url: string | null }

/** Built-in fallback (drawn in code), then every picture in src/assets/wallpapers, by file name. */
export const WALLPAPERS: Wallpaper[] = [
  ...Object.entries(wallpaperFiles)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([path, url]) => ({ id: baseName(path), name: prettyName(baseName(path)), url })),
  { id: 'purple-night', name: 'Purple Night (built-in)', url: null },
]

export const DEFAULT_WALLPAPER_ID = WALLPAPERS[0].id

export const APP_ICON_URL: Partial<Record<AppId, string>> = Object.fromEntries(
  Object.entries(iconFiles).map(([path, url]) => [baseName(path), url]),
)
