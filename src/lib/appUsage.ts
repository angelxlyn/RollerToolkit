import { supabase } from './supabase'
import type { AppId } from '../apps/registry'

/**
 * Tool usage for everyone (the admin's "Most used tools"): how often each app is opened and how long it's
 * in front. Added up here and sent once a minute, and when the tab is hidden, through the bump_app_usage
 * database function. Nothing about the visitor is sent, only the app and the amounts.
 * Not counted on the local dev server, so testing doesn't change the numbers.
 */
const pending = new Map<AppId, { opens: number; seconds: number }>()
const live = typeof window !== 'undefined' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname)

const add = (id: AppId, opens: number, seconds: number) => {
  if (!live) return
  const p = pending.get(id) ?? { opens: 0, seconds: 0 }
  p.opens += opens; p.seconds += seconds
  pending.set(id, p)
}
export const recordAppOpen = (id: AppId) => add(id, 1, 0)
export const recordAppTime = (id: AppId, seconds: number) => add(id, 0, seconds)

function flush() {
  if (!pending.size) return
  const batch = [...pending]
  pending.clear()
  for (const [app, p] of batch) {
    // the database ignores amounts outside what one minute could add up to
    void supabase.rpc('bump_app_usage', { p_app: app, p_opens: Math.min(p.opens, 50), p_seconds: Math.min(p.seconds, 3600) })
      .then(({ error }) => { if (error) console.warn('app usage not saved:', error.message) })
  }
}

if (live) {
  setInterval(flush, 60_000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}
