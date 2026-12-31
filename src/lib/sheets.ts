import { supabase } from './supabase'

/** Pushes a table to its Google Sheet. Never throws: resolves true when the push worked. */
async function pushTableToSheets(
  tableName: 'miners' | 'merges' | 'racks' | 'sets' | 'currencies' | 'leagues' | 'parts' | 'block_rewards' | 'block_times' | 'expedition',
  /** expedition (the hamster backup) only: the ids the admin deleted, per table (other rows missing from the database stay in the sheet) */
  remove?: Record<string, string[]>,
): Promise<boolean> {
  try {
    const sessionRes = await supabase.auth.getSession()
    const token = sessionRes.data.session?.access_token
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`

    const res = await fetch('/api/sheets/push', {
      method: 'POST',
      headers,
      body: JSON.stringify({ table: tableName, remove }),
    })

    if (!res.ok) {
      const text = await res.text()
      let err: any = {}
      try {
        err = JSON.parse(text)
      } catch {
        err = { error: `Server status ${res.status}: ${text.substring(0, 150) || 'no details'}` }
      }
      console.error(`[SHEETS] Push failed for ${tableName}:`, err.error)
      return false
    }
    console.log(`[SHEETS] ${tableName} pushed successfully`)
    return true
  } catch (error) {
    console.error(`[SHEETS] Push error for ${tableName}:`, error)
    return false
  }
}

export { pushTableToSheets }
