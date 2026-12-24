import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { rcGet, rcNow } from './_rollercoin.js'

/**
 * GET /api/rollercoin/events
 *
 * RollerCoin's public event schedule (/api/events/config, works while logged out):
 * whether an event is running, its name, type, start/end and its page on rollercoin.com.
 * Cached so RollerCoin is asked rarely: events change around 15:00 and 00:00 UTC (11 PM and 8 AM in UTC+8),
 * so around then (they can run late) it's asked every 3 minutes; otherwise every 30, enough
 * for an unexpected event. A cached event that starts or ends refreshes the list right away (at most once a minute).
 */
const BUSY_MS = 3 * 60 * 1000, QUIET_MS = 30 * 60 * 1000, MIN_MS = 60 * 1000
// UTC [from, to) in minutes of the day: 14:50–17:30 and 23:50–02:30 (wraps past midnight)
const BUSY: [number, number][] = [[14 * 60 + 50, 17 * 60 + 30], [23 * 60 + 50, 24 * 60], [0, 2 * 60 + 30]]
const busyNow = (t: number) => { const d = new Date(t), m = d.getUTCHours() * 60 + d.getUTCMinutes(); return BUSY.some(([a, b]) => m >= a && m < b) }
let cache: { at: number; body: { events: { start: string | null; end: string | null }[] } } | null = null
/** whether the copy we have is still good: not too old, and no listed event has started or ended since */
const fresh = (now: number) => {
  if (!cache) return false
  const age = now - cache.at
  if (age < MIN_MS) return true
  if (age >= (busyNow(now) ? BUSY_MS : QUIET_MS)) return false
  return !cache.body.events.some(e => [e.start, e.end].some(x => { const t = x ? Date.parse(x) : NaN; return t > cache!.at && t <= now }))
}

const text = (v: any): string => (typeof v === 'string' ? v : v?.en ?? Object.values(v ?? {}).find(x => typeof x === 'string') ?? '') as string

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  if (fresh(Date.now())) {
    res.setHeader('Cache-Control', 'no-store')   // serverTime must be fresh (RollerCoin is still asked only every few minutes)
    return res.status(200).json({ ...cache!.body, cached: true, serverTime: rcNow() })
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
    // RollerCoin unreachable: the last copy we have beats an error
    if (cache) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ ...cache.body, cached: true, stale: true, serverTime: rcNow() }) }
    return res.status(e?.status ?? 502).json({ error: e?.message ?? 'Could not reach RollerCoin' })
  }
}
