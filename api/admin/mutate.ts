import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { getAdminSupabaseClient } from '../sheets/_supabaseClient.js'

export default async function handler(req: VercelRequest, res: VercelResponse) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' })
    }

    const { action, table, data, eq } = req.body

    if (!action || !table) {
        return res.status(400).json({ error: 'action and table are required' })
    }

    // Restrict to allowed tables as a security measure
    const allowedTables = ['miners', 'racks', 'sets', 'daily_bonus_quests', 'event_data', 'hamsters', 'hamster_sets', 'hamster_expeditions', 'block_rewards', 'block_times', 'league_live_stats', 'change_history', 'sheets_config']
    if (!allowedTables.includes(table)) {
        return res.status(403).json({ error: `Table '${table}' is not supported for administration.` })
    }

    // Restrict to allowed actions
    const allowedActions = ['insert', 'update', 'delete', 'upsert']
    if (!allowedActions.includes(action)) {
        return res.status(400).json({ error: `Action '${action}' is not supported.` })
    }

    // update/delete must target specific rows: a non-empty filter of plain values
    if (action === 'update' || action === 'delete') {
        const isPlainFilter =
            eq && typeof eq === 'object' && !Array.isArray(eq) &&
            Object.keys(eq).length > 0 &&
            Object.values(eq).every(v => ['string', 'number', 'boolean'].includes(typeof v))
        if (!isPlainFilter) {
            return res.status(400).json({ error: `A non-empty eq filter of plain values is required for ${action}` })
        }
    }

    try {
        // getAdminSupabaseClient automatically handles auth validation and allowed_users whitelisting!
        const { supabase } = await getAdminSupabaseClient(req)

        const query = supabase.from(table)
        let resultError: any = null
        let resultData: any = null

        if (action === 'insert') {
            const { data: resData, error } = await query.insert(data).select()
            resultError = error
            resultData = resData
        } else if (action === 'update') {
            if (!eq || typeof eq !== 'object') {
                return res.status(400).json({ error: 'eq object filter is required for update' })
            }
            let updateQuery = query.update(data)
            for (const [key, val] of Object.entries(eq)) {
                updateQuery = updateQuery.eq(key, val)
            }
            const { data: resData, error } = await updateQuery.select()
            resultError = error
            resultData = resData
        } else if (action === 'upsert') {
            const { data: resData, error } = await query.upsert(data, eq ? { onConflict: eq.onConflict } : undefined).select()
            resultError = error
            resultData = resData
        } else if (action === 'delete') {
            if (!eq || typeof eq !== 'object') {
                return res.status(400).json({ error: 'eq object filter is required for delete' })
            }
            let deleteQuery = query.delete()
            for (const [key, val] of Object.entries(eq)) {
                deleteQuery = deleteQuery.eq(key, val)
            }
            const { data: resData, error } = await deleteQuery.select()
            resultError = error
            resultData = resData
        }

        if (resultError) {
            console.error(`Database mutation error (${action} on ${table}):`, resultError)
            return res.status(400).json({ error: resultError.message || 'Database error occurred' })
        }

        return res.status(200).json({ success: true, data: resultData })
    } catch (err: any) {
        console.error(`Mutation endpoint failed:`, err)
        return res.status(err.message?.includes('Unauthorized') ? 401 : 500).json({
            error: err.message || 'Internal server error'
        })
    }
}
