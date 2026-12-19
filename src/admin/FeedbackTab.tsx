import { useCallback, useEffect, useMemo, useState } from 'react'
import { Bug, Lightbulb, MessageSquare, RefreshCw, Reply, Check } from 'lucide-react'
import { adminFeedbackList, adminFeedbackReply, adminFeedbackStatus, type FeedbackItem } from '../lib/feedbackApi'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'

/** Admin › Feedback: what players sent, newest first; reply, or mark read / done. */

const KIND_META: Record<string, { label: string; icon: typeof Bug; cls: string }> = {
  suggestion: { label: 'Suggestion', icon: Lightbulb, cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30' },
  bug: { label: 'Bug', icon: Bug, cls: 'text-red-300 bg-red-500/10 border-red-500/30' },
  other: { label: 'Other', icon: MessageSquare, cls: 'text-sky-300 bg-sky-500/10 border-sky-500/30' },
}
const STATUS_CLS: Record<FeedbackItem['status'], string> = {
  new: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-500/40',
  read: 'bg-slate-700/40 text-slate-300 border-slate-600',
  done: 'bg-green-500/15 text-green-300 border-green-500/40',
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function FeedbackTab() {
  const [items, setItems] = useState<FeedbackItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<'open' | 'all' | FeedbackItem['status']>('open')
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try { setItems(await adminFeedbackList()) } catch (e) { setError(e instanceof Error ? e.message : 'Could not load feedback.') }
  }, [])
  useEffect(() => { load() }, [load])

  const shown = useMemo(() => (items ?? []).filter(f =>
    filter === 'all' ? true : filter === 'open' ? f.status !== 'done' : f.status === filter), [items, filter])
  const counts = useMemo(() => ({
    open: (items ?? []).filter(f => f.status !== 'done').length,
    new: (items ?? []).filter(f => f.status === 'new').length,
  }), [items])

  const setStatus = async (f: FeedbackItem, status: FeedbackItem['status']) => {
    setBusy(f.id)
    try { await adminFeedbackStatus(f.id, status); setItems(list => list?.map(x => (x.id === f.id ? { ...x, status } : x)) ?? null) }
    catch (e) { alert(e instanceof Error ? e.message : 'Could not update.') }
    finally { setBusy(null) }
  }
  const sendReply = async (f: FeedbackItem) => {
    const reply = (drafts[f.id] ?? f.reply ?? '').trim()
    setBusy(f.id)
    try {
      await adminFeedbackReply(f.id, reply)
      setItems(list => list?.map(x => (x.id === f.id
        ? { ...x, reply: reply || null, replied_at: reply ? new Date().toISOString() : null, reply_seen: false, status: reply ? 'done' : x.status }
        : x)) ?? null)
      setDrafts(d => { const n = { ...d }; delete n[f.id]; return n })
    } catch (e) { alert(e instanceof Error ? e.message : 'Could not send the reply.') }
    finally { setBusy(null) }
  }

  if (error) return (
    <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200">
      {error}
      <p className="mt-1 text-xs text-red-300/80">If the table doesn't exist yet, run the feedback part of supabase/schema.sql in Supabase's SQL editor.</p>
      <Button size="sm" className="mt-3" onClick={load}>Try again</Button>
    </div>
  )
  if (!items) return <Spinner size="lg" label="Loading feedback..." className="py-12" />

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {([['open', `Open (${counts.open})`], ['new', `New (${counts.new})`], ['read', 'Read'], ['done', 'Done'], ['all', 'All']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setFilter(id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${filter === id ? 'border-purple-400/60 bg-purple-500/20 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
            {label}
          </button>
        ))}
        <button type="button" onClick={load} title="Refresh" className="ml-auto p-1.5 text-slate-400 hover:text-white"><RefreshCw className="h-4 w-4" /></button>
      </div>

      {!shown.length && <p className="rounded-2xl border border-slate-800 py-12 text-center text-sm text-slate-500">Nothing here.</p>}

      {shown.map(f => {
        const meta = KIND_META[f.kind] ?? KIND_META.other
        const Icon = meta.icon
        const draft = drafts[f.id] ?? f.reply ?? ''
        return (
          <div key={f.id} className={`rounded-2xl border p-4 ${f.status === 'new' ? 'border-fuchsia-500/30 bg-fuchsia-500/[0.04]' : 'border-slate-700/60 bg-slate-900/40'}`}>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${meta.cls}`}><Icon className="h-3.5 w-3.5" />{meta.label}</span>
              <span className={`rounded-md border px-2 py-0.5 font-semibold capitalize ${STATUS_CLS[f.status]}`}>{f.status}</span>
              {f.tool && <span className="text-slate-500">in {f.tool}</span>}
              {f.contact && <span className="text-slate-300">· contact: <b className="text-white">{f.contact}</b></span>}
              <span className="ml-auto text-slate-500">{when(f.created_at)}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm text-slate-100">{f.message}</p>

            <div className="mt-3 space-y-2 border-t border-slate-800 pt-3">
              <textarea value={draft} onChange={e => setDrafts(d => ({ ...d, [f.id]: e.target.value }))} rows={2} maxLength={2000}
                placeholder="Write a reply (the player sees it in the app)…"
                className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-purple-500/60 focus:outline-none" />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => sendReply(f)} disabled={busy === f.id || draft.trim() === (f.reply ?? '')} icon={<Reply className="h-3.5 w-3.5" />}>
                  {f.reply ? 'Update reply' : 'Reply'}
                </Button>
                {f.status === 'new' && <Button size="sm" variant="ghost" disabled={busy === f.id} onClick={() => setStatus(f, 'read')}>Mark read</Button>}
                {f.status !== 'done'
                  ? <Button size="sm" variant="ghost" disabled={busy === f.id} onClick={() => setStatus(f, 'done')} icon={<Check className="h-3.5 w-3.5" />}>Done</Button>
                  : <Button size="sm" variant="ghost" disabled={busy === f.id} onClick={() => setStatus(f, 'read')}>Reopen</Button>}
                {f.replied_at && (
                  <span className="ml-auto text-[11px] text-slate-500">
                    Replied {when(f.replied_at)} · {f.reply_seen ? 'seen by the player' : 'not seen yet'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
