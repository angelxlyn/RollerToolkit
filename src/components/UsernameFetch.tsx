import { useState } from 'react'
import { Search, Loader2, AlertTriangle } from 'lucide-react'
import { fetchRcUser, loadLastUsername, saveLastUsername, type RcUserLookup } from '../lib/rcProfile'
import { formatHashrate } from '../lib/roomOptimizer'
import { cn } from '../lib/utils'

/** "RollerCoin profile name → Fetch" box used by the Optimizer and the Earnings Calculator. */
export function UsernameFetch({ onLoaded, className, compact = false, fallbackHint }: {
  onLoaded: (data: RcUserLookup) => void
  className?: string
  compact?: boolean
  /** Shown under an error, e.g. "You can paste the room data manually below." */
  fallbackHint?: string
}) {
  const [name, setName] = useState(loadLastUsername)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<RcUserLookup | null>(null)

  const go = async () => {
    if (!name.trim() || busy) return
    setBusy(true); setError(null)
    try {
      const data = await fetchRcUser(name)
      saveLastUsername(name.trim())
      setLoaded(data)
      onLoaded(data)
    } catch (e: any) {
      setError(e?.message ?? 'Lookup failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className}>
      <div className="flex gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') go() }}
            placeholder="RollerCoin profile name or rollercoin.com/p/… link"
            aria-label="RollerCoin profile name"
            className="w-full bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white pl-9 pr-3 py-2.5 focus:outline-none focus:border-purple-500 placeholder:text-slate-600"
          />
        </div>
        <button
          onClick={go}
          disabled={busy || !name.trim()}
          className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-purple-500 hover:bg-purple-600 disabled:opacity-50 text-white text-sm font-medium px-4 py-2.5 transition-colors"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Fetch
        </button>
      </div>
      {!compact && !error && !loaded && (
        <p className="text-[11px] text-slate-500 mt-1.5">
          Use the name in your profile link: rollercoin.com/p/<b className="text-slate-400">name</b> (case-sensitive). Only public profile data is read.
        </p>
      )}
      {error && (
        <p className="text-xs text-amber-300 mt-1.5 flex items-start gap-1.5">
          <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
          <span>{error}{fallbackHint && <span className="text-slate-400"> {fallbackHint}</span>}</span>
        </p>
      )}
      {loaded && !error && (
        <div className={cn('mt-2 flex items-center gap-2 text-xs text-slate-300 flex-wrap')}>
          {loaded.profile.leagueImage && (
            <img src={loaded.profile.leagueImage} alt="" className="h-5 w-5 object-contain" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
          )}
          <span className="font-semibold text-white">{loaded.profile.name}</span>
          {loaded.profile.leagueTitle && <span className="text-purple-300">{loaded.profile.leagueTitle}</span>}
          <span className="text-slate-500">·</span>
          <span className="font-mono">{formatHashrate(loaded.power.current_power)}</span>
          <span className="text-slate-500">· fetched {new Date(loaded.fetchedAt).toLocaleTimeString()}</span>
        </div>
      )}
    </div>
  )
}
