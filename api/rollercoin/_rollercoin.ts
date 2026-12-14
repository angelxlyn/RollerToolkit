/**
 * Shared helper for the /api/rollercoin/* functions: GET a PUBLIC rollercoin.com API
 * route (no login, no token) with a timeout, and unwrap { success, data }.
 * The leading underscore keeps Vercel from deploying this file as its own endpoint.
 */
export const RC = 'https://rollercoin.com'
const TIMEOUT_MS = 10 * 1000

export interface RcError extends Error { status?: number }

/** How far this server's clock is from RollerCoin's (ms, + = RollerCoin ahead),
 *  measured from the Date header of RollerCoin's replies. null until one arrives. */
let rcSkewMs: number | null = null
/** "now" on RollerCoin's clock, so countdowns on the site match theirs */
export const rcNow = () => Date.now() + (rcSkewMs ?? 0)

// The Date header only has whole seconds, so one reply says the skew is somewhere in a ~1s window.
// Each reply narrows it: RollerCoin's clock read [date, date+1s) at some moment between t0 and t1.
let lo = -Infinity, hi = Infinity
function noteDate(date: number, t0: number, t1: number) {
  if (!Number.isFinite(date) || t1 - t0 > 5000) return
  const l = date - t1, h = date + 1000 - t0
  if (l > hi || h < lo) { lo = l; hi = h }                 // doesn't fit (a clock was changed): start over
  else { lo = Math.max(lo, l); hi = Math.min(hi, h) }
  rcSkewMs = (lo + hi) / 2
}

export async function rcGet(path: string): Promise<any> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const t0 = Date.now()
    const res = await fetch(`${RC}${path}`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'RollerToolkit/2.0 (+public data lookup)' },
    })
    const t1 = Date.now()
    noteDate(Date.parse(res.headers.get('date') ?? ''), t0, t1)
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
