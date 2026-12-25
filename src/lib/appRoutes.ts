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
  hamsters: 'hamsters',
  events: 'events',
  achievements: 'achievements',
  season_pass: 'season-pass',
  blog: 'blog',
  support: 'support',
  welcome: 'about',
  personalize: 'personalize',
}

/** old addresses that still open their tool (on the live site Vercel forwards them to the new address) */
const OLD_SLUGS: Record<string, AppId> = { expedition: 'hamsters' }

const BY_SLUG: Record<string, AppId> = Object.fromEntries(Object.entries(APP_SLUG).map(([id, slug]) => [slug, id as AppId]))

/** every address that opens an app */
export const ALL_APP_SLUGS = [...Object.keys(BY_SLUG), ...Object.keys(OLD_SLUGS)]

export const appForSlug = (slug: string): AppId | undefined => BY_SLUG[slug.toLowerCase()] ?? OLD_SLUGS[slug.toLowerCase()]

/** the address for an app, or the plain desktop */
export const pathForApp = (id: AppId | null) => (id ? `/${APP_SLUG[id]}` : '/')
