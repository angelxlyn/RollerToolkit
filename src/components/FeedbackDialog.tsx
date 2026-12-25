import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bug, Lightbulb, MessageSquare, Send, X, CheckCircle } from 'lucide-react'
import { myFeedback, markRepliesSeen, sendFeedback, type FeedbackItem, type FeedbackKind } from '../lib/feedbackApi'

/**
 * Send feedback (suggestion, bug, other) and read the replies. No account: this browser's private key
 * ties the messages to it, so replies show up here (on the same browser).
 */

const KINDS: { id: FeedbackKind; label: string; icon: typeof Bug }[] = [
  { id: 'suggestion', label: 'Suggestion', icon: Lightbulb },
  { id: 'bug', label: 'Bug', icon: Bug },
  { id: 'other', label: 'Other', icon: MessageSquare },
]
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** this browser's feedback and whether a reply hasn't been read yet (for a dot on the button) */
export function useMyFeedback() {
  const [items, setItems] = useState<FeedbackItem[]>([])
  const reload = () => myFeedback().then(setItems).catch(() => { /* offline: keep what we have */ })
  // checked when the page loads, when the tab is shown again, and every few minutes, so a reply shows up
  // without a reload (nothing is asked before this browser has sent anything)
  useEffect(() => {
    reload()
    const onShow = () => { if (document.visibilityState === 'visible') reload() }
    document.addEventListener('visibilitychange', onShow)
    const t = setInterval(onShow, 3 * 60_000)
    return () => { document.removeEventListener('visibilitychange', onShow); clearInterval(t) }
  }, [])
  return { items, unread: items.filter(f => f.reply && !f.reply_seen).length, reload, setItems }
}

export function FeedbackDialog({ open, onClose, tool, mine }: {
  open: boolean
  onClose: () => void
  tool?: string
  mine: ReturnType<typeof useMyFeedback>
}) {
  const [tab, setTab] = useState<'send' | 'mine'>('send')
  const [kind, setKind] = useState<FeedbackKind>('suggestion')
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [website, setWebsite] = useState('')   // hidden: only bots fill it in
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  // opening it checks for replies again; an unread reply is shown straight away
  useEffect(() => { if (open) { setNote(null); setTab(mine.unread ? 'mine' : 'send'); mine.reload() } }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open && mine.unread) setTab('mine') }, [open, mine.unread])
  // reading the replies marks them seen
  useEffect(() => {
    if (open && tab === 'mine' && mine.unread) {
      markRepliesSeen().then(() => mine.setItems(list => list.map(f => (f.reply ? { ...f, reply_seen: true } : f)))).catch(() => {})
    }
  }, [open, tab, mine.unread]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const submit = async () => {
    if (message.trim().length < 3) { setNote({ ok: false, text: 'Please write a little more.' }); return }
    setBusy(true); setNote(null)
    try {
      await sendFeedback({ kind, message: message.trim(), contact: contact.trim() || undefined, tool, website })
      setMessage('')
      setNote({ ok: true, text: 'Thanks! Your feedback was sent. Replies will show under "My feedback".' })
      mine.reload()
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : 'Could not send. Please try again.' })
    } finally { setBusy(false) }
  }

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose} role="presentation">
      <div role="dialog" aria-modal="true" aria-labelledby="feedback-title" onClick={e => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-700 bg-tint-171225 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-700/70 px-5 py-4">
          <h2 id="feedback-title" className="font-display text-lg font-bold text-white">Feedback</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
        <div className="flex gap-1 border-b border-slate-700/70 px-5 pt-3">
          {(['send', 'mine'] as const).map(t => (
            <button key={t} type="button" onClick={() => setTab(t)}
              className={`relative -mb-px rounded-t-lg border-b-2 px-3 pb-2 text-sm font-semibold transition ${tab === t ? 'border-purple-400 text-white' : 'border-transparent text-slate-400 hover:text-white'}`}>
              {t === 'send' ? 'Send feedback' : `My feedback${mine.items.length ? ` (${mine.items.length})` : ''}`}
              {t === 'mine' && mine.unread > 0 && <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-fuchsia-400" />}
            </button>
          ))}
        </div>

        <div className="overflow-y-auto p-5">
          {tab === 'send' ? (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {KINDS.map(k => {
                  const Icon = k.icon
                  return (
                    <button key={k.id} type="button" onClick={() => setKind(k.id)} aria-pressed={kind === k.id}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-sm font-semibold transition ${kind === k.id ? 'border-purple-400/60 bg-purple-500/20 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
                      <Icon className="h-4 w-4" />{k.label}
                    </button>
                  )
                })}
              </div>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Message</span>
                <textarea value={message} onChange={e => setMessage(e.target.value)} rows={5} maxLength={2000}
                  placeholder={kind === 'bug' ? 'What happened, and what did you expect?' : kind === 'suggestion' ? 'What would make RollerToolkit better?' : 'What\'s on your mind?'}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-purple-500/60 focus:outline-none" />
                <span className="mt-0.5 block text-right text-[11px] text-slate-600">{message.length}/2000</span>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Your Discord or RollerCoin name <span className="normal-case text-slate-600">(optional)</span></span>
                <input value={contact} onChange={e => setContact(e.target.value)} maxLength={100} placeholder="So I can reach you if needed"
                  className="h-10 w-full rounded-xl border border-slate-700 bg-slate-950/60 px-3 text-sm text-slate-100 placeholder:text-slate-600 focus:border-purple-500/60 focus:outline-none" />
              </label>
              {/* bots fill in every field; people never see this one */}
              <input value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true"
                className="absolute -left-[9999px] h-0 w-0 opacity-0" name="website" />
              {note && (
                <p className={`flex items-start gap-1.5 text-sm ${note.ok ? 'text-green-400' : 'text-red-400'}`}>
                  {note.ok && <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />}{note.text}
                </p>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] text-slate-500">Replies show up here, on this browser.</span>
                <button type="button" onClick={submit} disabled={busy || message.trim().length < 3}
                  className="inline-flex items-center gap-2 rounded-xl bg-purple-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-purple-500 disabled:opacity-50">
                  <Send className="h-4 w-4" />{busy ? 'Sending…' : 'Send'}
                </button>
              </div>
            </div>
          ) : !mine.items.length ? (
            <p className="py-10 text-center text-sm text-slate-500">You haven't sent any feedback from this browser yet.</p>
          ) : (
            <div className="space-y-3">
              {mine.items.map(f => {
                const k = KINDS.find(x => x.id === f.kind) ?? KINDS[2]
                const Icon = k.icon
                return (
                  <div key={f.id} className="rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Icon className="h-3.5 w-3.5" />{k.label}
                      <span className="ml-auto">{when(f.created_at)}</span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm text-slate-200">{f.message}</p>
                    {f.reply ? (
                      <div className="mt-2.5 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-2">
                        <p className="text-[11px] font-semibold text-purple-200">Reply from @itsseraphyn{f.replied_at ? ` · ${when(f.replied_at)}` : ''}</p>
                        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-100">{f.reply}</p>
                      </div>
                    ) : (
                      <p className="mt-2 text-[11px] text-slate-500">{f.status === 'new' ? 'Sent · not read yet' : f.status === 'read' ? 'Read · no reply yet' : 'Done'}</p>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
