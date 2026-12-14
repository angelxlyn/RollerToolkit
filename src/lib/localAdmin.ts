/**
 * Local mode (opt-in: VITE_LOCAL_ADMIN=1 in .env.local), for working without Supabase: on the dev server (npm run dev on
 * localhost) the admin page opens without signing in, and the Events and
 * Bonus Quest admin tabs save to this browser's localStorage instead of Supabase.
 * The Events app and the Bonus Quest widget read those saves too.
 * Never active on the built / live site.
 */
export const LOCAL_ADMIN =
  import.meta.env.DEV && import.meta.env.VITE_LOCAL_ADMIN === '1' &&
  typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname)

const key = (table: string) => `rollertoolkit_local_db:${table}`

/** rows saved locally for a table */
export function localRows<T = any>(table: string): T[] {
  try { return JSON.parse(localStorage.getItem(key(table)) ?? '[]') } catch { return [] }
}

/** insert or replace a row (matched by `pk`) in a local table */
export function localUpsert(table: string, row: Record<string, any>, pk: string) {
  const rows = localRows(table).filter((r: any) => r[pk] !== row[pk])
  rows.push(row)
  try { localStorage.setItem(key(table), JSON.stringify(rows)) } catch { /* storage full */ }
  window.dispatchEvent(new Event('rt-local-db'))
}

/** remove a row (matched by `pk`) from a local table */
export function localDelete(table: string, pk: string, value: unknown) {
  const rows = localRows(table).filter((r: any) => r[pk] !== value)
  try { localStorage.setItem(key(table), JSON.stringify(rows)) } catch { /* ignore */ }
  window.dispatchEvent(new Event('rt-local-db'))
}
