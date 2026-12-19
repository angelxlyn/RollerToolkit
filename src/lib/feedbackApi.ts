import { supabase } from './supabase'

/** Player feedback: send, see your own and the replies (through /api/feedback). */

export type FeedbackKind = 'suggestion' | 'bug' | 'other'
export interface FeedbackItem {
  id: string
  created_at: string
  kind: FeedbackKind
  message: string
  status: 'new' | 'read' | 'done'
  reply: string | null
  replied_at: string | null
  reply_seen: boolean
  contact?: string | null   // admin only
  tool?: string | null      // admin only
}

/** this browser's private key: lets it see its own feedback and replies (no account needed) */
const LS_KEY = 'rollertoolkit_feedback_key'
export function feedbackKey(create = true): string | null {
  try {
    let k = localStorage.getItem(LS_KEY)
    if (!k && create) {
      const bytes = crypto.getRandomValues(new Uint8Array(24))
      k = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
      localStorage.setItem(LS_KEY, k)
    }
    return k
  } catch { return null }
}

async function call<T>(body: Record<string, unknown>, admin = false): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (admin) {
    const token = (await supabase.auth.getSession()).data.session?.access_token
    if (token) headers.Authorization = `Bearer ${token}`
  }
  const res = await fetch('/api/feedback', { method: 'POST', headers, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Server status ${res.status}`)
  return json as T
}

export const sendFeedback = (f: { kind: FeedbackKind; message: string; contact?: string; tool?: string; website?: string }) =>
  call<{ ok: true }>({ action: 'send', key: feedbackKey(), ...f })

/** your own feedback; none sent from this browser yet → [] without asking the server */
export async function myFeedback(): Promise<FeedbackItem[]> {
  const key = feedbackKey(false)
  if (!key) return []
  return (await call<{ items: FeedbackItem[] }>({ action: 'mine', key })).items ?? []
}
export const markRepliesSeen = () => {
  const key = feedbackKey(false)
  return key ? call({ action: 'seen', key }) : Promise.resolve()
}

// admin
export const adminFeedbackList = async () => (await call<{ items: FeedbackItem[] }>({ action: 'list' }, true)).items ?? []
export const adminFeedbackReply = (id: string, reply: string) => call({ action: 'reply', id, reply }, true)
export const adminFeedbackStatus = (id: string, status: FeedbackItem['status']) => call({ action: 'status', id, status }, true)
