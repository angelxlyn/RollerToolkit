import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileJson, Radio, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { pushTableToSheets } from '../lib/sheets'
import { adminMutate } from '../lib/adminApi'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'
import { LEAGUE_NAMES, parseAllLeagues } from '../lib/liveLeague'

/** Live stats are used for this long after they were read (matches LIVE_MAX_AGE_MS in api/rollercoin/league.ts) */
const LIVE_HOURS = 6

function ago(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  if (min < 60) return `${min} min ago`
  const h = Math.floor(min / 60)
  return h < 48 ? `${h} h ago` : `${Math.floor(h / 24)} days ago`
}

/**
 * Upload every league's live stats (copied with the RollerCoin console script) so all users'
 * earnings calculators use them for the next few hours instead of RollerCoin's daily average.
 */
export function LiveLeagueStatsCard({ onBlocksUpdated }: { onBlocksUpdated?: () => void } = {}) {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('league_live_stats').select('league, captured_at')
    setSaved(Object.fromEntries((data ?? []).map((r: { league: string; captured_at: string }) => [r.league, r.captured_at])))
  }, [])
  useEffect(() => { load() }, [load])

  const readFile = async (file: File | undefined) => {
    if (!file) return
    setText(await file.text())
    setMessage(null)
  }

  const parsed = useMemo(() => (text.trim() ? parseAllLeagues(text) : null), [text])
  const count = parsed ? Object.keys(parsed.leagues).length : 0

  const upload = async () => {
    if (!parsed || count === 0) return
    setBusy(true)
    setMessage(null)
    try {
      const now = new Date().toISOString()
      const rows = Object.entries(parsed.leagues).map(([league, currencies]) => ({ league, currencies, captured_at: parsed.capturedAt, updated_at: now }))
      await adminMutate('upsert', 'league_live_stats', rows, { onConflict: 'league' })
      await adminMutate('insert', 'change_history', {
        table_name: 'league_live_stats', action: 'update', record_id: 'all_leagues', record_name: `${count} leagues`,
        changes: { captured_at: parsed.capturedAt, leagues: Object.keys(parsed.leagues) }, changed_by: user?.email,
      })

      // current rewards, to tell users which ones changed
      const { data: before } = await supabase.from('block_rewards').select('*')
      const oldByLeague = new Map((before ?? []).map((r: Record<string, unknown>) => [String(r.league), r]))
      const rewardChanges: { league: string; currency: string; previous: number; next: number }[] = []
      for (const [league, currencies] of Object.entries(parsed.leagues)) {
        for (const [key, c] of Object.entries(currencies)) {
          const old = oldByLeague.get(league)?.[key]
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
      await Promise.all(Object.entries(parsed.leagues).flatMap(([league, currencies]) => {
        const rewards: Record<string, number> = {}, times: Record<string, number> = {}
        for (const [key, c] of Object.entries(currencies)) {
          if (!c) continue
          rewards[key] = c.perBlock
          if (c.blockTimeSec) times[key] = c.blockTimeSec
        }
        updated.rewards[league] = rewards
        updated.times[league] = times
        return [
          adminMutate('update', 'block_rewards', { ...rewards, updated_at: now }, { league }),
          ...(Object.keys(times).length ? [adminMutate('update', 'block_times', { ...times, updated_at: now }, { league })] : []),
        ]
      }))
      // 'live_upload' (only when a reward changed) is what makes the earnings calculator show the reward-change pop-up
      await adminMutate('insert', 'change_history', {
        table_name: 'block_rewards', action: rewardChanges.length ? 'live_upload' : 'update', record_id: 'all_leagues',
        record_name: 'Live league stats upload',
        changes: { captured_at: parsed.capturedAt, reward_changes: rewardChanges, block_rewards: updated.rewards, block_times: updated.times },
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

  const fresh = LEAGUE_NAMES.filter(l => saved[l] && Date.now() - new Date(saved[l]).getTime() < LIVE_HOURS * 3600000).length
  const newest = Object.values(saved).sort().pop()

  return (
    <div className="rounded-2xl border border-slate-700/60 bg-slate-900/40 p-4 space-y-3">
      <div className="flex items-start gap-3">
        <Radio className="h-5 w-5 text-green-400 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-white">Live league stats</h3>
          <p className="text-xs text-slate-400">
            Run the RollerCoin console script with ALL_LEAGUES on, then choose the file it downloads (or paste its contents). The earnings calculator uses these for {LIVE_HOURS} hours, then goes back to the daily average.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {newest ? `Last upload read ${ago(newest)} · ${fresh} of ${LEAGUE_NAMES.length} leagues live now` : 'Nothing uploaded yet'}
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
        <Button size="sm" onClick={upload} disabled={busy || count === 0} icon={<Upload className="h-3.5 w-3.5" />}>
          {busy ? 'Uploading…' : count ? `Upload ${count} leagues` : 'Upload'}
        </Button>
        <span className={`text-xs ${message ? (message.ok ? 'text-green-400' : 'text-red-400') : 'text-slate-400'}`}>
          {message?.text
            ?? (!text.trim() ? ''
              : !parsed ? 'This isn’t the all-leagues JSON from the script.'
              : `Read ${ago(parsed.capturedAt)}${parsed.missing.length ? ` · missing: ${parsed.missing.join(', ')}` : ' · all leagues'}`)}
        </span>
      </div>
    </div>
  )
}
