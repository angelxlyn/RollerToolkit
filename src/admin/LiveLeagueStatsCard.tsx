import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileJson, KeyRound, Radio, RefreshCw, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { pushTableToSheets } from '../lib/sheets'
import { adminMutate } from '../lib/adminApi'
import { loadBlockRows, saveBlockValues } from '../lib/blockData'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'
import { LEAGUE_NAMES, parseAllLeagues } from '../lib/liveLeague'
import { useLeagues } from '../hooks/useLeagues'

/** Live stats are used for this long after they were read (matches LIVE_MAX_AGE_MS in api/rollercoin/league.ts) */
const LIVE_HOURS = 6

function ago(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}

interface CollectorStatus { hasLogin: boolean; status: string; lastOkAt: string | null; lastRunAt: string | null; lastError: string | null; leagues: number | null; questAt?: string | null }

/**
 * The collector login: a RollerCoin login session (its refresh key) the server uses to read every league's live
 * stats by itself, at most every 5 minutes. The key goes to the server only; it's never shown again.
 */
function CollectorLogin({ onCollected }: { onCollected: () => void }) {
  const [st, setSt] = useState<CollectorStatus | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<'save' | 'collect' | 'clear' | null>(null)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const loadStatus = useCallback(async () => {
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      setSt(await (await fetch('/api/rollercoin/league?collector=status', { headers: token ? { Authorization: `Bearer ${token}` } : {} })).json())
    } catch { setSt(null) }
  }, [])
  useEffect(() => { loadStatus() }, [loadStatus])

  const save = async (value: string) => {
    setBusy(value ? 'save' : 'clear'); setMsg(null)
    try {
      await adminMutate('upsert', 'rc_collector', { id: 1, refresh_token: value })
      setKey('')
      setMsg({ ok: true, text: value ? 'Saved. Press Collect now to check it works.' : 'Collector login removed.' })
      loadStatus()
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Could not save.' }) } finally { setBusy(null) }
  }
  const collect = async () => {
    setBusy('collect'); setMsg(null)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const r = await (await fetch('/api/rollercoin/league?collect=1&force=1', { headers: token ? { Authorization: `Bearer ${token}` } : {} })).json()
      setMsg(r?.ok ? { ok: true, text: `Collected ${r.leagues} leagues.` } : { ok: false, text: r?.reason || r?.error || 'Did not collect.' })
      if (r?.ok) onCollected()
      loadStatus()
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'Collect failed.' }) } finally { setBusy(null) }
  }

  const tone = !st || !st.hasLogin ? 'text-slate-400' : st.status === 'ok' ? 'text-green-400' : st.status === 'new' ? 'text-slate-300' : 'text-red-400'
  const label = !st ? 'Checking…'
    : !st.hasLogin ? 'Not set: live stats only come from your uploads.'
    : st.status === 'ok' ? `Working · last collected ${st.lastOkAt ? ago(st.lastOkAt) : '—'}${st.leagues ? ` · ${st.leagues} leagues` : ''}${st.lastError ? ` · ${st.lastError}` : ''}`
    : st.status === 'new' ? 'Set, not used yet.'
    : st.status === 'expired' ? 'Expired: set a new login below.'
    : `Problem: ${st.lastError ?? 'unknown'}`

  return (
    <div className="space-y-2 rounded-xl border border-slate-700/60 bg-slate-950/40 p-3">
      <div className="flex items-start gap-2">
        <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-purple-300" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-white">Collector login</p>
          <p className="text-[11px] text-slate-400">
            Lets the server read every league's live stats by itself (at most every 5 minutes, while someone uses Earnings).
            In an InPrivate / Incognito window, log in to RollerCoin, press F12 → Application → Local storage → rollercoin.com,
            copy the <b>refreshToken</b> value, paste it here, then close that window <b>without logging out</b>.
          </p>
          <p className={`mt-1 text-[11px] ${tone}`}>{label}</p>
          {st?.hasLogin && <p className="text-[11px] text-slate-500">Daily quest: {st.questAt ? `collected ${ago(st.questAt)}` : 'not collected yet'} (every day at 8 AM UTC+8, retrying every 5 minutes until 8:30). Event, miner and recipe pages have a Fetch from RollerCoin button.</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="password" value={key} onChange={e => { setKey(e.target.value); setMsg(null) }} placeholder={st?.hasLogin ? 'Paste a new refreshToken to replace it' : 'Paste the refreshToken value'}
          autoComplete="off" spellCheck={false}
          className="h-8 min-w-0 flex-1 basis-56 rounded-lg border border-slate-700 bg-slate-950/60 px-2.5 text-xs text-slate-200 placeholder:text-slate-600 focus:border-purple-500/60 focus:outline-none" />
        <Button size="sm" onClick={() => save(key)} disabled={!!busy || !key.trim()} icon={<KeyRound className="h-3.5 w-3.5" />}>{busy === 'save' ? 'Saving…' : 'Save'}</Button>
        <Button size="sm" variant="secondary" onClick={collect} disabled={!!busy || !st?.hasLogin} icon={<RefreshCw className={`h-3.5 w-3.5 ${busy === 'collect' ? 'animate-spin' : ''}`} />}>{busy === 'collect' ? 'Collecting…' : 'Collect now'}</Button>
        {st?.hasLogin && <button type="button" onClick={() => save('')} disabled={!!busy} className="text-xs text-slate-400 hover:text-red-300">Remove</button>}
      </div>
      {msg && <p className={`text-[11px] ${msg.ok ? 'text-green-400' : 'text-red-400'}`}>{msg.text}</p>}
    </div>
  )
}

/**
 * Upload every league's live stats (copied with the RollerCoin console script) so all users'
 * earnings calculators use them for the next few hours instead of RollerCoin's daily average.
 */
export function LiveLeagueStatsCard({ onBlocksUpdated }: { onBlocksUpdated?: () => void } = {}) {
  const { user } = useAuth()
  // the leagues table's names (admin → Leagues), the built-in ones until it has loaded
  const { leagues } = useLeagues()
  const leagueNames = useMemo(() => (leagues.length ? leagues.map(l => l.name.toUpperCase()) : LEAGUE_NAMES), [leagues])
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    // only your uploads (the site also keeps the last daily average here, for when RollerCoin is down)
    const { data } = await supabase.from('league_live_stats').select('*')
    setSaved(Object.fromEntries((data ?? []).filter((r: { basis?: string }) => !r.basis || r.basis === 'live').map((r: { league: string; captured_at: string }) => [r.league, r.captured_at])))
  }, [])
  useEffect(() => { load() }, [load])

  const readFile = async (file: File | undefined, andUpload = false) => {
    if (!file) return
    const t = await file.text()
    setText(t)
    setMessage(null)
    // dropped: upload it right away when it's the script's all-leagues file
    if (andUpload) {
      const p = t.trim() ? parseAllLeagues(t, leagueNames) : null
      if (p && Object.keys(p.leagues).length) await upload(p)
    }
  }
  const [dragging, setDragging] = useState(false)

  const parsed = useMemo(() => (text.trim() ? parseAllLeagues(text, leagueNames) : null), [text, leagueNames])
  const count = parsed ? Object.keys(parsed.leagues).length : 0

  // p: the stats to upload (a dropped file uploads straight away, before the text box state updates)
  const upload = async (p: ReturnType<typeof parseAllLeagues> | null = parsed) => {
    const count = p ? Object.keys(p.leagues).length : 0
    if (!p || count === 0) return
    setBusy(true)
    setMessage(null)
    try {
      const now = new Date().toISOString()
      const rows = Object.entries(p.leagues).map(([league, currencies]) => ({ league, currencies, captured_at: p.capturedAt, updated_at: now, basis: 'live' }))
      await adminMutate('upsert', 'league_live_stats', rows, { onConflict: 'league' })
      await adminMutate('insert', 'change_history', {
        table_name: 'league_live_stats', action: 'update', record_id: 'all_leagues', record_name: `${count} leagues`,
        changes: { captured_at: p.capturedAt, leagues: Object.keys(p.leagues) }, changed_by: user?.email,
      })

      // current rewards, to tell users which ones changed
      const before = (await loadBlockRows()).rewards
      const oldByLeague = new Map(before.map(r => [r.league.toUpperCase(), r as unknown as Record<string, unknown>]))
      const rewardChanges: { league: string; currency: string; previous: number; next: number }[] = []
      for (const [league, currencies] of Object.entries(p.leagues)) {
        for (const [key, c] of Object.entries(currencies)) {
          const old = oldByLeague.get(league.toUpperCase())?.[key]
          if (!c || old == null || old === '') continue
          const previous = Number(old)
          // ignore float noise: RollerCoin rewards have at most ~10 decimals
          if (Number.isFinite(previous) && Math.abs(previous - c.perBlock) > Math.max(1e-12, Math.abs(previous) * 1e-9)) {
            rewardChanges.push({ league, currency: key, previous, next: c.perBlock })
          }
        }
      }

      // the same numbers go into Block Rewards / Block Times (each coin that has stats; others keep their value)
      const updated: { rewards: Record<string, Record<string, number>>; times: Record<string, Record<string, number>> } = { rewards: {}, times: {} }
      for (const [league, currencies] of Object.entries(p.leagues)) {
        const rewards: Record<string, number> = {}, times: Record<string, number> = {}
        for (const [key, c] of Object.entries(currencies)) {
          if (!c) continue
          rewards[key] = c.perBlock
          if (c.blockTimeSec) times[key] = c.blockTimeSec
        }
        updated.rewards[league] = rewards
        updated.times[league] = times
      }
      await saveBlockValues('rewards', updated.rewards, now)
      await saveBlockValues('times', updated.times, now)
      // 'live_upload' (only when a reward changed) is what makes the earnings calculator show the reward-change pop-up
      await adminMutate('insert', 'change_history', {
        table_name: 'block_rewards', action: rewardChanges.length ? 'live_upload' : 'update', record_id: 'all_leagues',
        record_name: 'Live league stats upload',
        changes: { captured_at: p.capturedAt, reward_changes: rewardChanges, block_rewards: updated.rewards, block_times: updated.times },
        changed_by: user?.email,
      })
      onBlocksUpdated?.()

      setText('')
      setMessage({ ok: true, text: `Uploaded ${count} leagues and updated Block Rewards / Block Times. Pushing to Google Sheets…` })
      load()
      const [rewardsPushed, timesPushed] = await Promise.all([pushTableToSheets('block_rewards'), pushTableToSheets('block_times')])
      setMessage(rewardsPushed && timesPushed
        ? { ok: true, text: `Uploaded ${count} leagues, updated Block Rewards / Block Times and Google Sheets.${rewardChanges.length ? ` ${rewardChanges.length} reward changes; users will see them in the calculator.` : ' No reward changes.'}` }
        : { ok: false, text: `Uploaded ${count} leagues and updated Block Rewards / Block Times, but the Google Sheets push failed for ${[!rewardsPushed && 'rewards', !timesPushed && 'times'].filter(Boolean).join(' and ')}. Check the console.` })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Upload failed.' })
    } finally {
      setBusy(false)
    }
  }

  const fresh = leagueNames.filter(l => saved[l] && Date.now() - new Date(saved[l]).getTime() < LIVE_HOURS * 3600000).length
  const newest = Object.values(saved).sort().pop()

  return (
    // drop the script's file anywhere on the card: it's read and uploaded straight away
    <div className={`relative rounded-2xl border p-4 space-y-3 transition-colors ${dragging ? 'border-purple-400 bg-purple-500/10' : 'border-slate-700/60 bg-slate-900/40'}`}
      onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragging(true) } }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => { e.preventDefault(); setDragging(false); if (!busy) readFile(e.dataTransfer.files?.[0], true) }}>
      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-purple-400 bg-slate-950/70">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-purple-200"><FileJson className="h-4 w-4" /> Drop to upload</span>
        </div>
      )}
      <div className="flex items-start gap-3">
        <Radio className="h-5 w-5 text-green-400 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">Live league stats</h3>
          <p className="text-xs text-slate-400">
            Run the RollerCoin console script with ALL_LEAGUES on, then drag the file it downloads onto this box (it uploads right away), choose it, or paste its contents. The earnings calculator uses these until the collector saves newer live stats.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {newest ? `Last upload read ${ago(newest)} · ${fresh} of ${leagueNames.length} leagues live now` : 'Nothing uploaded yet'}
          </p>
        </div>
      </div>
      <textarea value={text} onChange={e => { setText(e.target.value); setMessage(null) }} rows={3}
        placeholder='{"capturedAt":"…","leagues":{"BRONZE I":{…},…}}'
        className="w-full rounded-xl bg-slate-950/60 border border-slate-700 px-3 py-2 text-xs font-mono text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-purple-500/60" />
      <div className="flex items-center gap-3 flex-wrap">
        <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white hover:border-purple-500/50 cursor-pointer transition">
          <FileJson className="h-3.5 w-3.5" /> Choose file
          <input type="file" accept=".json,application/json" className="hidden"
            onChange={e => { readFile(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <Button size="sm" onClick={() => upload()} disabled={busy || count === 0} icon={<Upload className="h-3.5 w-3.5" />}>
          {busy ? 'Uploading…' : count ? `Upload ${count} leagues` : 'Upload'}
        </Button>
        <span className={`text-xs ${message ? (message.ok ? 'text-green-400' : 'text-red-400') : 'text-slate-400'}`}>
          {message?.text
            ?? (!text.trim() ? ''
              : !parsed ? 'This isn’t the all-leagues JSON from the script.'
              : `Read ${ago(parsed.capturedAt)}${parsed.missing.length ? ` · missing: ${parsed.missing.join(', ')}` : ' · all leagues'}`)}
        </span>
      </div>
      <CollectorLogin onCollected={() => { load(); onBlocksUpdated?.() }} />
    </div>
  )
}
