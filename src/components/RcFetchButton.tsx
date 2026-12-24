import { useState } from 'react'
import { CloudDownload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cn } from '../lib/utils'

/**
 * Admin: "Fetch from RollerCoin". Reads the same RollerCoin responses the admin would paste, with the collector login
 * (Admin → Block Settings), and hands them over as text, so the paste boxes fill in and everything after works as if
 * pasted (preview, then save). paths: RollerCoin addresses (/api/…), in the order onLoaded gets them.
 */
export function RcFetchButton({ paths, onLoaded, label = 'Fetch from RollerCoin', className }: {
  paths: string[]; onLoaded: (texts: string[]) => void; label?: string; className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async () => {
    setBusy(true); setMsg(null)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const texts: string[] = []
      for (const p of paths) {
        const r = await fetch(`/api/rollercoin/league?rc=${encodeURIComponent(p)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
        const j = await r.json().catch(() => null)
        if (!r.ok || !j?.ok) throw new Error(j?.error || `Could not read ${p} (${r.status}).`)
        texts.push(JSON.stringify(j.data))
      }
      onLoaded(texts)
      setMsg({ ok: true, text: `Fetched ${paths.length === 1 ? 'it' : `${paths.length} responses`}. Check the preview, then save.` })
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Fetch failed.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('flex flex-wrap items-center gap-2', className)}>
      <button type="button" onClick={run} disabled={busy} title={`Reads ${paths.map(p => p.replace(/^\/api\//, '')).join(', ')} with the collector login`}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/20 disabled:opacity-50">
        <CloudDownload className={cn('h-3.5 w-3.5', busy && 'animate-pulse')} />{busy ? 'Fetching…' : label}
      </button>
      {msg && <span className={cn('text-xs', msg.ok ? 'text-green-400' : 'text-red-400')}>{msg.text}</span>}
    </div>
  )
}
