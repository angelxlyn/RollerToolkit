/**
 * RollerCoin's clock, for countdowns. A device's clock can be a few seconds
 * off; /api/rollercoin/events returns `serverTime` (RollerCoin's time, measured from
 * its replies), and the difference is kept here so every timer on the site
 * counts down to the same second as RollerCoin's.
 */
const KEY = 'rt_clock_offset'
let offset = (() => {
  try { const v = Number(sessionStorage.getItem(KEY)); return Number.isFinite(v) ? v : 0 } catch { return 0 }
})()

/** note a server time received in a reply that was sent at t0 and arrived at t1 (Date.now()) */
export function noteServerTime(serverMs: unknown, t0: number, t1: number) {
  if (typeof serverMs !== 'number' || !Number.isFinite(serverMs) || t1 - t0 > 5000) return
  offset = serverMs - (t0 + t1) / 2
  try { sessionStorage.setItem(KEY, String(Math.round(offset))) } catch { /* storage off */ }
}

/** Date.now() on RollerCoin's clock */
export const serverNow = () => Date.now() + offset

let syncing: Promise<void> | null = null
/** ask once per page load (Events does this itself when it loads) */
export function syncServerTime(): Promise<void> {
  syncing ??= (async () => {
    const t0 = Date.now()
    try {
      const r = await fetch('/api/rollercoin/events')
      const j = await r.json()
      noteServerTime(j?.serverTime, t0, Date.now())
    } catch { /* keep the last offset */ }
  })()
  return syncing
}
