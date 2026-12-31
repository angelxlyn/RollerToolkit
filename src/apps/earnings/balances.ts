import type { CurrencyKey } from '../../types'

/** The balances the Withdrawal Timer and Goal tabs keep (in this browser), and how they grow. */
export const LS_BALANCES = 'rollertoolkit_withdraw_balances'   // { [coin]: { v: "0.0012", at: ms, rate: per day since then } }
export type Saved = Record<string, { v: string; at: number; rate?: number }>
export const read = (): Saved => { try { return JSON.parse(localStorage.getItem(LS_BALANCES) || '{}') } catch { return {} } }
export const num = (s: string) => { const x = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(x) && x > 0 ? x : 0 }
export const CHANGED = 'rollertoolkit:balances'   // sent when the saved balances (or whose they are) change outside the timer
/** whose RollerCoin account the balances are (its id never changes; the name is for showing): only that account's
 *  fetched earnings make them grow at a new rate */
export interface Account { id: string; name: string; username?: string }
const LS_OWNER = 'rollertoolkit_withdraw_owner'
export const readOwner = (): Account | null => {
  try { const v = JSON.parse(localStorage.getItem(LS_OWNER) || 'null'); return v?.id ? { id: String(v.id), name: String(v.name ?? ''), username: v.username ? String(v.username) : undefined } : null } catch { return null }
}
export function setOwner(a: Account | null) {
  try { if (a) localStorage.setItem(LS_OWNER, JSON.stringify(a)); else localStorage.removeItem(LS_OWNER) } catch { /* ignore */ }
  window.dispatchEvent(new Event(CHANGED))
}
/** "name (username)", or just one when they're the same */
export const accountLabel = (a: Account) => {
  const name = a.name || a.username || a.id
  return a.username && a.username.toLowerCase() !== name.toLowerCase() ? `${name} (${a.username})` : name
}
export const sameAccount = (a: Account | null | undefined, b: Account | null | undefined) => !!a && !!b && a.id === b.id
/** any balance saved */
export const hasBalances = () => Object.values(read()).some(s => num(s.v) > 0)
/** the balance now: what was saved + its rate (else today's) × the time since */
export const balanceNow = (s: Saved[string] | undefined, perDay: number) => {
  const typed = s ? num(s.v) : 0
  return typed + (s && typed > 0 ? (s.rate ?? perDay) * Math.max(0, (Date.now() - s.at) / 86400000) : 0)
}

/**
 * The earnings changed: for each coin with a balance, add what it earned since it was saved at the rate it had then,
 * and go on from now at the new rate. Called by the Earnings page whenever its earnings settle (tab open or not).
 */
export function bankBalances(rows: { currency: CurrencyKey; perDay: number }[]) {
  const saved = read()
  let changed = false
  for (const [coin, s] of Object.entries(saved)) {
    const r = rows.find(x => x.currency === coin)
    if (!r || !(num(s.v) > 0)) continue
    // no rate kept yet (an older save, or typed while testing or earning nothing): the time since counts at this rate
    if (s.rate == null) { if (r.perDay > 0) { saved[coin] = { v: String(balanceNow(s, r.perDay)), at: Date.now(), rate: r.perDay }; changed = true } continue }
    if (Math.abs(r.perDay - s.rate) <= Math.max(s.rate, r.perDay) * 1e-3) continue          // the same rate
    saved[coin] = { v: String(balanceNow(s, r.perDay)), at: Date.now(), rate: r.perDay }
    changed = true
  }
  if (!changed) return
  try { localStorage.setItem(LS_BALANCES, JSON.stringify(saved)) } catch { /* ignore */ }
  window.dispatchEvent(new Event(CHANGED))
}
