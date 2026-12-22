const RC_ASSET_HOSTS = new Set([
  'static.rollercoin.com',
  'rollercoin.com',
  'productionassets.rollercoin.com',
])

const ASSET_EXT_RE = /\.(png|gif|webp|jpe?g|svg|avif)$/i

/** short names for the hosts in a picture's address on this site: /rc/<name>/<path> */
const HOST_KEY: Record<string, string> = {
  'static.rollercoin.com': 'static',
  'rollercoin.com': 'app',
  'productionassets.rollercoin.com': 'assets',
}

/**
 * Route RollerCoin asset/image URLs through our same-origin Vercel-cached proxy (`/api/rc-img`),
 * so privacy blockers, browser tracking protection, and cross-origin checks cannot block them.
 */
export function rcImg(url: string): string {
  if (!url || url.startsWith('/') || url.startsWith('data:') || url.startsWith('blob:')) return url
  try {
    const parsed = new URL(url)
    if (
      parsed.protocol === 'https:' &&
      RC_ASSET_HOSTS.has(parsed.hostname.toLowerCase()) &&
      (parsed.pathname.startsWith('/static/') || parsed.pathname.startsWith('/main-app/') || ASSET_EXT_RE.test(parsed.pathname))
    ) {
      // a readable address (opening a picture in a new tab shows it): RollerCoin's static/img folder is /img/…,
      // anything else /rc/<host>/…; vercel.json (and the dev server) send both to /api/rc-img
      const host = parsed.hostname.toLowerCase()
      const pathAndQuery = parsed.pathname + parsed.search
      if (host === 'static.rollercoin.com' && parsed.pathname.startsWith('/static/img/')) return `/img/${pathAndQuery.slice('/static/img/'.length)}`
      return `/rc/${HOST_KEY[host]}${pathAndQuery}`
    }
  } catch {
    return url
  }
  return url
}

export function rcImgOpt(url: string | null | undefined): string | null {
  return url ? rcImg(url) : null
}
