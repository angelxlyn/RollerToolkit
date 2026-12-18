const RC_ASSET_HOSTS = new Set([
  'static.rollercoin.com',
  'rollercoin.com',
  'productionassets.rollercoin.com',
])

const ASSET_EXT_RE = /\.(png|gif|webp|jpe?g|svg|avif)$/i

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
      return `/api/rc-img?url=${encodeURIComponent(url)}`
    }
  } catch {
    return url
  }
  return url
}

export function rcImgOpt(url: string | null | undefined): string | null {
  return url ? rcImg(url) : null
}
