import { createClient } from '@supabase/supabase-js'

export function getSupabaseClient(req: any) {
  const url = process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!url) {
    throw new Error('VITE_SUPABASE_URL is not configured')
  }

  // Try to use Authorization token if present (authenticated Admin session token from browser)
  const authHeader = req.headers.authorization || req.headers.Authorization
  const token = typeof authHeader === 'string' ? authHeader.split(' ')[1] : undefined

  if (token) {
    return createClient(url, anonKey!, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      },
      auth: { persistSession: false }
    })
  }

  // Fallback to service role key or anon key
  return createClient(url, serviceKey || anonKey!, {
    auth: { persistSession: false }
  })
}

export async function getAdminSupabaseClient(req: any) {
  const url = process.env.VITE_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY

  if (!url) {
    throw new Error('VITE_SUPABASE_URL is not configured')
  }

  const authHeader = req.headers.authorization || req.headers.Authorization
  const token = typeof authHeader === 'string' ? authHeader.split(' ')[1] : undefined

  if (!token) {
    throw new Error('Unauthorized: No authorization token provided')
  }

  // 1. Create client authenticated with the user's own token to verify identity
  const userClient = createClient(url, anonKey!, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    },
    auth: { persistSession: false }
  })

  const { data: { user }, error: userError } = await userClient.auth.getUser()
  if (userError || !user) {
    throw new Error(`Unauthorized: Invalid user session (${userError?.message || 'not found'})`)
  }

  // 2. Verify that the user exists in the allowed_users table
  const { data: allowed, error: allowedError } = await userClient
    .from('allowed_users')
    .select('id')
    .eq('id', user.id)
    .maybeSingle()

  if (allowedError || !allowed) {
    throw new Error('Unauthorized: User is not authorized in allowed_users')
  }

  // 3. User is authentic and authorized. Return a service_role client to bypass RLS for administrative operations.
  if (!serviceKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured on the server')
  }

  const client = createClient(url, serviceKey, {
    auth: { persistSession: false }
  })

  return { supabase: client, user }
}

