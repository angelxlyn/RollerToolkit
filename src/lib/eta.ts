// "Time until" formatting shared by the Earnings Calculator and the desktop widgets.

/**
 * Under a day: hours (5h). A day or more: days + hours (1d 4h).
 * A month or more: months + days (3m 20d). A year or more: years, months, days (1y 1m 23d).
 * Months and years follow the real calendar.
 */
/** past this the dates mean nothing (and very large ones aren't valid dates at all) */
const MAX_DAYS = 100 * 365

export function formatEta(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—'
  if (days > MAX_DAYS) return '100y+'
  if (days * 24 < 1) return '< 1h'
  const hours = Math.ceil(days * 24)
  if (hours < 24) return `${hours}h`
  const start = new Date(), end = new Date(start.getTime() + days * 86400000)
  let y = end.getFullYear() - start.getFullYear()
  let m = end.getMonth() - start.getMonth()
  let dd = end.getDate() - start.getDate()
  if (dd < 0) { m--; dd += new Date(end.getFullYear(), end.getMonth(), 0).getDate() }
  if (m < 0) { y--; m += 12 }
  if (y > 0) return [`${y}y`, m && `${m}m`, dd && `${dd}d`].filter(Boolean).join(' ')
  if (m > 0) return dd ? `${m}m ${dd}d` : `${m}m`
  const d = Math.floor(hours / 24), h = hours % 24
  return h ? `${d}d ${h}h` : `${d}d`
}

/** "Nov 29" this year, "Jan 7, 2028" for another year. */
export function etaDate(days: number): string {
  if (!Number.isFinite(days) || days <= 0 || days > MAX_DAYS) return ''
  const end = new Date(Date.now() + days * 86400000)
  const sameYear = end.getFullYear() === new Date().getFullYear()
  return end.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' })
}

// The Earnings Calculator saves each coin's coins-per-day here, so widgets can estimate time to a goal.
export const LS_EARNINGS_DAILY = 'rollertoolkit_earnings_daily'
export const EARNINGS_DAILY_EVENT = 'rt-earnings-daily'
export interface EarningsDaily { at: number; league: string; perDay: Record<string, number>; source?: string }
export function readEarningsDaily(): EarningsDaily | null {
  try { const v = localStorage.getItem(LS_EARNINGS_DAILY); return v ? JSON.parse(v) as EarningsDaily : null } catch { return null }
}
