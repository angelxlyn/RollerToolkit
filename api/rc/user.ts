import type { VercelRequest, VercelResponse } from '@vercel/node'

/**
 * GET /api/rc/user?username=<RollerCoin profile name or /p/ link>
 *
 * Reads a player's PUBLIC RollerCoin profile — the same data anyone sees at
 * rollercoin.com/p/<name> while logged out — and returns profile, power and room.
 * No RollerCoin login or token is used or accepted.
 *
 *   1. /api/profile/public-user-profile-data/<name>  -> user id (avatar_id), league
 *   2. /api/profile/user-power-data/<id>             -> games / miners / bonus / total power
 *   3. /api/game/room-config/<id>                    -> rooms, racks, placed miners
 *
 * Results are cached per username and each visitor has a short cooldown so we
 * never hammer RollerCoin.
 */

const RC = 'https://rollercoin.com'
const CACHE_MS = 2 * 60 * 1000       // reuse a lookup for 2 minutes
const COOLDOWN_MS = 10 * 1000        // per visitor, between fresh lookups
const TIMEOUT_MS = 10 * 1000

type Cached = { at: number; body: unknown }
const cache = new Map<string, Cached>()          // per warm serverless instance
const lastFetchByIp = new Map<string, number>()

/** Accepts "name", "/p/name", "rollercoin.com/p/name", full links, markdown links. */
export function parseProfileName(input: string): string | null {
  let s = String(input ?? '').trim()
  const md = s.match(/\]\((.*?)\)/)
  if (md) s = md[1]
  const link = s.match(/rollercoin\.com\/p\/([^/?#\s]+)/i) ?? s.match(/^\/?p\/([^/?#\s]+)/i)
  if (link) s = link[1]
  try { s = decodeURIComponent(s) } catch { return null }
  s = s.trim()
  // profile names: letters, numbers, _ . - (keep case: profile names are case-sensitive)
  if (!/^[\w.-]{1,40}$/.test(s)) return null
  return s
}

async function rcGet(path: string): Promise<any> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS)
  try {
    const res = await fetch(`${RC}${path}`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'RollerToolkit/2.0 (+public profile lookup)' },
    })
    const text = await res.text()
    let json: any = null
    try { json = JSON.parse(text) } catch { /* not JSON (e.g. a Cloudflare challenge page) */ }
    if (!res.ok || !json) {
      const err: any = new Error(json?.error || `RollerCoin responded with ${res.status}`)
      err.status = res.status === 404 ? 404 : res.status === 429 ? 429 : 502
      throw err
    }
    if (json.success === false) {
      const err: any = new Error(json.error || 'RollerCoin returned an error')
      err.status = 404
      throw err
    }
    return json.data ?? json
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const name = parseProfileName(String(req.query.username ?? ''))
  if (!name) {
    return res.status(400).json({ error: 'Enter a RollerCoin profile name or a rollercoin.com/p/... link.' })
  }

  const key = name.toLowerCase()
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=60')
    return res.status(200).json({ ...(hit.body as object), cached: true })
  }

  // Per-visitor cooldown for fresh lookups (best effort: memory is per instance)
  const ip = String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim()
  const last = lastFetchByIp.get(ip) ?? 0
  const wait = COOLDOWN_MS - (Date.now() - last)
  if (ip && wait > 0) {
    res.setHeader('Retry-After', String(Math.ceil(wait / 1000)))
    return res.status(429).json({ error: `Please wait ${Math.ceil(wait / 1000)}s before the next lookup.`, retryAfter: Math.ceil(wait / 1000) })
  }
  if (ip) lastFetchByIp.set(ip, Date.now())

  try {
    const profile = await rcGet(`/api/profile/public-user-profile-data/${encodeURIComponent(name)}`)
    const userId = String(profile?.avatar_id ?? '')
    if (!/^[a-f\d]{24}$/i.test(userId)) {
      return res.status(404).json({ error: `No RollerCoin profile named "${name}". Use the name from your profile link (rollercoin.com/p/<name>); it is case-sensitive.` })
    }

    const [power, room] = await Promise.all([
      rcGet(`/api/profile/user-power-data/${userId}`),
      rcGet(`/api/game/room-config/${userId}`),
    ])

    const body = {
      profileName: name,
      userId,
      fetchedAt: new Date().toISOString(),
      profile: {
        name: profile?.name ?? name,
        leagueId: profile?.league_id ?? null,
        leagueTitle: profile?.league?.title?.en ?? null,
        leagueImage: profile?.league?.main_img_url ?? null,
        registration: profile?.registration ?? null,
      },
      // All power values are in Gh/s, bonus_percent is x100 (72000 = 720%)
      power,
      // Same shape as the room-config response players paste in manually
      room: { success: true, data: room },
    }
    cache.set(key, { at: Date.now(), body })
    if (cache.size > 500) cache.delete(cache.keys().next().value as string)

    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=60')
    return res.status(200).json(body)
  } catch (err: any) {
    const status = err?.status ?? 502
    const message = status === 404
      ? `No RollerCoin profile named "${name}". Use the name from your profile link (rollercoin.com/p/<name>); it is case-sensitive.`
      : status === 429
        ? 'RollerCoin is rate-limiting lookups right now. Try again in a minute.'
        : 'Could not reach RollerCoin right now. Try again shortly.'
    console.error('rc/user lookup failed', name, err?.message)
    return res.status(status).json({ error: message })
  }
}
