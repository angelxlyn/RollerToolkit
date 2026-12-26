/**
 * A link from RollerCoin's data (a blog post's address) only when it's one of RollerCoin's own https pages, so a
 * strange value (a javascript: address, another site) is never opened from the site.
 */
export function safeRcLink(url: string | null | undefined): string | null {
  try {
    const u = new URL(String(url ?? ''))
    return u.protocol === 'https:' && (u.hostname === 'rollercoin.com' || u.hostname.endsWith('.rollercoin.com')) ? u.href : null
  } catch { return null }
}
