import type { AppId } from '../apps/registry'

/**
 * Each app's own address: rollertoolkit.vercel.app/room-simulator opens the Room Simulator.
 * The address follows the window in front, so a copied link opens the same tool.
 */
export const APP_SLUG: Record<AppId, string> = {
  earnings: 'earnings',
  simulator: 'room-simulator',
  merge: 'merges',
  miners: 'miner-collection',
  hamsters: 'expedition',
  events: 'events',
  achievements: 'achievements',
  season_pass: 'season-pass',
  support: 'support',
  welcome: 'about',
  personalize: 'personalize',
}

/** older addresses that still open their app */
const OLD_SLUG: Record<string, AppId> = { merge: 'merge', parts: 'merge', simulator: 'simulator', miners: 'miners' }

const BY_SLUG: Record<string, AppId> = {
  ...OLD_SLUG,
  ...Object.fromEntries(Object.entries(APP_SLUG).map(([id, slug]) => [slug, id as AppId])),
}

/** every address that opens an app (current and old ones) */
export const ALL_APP_SLUGS = Object.keys(BY_SLUG)

export const appForSlug = (slug: string): AppId | undefined => BY_SLUG[slug.toLowerCase()]

/** the address for an app, or the plain desktop */
export const pathForApp = (id: AppId | null) => (id ? `/${APP_SLUG[id]}` : '/')
