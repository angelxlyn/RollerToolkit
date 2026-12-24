import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { rcGet, rcNow } from './_rollercoin.js'

/**
 * GET /api/rollercoin/events
 *
 * RollerCoin's public event schedule (/api/events/config, works while logged out):
 * whether an event is running, its name, type, start/end and its page on rollercoin.com.
 * Cached for a few minutes so RollerCoin is asked rarely.
 */
const CACHE_MS = 5 * 60 * 1000
let cache: { at: number; body: unknown } | null = null

const text = (v: any): string => (typeof v === 'string' ? v : v?.en ?? Object.values(v ?? {}).find(x => typeof x === 'string') ?? '') as string

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (cache && Date.now() - cache.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'no-store')   // serverTime must be fresh (RollerCoin is still asked only every few minutes)
    return res.status(200).json({ ...(cache.body as object), cached: true, serverTime: rcNow() })
  }
  try {
    const d = await rcGet('/api/events/config')
    const list = Array.isArray(d) ? d : [d]
    const events = list.filter(Boolean).map((e: any) => {
      const sp = e.routes?.[0]?.site_paths
      return {
        active: Boolean(e.active),
        type: String(e.type ?? e.events?.[0]?.type ?? ''),
        eventId: e.events?.[0]?.event_id ?? e.event_id ?? e._id ?? null,
        types: Array.isArray(e.events) ? e.events.map((x: any) => String(x.type)) : [],
        name: text(e.links?.[0]?.link_name) || text(e.routes?.[0]?.title).replace(/\s*\|\s*RollerCoin\s*$/i, '') || 'RollerCoin event',
        start: e.start_date ?? null,
        end: e.end_date ?? null,
        path: (Array.isArray(sp) ? sp[0] : sp?.main) ?? null,
      }
    })
    const body = { events, fetchedAt: new Date().toISOString() }
    cache = { at: Date.now(), body }
    res.setHeader('Cache-Control', 'no-store')   // serverTime must be fresh (RollerCoin is still asked only every few minutes)
    return res.status(200).json({ ...body, serverTime: rcNow() })
  } catch (e: any) {
    return res.status(e?.status ?? 502).json({ error: e?.message ?? 'Could not reach RollerCoin' })
  }
}
