/**
 * Shared helper for the /api/rc/* functions: GET a PUBLIC rollercoin.com API
 * route (no login, no token) with a timeout, and unwrap { success, data }.
 * The leading underscore keeps Vercel from deploying this file as its own endpoint.
 */
export const RC = 'https://rollercoin.com'
const TIMEOUT_MS = 10 * 1000

export interface RcError extends Error { status?: number }

export async function rcGet(path: string): Promise<any> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${RC}${path}`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'RollerToolkit/2.0 (+public data lookup)' },
    })
    const text = await res.text()
    let json: any = null
    try { json = JSON.parse(text) } catch { /* not JSON (e.g. a Cloudflare challenge page) */ }
    if (!res.ok || !json) {
      const err: RcError = new Error(json?.error || `RollerCoin responded with ${res.status}`)
      err.status = res.status === 404 ? 404 : res.status === 429 ? 429 : 502
      throw err
    }
    if (json.success === false) {
      const err: RcError = new Error(json.error || 'RollerCoin returned an error')
      err.status = 404
      throw err
    }
    return json.data ?? json
  } finally {
    clearTimeout(timer)
  }
}

/** Run async jobs with at most `limit` in flight (be gentle with RollerCoin). */
export async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await run(items[i])
    }
  })
  await Promise.all(workers)
  return out
}
