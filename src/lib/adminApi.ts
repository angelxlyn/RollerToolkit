import { supabase } from './supabase'

export async function adminMutate(
    action: 'insert' | 'update' | 'delete' | 'upsert',
    table: string,
    data?: any,
    eq?: any
) {
    const sessionRes = await supabase.auth.getSession()
    const token = sessionRes.data.session?.access_token
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) headers['Authorization'] = `Bearer ${token}`

    const res = await fetch('/api/admin/mutate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, table, data, eq })
    })

    const text = await res.text()
    let json: any = {}
    
    if (text) {
        try {
            json = JSON.parse(text)
        } catch (e) {
            // Ignore parse errors, we will handle it below
        }
    }

    if (!res.ok) {
        throw new Error(json.error || `Server status ${res.status}${text ? `: ${text.substring(0, 100)}` : ''}`)
    }
    
    return json.data
}
