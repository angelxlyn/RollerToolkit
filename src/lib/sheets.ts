import { supabase } from './supabase'

async function pushTableToSheets(tableName: 'miners' | 'racks' | 'sets' | 'block_rewards' | 'block_times') {
  try {
    const sessionRes = await supabase.auth.getSession()
    const token = sessionRes.data.session?.access_token
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`

    const res = await fetch('/api/sheets/push', {
      method: 'POST',
      headers,
      body: JSON.stringify({ table: tableName }),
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
    } else {
      console.log(`[SHEETS] ${tableName} pushed successfully`)
    }
  } catch (error) {
    console.error(`[SHEETS] Push error for ${tableName}:`, error)
  }
}

export { pushTableToSheets }
