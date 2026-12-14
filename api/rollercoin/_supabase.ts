import { createClient } from '@supabase/supabase-js'

export function createServiceSupabase() {
  const url = process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) throw new Error('Supabase server credentials are not configured')
  return createClient(url, serviceKey, { auth: { persistSession: false } })
}
