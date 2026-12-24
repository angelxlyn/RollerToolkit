import type { VercelRequest, VercelResponse } from './_vercel.js'
import { createHash } from 'node:crypto'
import { createServiceSupabase } from './rollercoin/_supabase.js'
import { getAdminSupabaseClient } from './sheets/_supabaseClient.js'

/**
 * Player feedback, one endpoint for everything (POST, JSON body with `action`):
 *  players (with their browser key):  send · mine · seen
 *  admin (logged in, in allowed_users): list · reply · status
 * The key itself is never stored: only its SHA-256 hash, so the table can't be used to read anyone's messages.
 */

const KINDS = ['suggestion', 'bug', 'other']
const STATUSES = ['new', 'read', 'done']
const MAX_PER_HOUR = 5          // per browser key
const MAX_PER_IP_HOUR = 5       // per visitor (the key is made up by the browser, so a bot could make a new one each time)
const MAX_ALL_HOUR = 60         // from everyone together: a flood stops here even across server instances
// sends per visitor in the last hour (best effort: kept in this server instance's memory, never stored)
const sendsByIp = new Map<string, number[]>()
const ipOf = (req: VercelRequest) => String(req.headers['x-forwarded-for'] ?? req.socket?.remoteAddress ?? '').split(',')[0].trim()

const hashKey = (key: unknown) =>
  typeof key === 'string' && /^[A-Za-z0-9_-]{24,100}$/.test(key) ? createHash('sha256').update(key).digest('hex') : null
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const body = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) ?? {}
  const action = String(body.action ?? '')

  try {
    // ── admin ──
    if (action === 'list' || action === 'reply' || action === 'status') {
      const { supabase } = await getAdminSupabaseClient(req)
      if (action === 'list') {
        const { data, error } = await supabase.from('feedback')
          .select('id, created_at, kind, message, contact, tool, status, reply, replied_at, reply_seen')
          .order('created_at', { ascending: false }).limit(300)
        if (error) throw error
        return res.status(200).json({ items: data })
      }
      const id = text(body.id, 64)
      if (!id) return res.status(400).json({ error: 'id is required' })
      if (action === 'reply') {
        const reply = text(body.reply, 2000)
        const patch = reply
          ? { reply, replied_at: new Date().toISOString(), reply_seen: false, status: 'done' }
          : { reply: null, replied_at: null, reply_seen: false }
        const { error } = await supabase.from('feedback').update(patch).eq('id', id)
        if (error) throw error
        return res.status(200).json({ ok: true })
      }
      const status = String(body.status)
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status' })
      const { error } = await supabase.from('feedback').update({ status }).eq('id', id)
      if (error) throw error
      return res.status(200).json({ ok: true })
    }

    // ── players ──
    const owner = hashKey(body.key)
    if (!owner) return res.status(400).json({ error: 'Missing or invalid key' })
    const supabase = createServiceSupabase()

    if (action === 'send') {
      // a hidden field people never see: bots fill it in
      if (text(body.website, 200)) return res.status(200).json({ ok: true })
      const message = text(body.message, 2000)
      if (message.length < 3) return res.status(400).json({ error: 'Please write a little more.' })
      const kind = KINDS.includes(body.kind) ? body.kind : 'other'
      const busy = () => res.status(429).json({ error: 'You have sent a lot of feedback this hour. Please try again later.' })
      const now = Date.now(), ip = ipOf(req)
      const recent = (sendsByIp.get(ip) ?? []).filter(t => now - t < 3600_000)
      if (ip && recent.length >= MAX_PER_IP_HOUR) return busy()
      const since = new Date(now - 3600_000).toISOString()
      const [{ count }, { count: all }] = await Promise.all([
        supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('owner_hash', owner).gte('created_at', since),
        supabase.from('feedback').select('id', { count: 'exact', head: true }).gte('created_at', since),
      ])
      if ((count ?? 0) >= MAX_PER_HOUR) return busy()
      if ((all ?? 0) >= MAX_ALL_HOUR) return res.status(429).json({ error: 'Feedback is very busy right now. Please try again in a little while.' })
      if (ip) { recent.push(now); sendsByIp.set(ip, recent) }
      const { error } = await supabase.from('feedback').insert({
        owner_hash: owner, kind, message,
        contact: text(body.contact, 100) || null,
        tool: text(body.tool, 60) || null,
      })
      if (error) throw error
      return res.status(200).json({ ok: true })
    }

    if (action === 'mine') {
      const { data, error } = await supabase.from('feedback')
        .select('id, created_at, kind, message, status, reply, replied_at, reply_seen')
        .eq('owner_hash', owner).order('created_at', { ascending: false }).limit(50)
      if (error) throw error
      return res.status(200).json({ items: data })
    }

    if (action === 'seen') {
      const { error } = await supabase.from('feedback').update({ reply_seen: true })
        .eq('owner_hash', owner).not('reply', 'is', null).eq('reply_seen', false)
      if (error) throw error
      return res.status(200).json({ ok: true })
    }

    return res.status(400).json({ error: 'Unknown action' })
  } catch (e) {
    const msg = e instanceof Error ? e.message : (e as { message?: string })?.message ?? 'Server error'
    if (msg.includes('Unauthorized')) return res.status(401).json({ error: msg })
    console.error('Feedback failed:', msg)
    return res.status(500).json({ error: 'Something went wrong. Please try again later.' })
  }
}
