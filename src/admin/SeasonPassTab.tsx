import { useEffect, useMemo, useState, useRef } from 'react'
import { Trophy, CheckCircle, AlertTriangle, Trash2, ChevronDown, ChevronUp } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { supabase } from '../lib/supabase'
import { serverNow } from '../lib/serverTime'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { LOCAL_ADMIN, localRows, localUpsert, localDelete } from '../lib/localAdmin'
import { formatHashrate } from '../lib/utils'
import { rcImg } from '../lib/rcImage'
import {
  parseSeasonPass,
  mergeSeasonPass,
  groupSeasonRewardsByLevel,
  type SeasonPassData,
  type SeasonReward,
} from '../lib/rcSeasonPass'

interface SavedSeasonRow {
  id: string
  type: string
  name: string
  start_date: string | null
  end_date: string | null
  data: SeasonPassData
  updated_at: string
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString() : '?')

function rewardCounts(rewards: SeasonReward[] | undefined) {
  const list = rewards ?? []
  const levels = new Set(list.map(r => r.level)).size
  const free = list.filter(r => r.isFree).length
  const pass = list.filter(r => !r.isFree).length
  const extra = list.filter(r => r.isExtra).length
  if (!list.length) return 'no rewards yet'
  return `${levels} levels · ${list.length} rewards (${free} free, ${pass} pass${extra ? `, ${extra} extra` : ''})`
}

function RewardChip({ r }: { r: SeasonReward }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/60 bg-tint-0f0b17 px-2 py-1 text-xs text-slate-200">
      {r.image && (
        <img
          src={rcImg(r.image)}
          className="h-5 w-5 object-contain shrink-0"
          loading="lazy"
          onError={e => { e.currentTarget.style.display = 'none' }}
        />
      )}
      <span className="font-medium text-white">{r.label}</span>
      {r.miner && (
        <span className="text-[11px] text-slate-400">
          ({formatHashrate(r.miner.power)}{r.miner.bonus ? ` · +${r.miner.bonus}%` : ''})
        </span>
      )}
      {r.rack && (
        <span className="text-[11px] text-slate-400">
          ({r.rack.cells ? `${r.rack.cells} cells` : ''}{r.rack.bonus ? `${r.rack.cells ? ' · ' : ''}+${r.rack.bonus}%` : ''})
        </span>
      )}
      {r.pet && (
        <span className="text-[11px] text-amber-300">
          (Hamster{r.pet.ult ? ` · ${r.pet.ult}` : ''})
        </span>
      )}
    </span>
  )
}

function RewardsTable({ rewards }: { rewards: SeasonReward[] }) {
  const groups = useMemo(() => groupSeasonRewardsByLevel(rewards), [rewards])
  if (!groups.length) return <p className="text-xs text-slate-500 py-2">No rewards parsed.</p>
  return (
    <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-700/60 bg-tint-0f0b17">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-tint-1a1328 text-slate-400 border-b border-slate-700/60">
          <tr>
            <th className="text-left py-2 px-3 w-24">Level</th>
            <th className="text-left py-2 px-3">Free</th>
            <th className="text-left py-2 px-3">Event Pass</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {groups.map(g => (
            <tr key={g.level}>
              <td className="py-2 px-3 font-mono text-slate-300 align-top whitespace-nowrap">
                Lvl {g.level}
                {g.isExtra && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-sans">
                    Extra
                  </span>
                )}
              </td>
              <td className="py-2 px-3 align-top">
                {g.free.length ? (
                  <div className="flex flex-wrap gap-1.5">{g.free.map(r => <RewardChip key={r.id} r={r} />)}</div>
                ) : (
                  <span className="text-slate-600">—</span>
                )}
              </td>
              <td className="py-2 px-3 align-top">
                {g.pass.length ? (
                  <div className="flex flex-wrap gap-1.5">{g.pass.map(r => <RewardChip key={r.id} r={r} />)}</div>
                ) : (
                  <span className="text-slate-600">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/**
 * Admin: paste RollerCoin Season Pass responses (`event-config` and paginated `user-rewards`).
 * Stored in `event_data` with type `season_pass` (works with both Supabase and local mode).
 */
export function SeasonPassTab() {
  const { user } = useAuth()
  const [configText, setConfigText] = useState('')
  const [rewardsText, setRewardsText] = useState('')
  const [banner, setBanner] = useState('')
  const [titleOverride, setTitleOverride] = useState('')
  const [addTo, setAddTo] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedSeasonRow[]>([])
  const [expandedId, setExpandedId] = useState<string | null>(null)

  // saves merge the paste into the saved season, so nothing is saved until the saved seasons have loaded
  const savedLoaded = useRef(false)
  const loadSaved = async () => {
    if (LOCAL_ADMIN) {
      savedLoaded.current = true
      const rows = localRows<SavedSeasonRow>('event_data')
        .filter(r => r.type === 'season_pass')
        .sort((a, b) => (b.end_date ?? '').localeCompare(a.end_date ?? ''))
      setSaved(rows)
      return
    }
    const { data, error } = await supabase
      .from('event_data')
      .select('id, type, name, start_date, end_date, data, updated_at')
      .eq('type', 'season_pass')
      .order('end_date', { ascending: false, nullsFirst: true })
    if (error) { savedLoaded.current = false; return }
    setSaved((data as SavedSeasonRow[] | null) ?? [])
    savedLoaded.current = true
  }

  useEffect(() => { loadSaved() }, [])

  const pasteText = [configText, rewardsText].filter(s => s.trim()).join('\n')
  const parsed = useMemo(() => {
    if (!pasteText.trim()) return null
    try { return { ok: parseSeasonPass(pasteText) } } catch (e: any) { return { err: e.message as string } }
  }, [pasteText])
  const p = parsed && 'ok' in parsed ? parsed.ok : null

  const plan = useMemo(() => {
    if (!p) return null
    let row: SavedSeasonRow | null = null
    let reason = ''
    if (p.id) {
      row = saved.find(s => s.id === p.id) ?? null
    } else {
      const pick = addTo || (saved.length === 1 ? saved[0].id : '')
      row = saved.find(s => s.id === pick) ?? null
      if (!row) {
        reason = saved.length
          ? 'This paste only has rewards (no event-config). Pick which saved Season Pass to add them to.'
          : 'This paste only has rewards (no event-config). Paste the event-config response too so the season ID and dates are saved.'
      }
    }
    const id = p.id ?? row?.id ?? null
    const merged = mergeSeasonPass(row?.data, { ...p, banner: banner.trim() || p.banner })
    const displayName = titleOverride.trim()
      || [merged.name, merged.subtitle].filter(Boolean).join(' — ')
      || row?.name
      || 'Season Pass'
    const start = merged.start ?? row?.start_date ?? null
    const end = merged.end ?? row?.end_date ?? null
    if (id && !end && !reason) {
      reason = 'No end date found: paste the event-config response too.'
    }
    return { id, row, merged, displayName, start, end, reason, rewardsOnly: !p.id }
  }, [p, saved, addTo, banner, titleOverride])

  const saveRow = async (row: Record<string, any>) => {
    if (!savedLoaded.current) throw new Error("The saved data hasn't loaded yet (or failed to load): reload the page, then try again. Saving now could replace what's saved with only this paste.")
    if (LOCAL_ADMIN) return localUpsert('event_data', row, 'id')
    await adminMutate('upsert', 'event_data', row, { onConflict: 'id' })
  }
  const removeRow = async (id: string) => {
    if (LOCAL_ADMIN) return localDelete('event_data', 'id', id)
    await adminMutate('delete', 'event_data', undefined, { id })
  }
  const log = (id: string, recordName: string, action = 'update') => {
    if (!LOCAL_ADMIN) {
      adminMutate('insert', 'change_history', {
        table_name: 'event_data',
        action,
        record_id: id,
        record_name: recordName,
        changed_by: user?.email,
      }).catch(err => console.error('Error logging to change_history:', err))
    }
  }

  const setPrice = async (s: SavedSeasonRow, field: 'totalPrice' | 'levelPrice', v: string) => {
    const price = v.trim() === '' ? null : Number(v)
    if (price != null && !(Number.isFinite(price) && price >= 0)) return
    if ((s.data?.[field] ?? null) === price) return
    setError(null); setDone(null)
    const what = field === 'totalPrice' ? 'Total price' : 'Per-level price'
    try {
      await saveRow({ ...s, data: { ...s.data, [field]: price }, updated_at: new Date().toISOString() })
      setDone(price == null ? `${what} of "${s.name}" removed.` : `${what} of "${s.name}" saved: ${price} RLT.`)
      loadSaved()
    } catch (e: any) { setError(e.message ?? 'Could not save the level price') }
  }

  const save = async () => {
    if (!plan || !plan.id || plan.reason) return
    setBusy(true); setError(null); setDone(null)
    try {
      await saveRow({
        id: plan.id,
        type: 'season_pass',
        name: plan.displayName,
        start_date: plan.start,
        end_date: plan.end,
        data: plan.merged,
        updated_at: new Date().toISOString(),
      })
      log(plan.id, plan.displayName)
      setDone(
        plan.row
          ? `Updated "${plan.displayName}" (${rewardCounts(plan.merged.rewards)}).`
          : `Saved "${plan.displayName}" (${rewardCounts(plan.merged.rewards)}).`,
      )
      setConfigText('')
      setRewardsText('')
      setBanner('')
      setTitleOverride('')
      setAddTo('')
      loadSaved()
    } catch (e: any) {
      setError(e.message ?? 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  const deleteSaved = async (s: SavedSeasonRow) => {
    if (!confirm(`Delete saved Season Pass "${s.name}"?`)) return
    try {
      await removeRow(s.id)
      log(s.id, s.name, 'delete')
      loadSaved()
    } catch (e: any) {
      alert(e.message ?? 'Could not delete')
    }
  }

  const now = serverNow()
  const status = (s: SavedSeasonRow) => !s.end_date
    ? <span className="text-amber-300">No end date</span>
    : new Date(s.end_date).getTime() > now
      ? <span className="text-green-400">Active · until {fmt(s.end_date)}</span>
      : <span className="text-slate-500">Ended {fmt(s.end_date)}</span>

  return (
    <div className="space-y-6">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h3 className="font-display font-semibold text-white">Season Pass</h3>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <label className="block">
            <code className="text-xs text-slate-300">event-config</code>
            <textarea
              value={configText}
              onChange={e => { setConfigText(e.target.value); setDone(null); setError(null) }}
              placeholder='{"success":true,"data":{"season":{...},"season_pass":{...}}}'
              spellCheck={false}
              className="mt-1 w-full h-32 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
            />
          </label>
          <label className="block">
            <code className="text-xs text-slate-300">user-rewards</code>
            <textarea
              value={rewardsText}
              onChange={e => { setRewardsText(e.target.value); setDone(null); setError(null) }}
              placeholder='Paste user-rewards responses here...'
              spellCheck={false}
              className="mt-1 w-full h-32 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
            />
          </label>
        </div>

        {p && plan && (
          <div className="mt-4 rounded-xl border border-purple-500/30 bg-purple-500/5 p-3.5 space-y-3 text-sm">
            {plan.rewardsOnly && saved.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                Add rewards to
                <select
                  value={addTo || (saved.length === 1 ? saved[0].id : '')}
                  onChange={e => setAddTo(e.target.value)}
                  className="h-8 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500"
                >
                  {saved.length > 1 && <option value="">Choose a saved Season Pass…</option>}
                  {saved.map(s => (
                    <option key={s.id} value={s.id}>{s.name} ({rewardCounts(s.data?.rewards)})</option>
                  ))}
                </select>
              </label>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={titleOverride}
                onChange={e => setTitleOverride(e.target.value)}
                placeholder={plan.displayName}
                className="h-9 flex-1 min-w-[220px] bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm text-slate-100 focus:outline-none focus:border-purple-500"
              />
              <input
                value={banner}
                onChange={e => setBanner(e.target.value)}
                spellCheck={false}
                placeholder={plan.row?.data?.banner || 'Optional: banner image URL (https://...)'}
                className="h-9 flex-1 min-w-[220px] bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-xs text-slate-100 focus:outline-none focus:border-purple-500 placeholder:text-slate-600"
              />
            </div>

            <div className="text-xs text-slate-300 space-y-1">
              <p>
                <span className="text-slate-400">Dates:</span> {fmt(plan.start)} → {fmt(plan.end)}
                {plan.merged.maxGeneralLevels != null && <> · <span className="text-slate-400">General levels:</span> {plan.merged.maxGeneralLevels}</>}
                {plan.merged.levelStep != null && <> · <span className="text-slate-400">XP/level:</span> {plan.merged.levelStep.toLocaleString()}</>}
                {plan.merged.maxXp != null && <> · <span className="text-slate-400">Max XP:</span> {plan.merged.maxXp.toLocaleString()}</>}
                {plan.merged.youtubeId && <> · <span className="text-slate-400">YouTube:</span> <code>{plan.merged.youtubeId}</code></>}
              </p>
              {plan.merged.mainDescription && (
                <p className="text-slate-400 italic">"{plan.merged.mainDescription}"</p>
              )}
              <p>
                <span className="text-slate-400">This paste:</span> {rewardCounts(p.rewards)}
                {plan.row && (
                  <> · <b className="text-sky-300">merges into "{plan.row.name}"</b> → {rewardCounts(plan.merged.rewards)}</>
                )}
                {!plan.row && plan.id && <> · <b className="text-green-300">new season</b></>}
              </p>
            </div>

            {p.rewards.length > 0 && <RewardsTable rewards={p.rewards} />}

            {plan.reason && (
              <p className="text-xs text-amber-300 flex items-start gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                {plan.reason}
              </p>
            )}
          </div>
        )}

        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={save} loading={busy} disabled={!p || !plan?.id || !!plan?.reason}>
            {plan?.row ? 'Update Season Pass' : 'Save Season Pass'}
          </Button>
          {parsed && 'err' in parsed && (
            <span className="text-xs text-amber-300 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />{parsed.err}
            </span>
          )}
          {done && (
            <span className="text-xs text-green-400 flex items-center gap-1">
              <CheckCircle className="h-3.5 w-3.5" />{done}
            </span>
          )}
          {error && (
            <span className="text-xs text-red-400 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />{error}
            </span>
          )}
        </div>
      </Card>

      <Card>
        <h3 className="font-display font-semibold text-white mb-1">Saved Seasons</h3>
        {saved.length ? (
          <ul className="divide-y divide-slate-700/50">
            {saved.map(s => {
              const isOpen = expandedId === s.id
              return (
                <li key={s.id} className="py-3 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                    <div className="min-w-0">
                      <p className="text-white font-semibold">{s.name}</p>
                      <p className="text-xs">
                        {status(s)} <span className="text-slate-500">· {rewardCounts(s.data?.rewards)} · updated {fmt(s.updated_at)}</span>
                      </p>
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                      {/* autocomplete prices (RollerCoin's market offers need a login): total at level 1, less per level after */}
                      {([['totalPrice', 'Total price', 'RLT to autocomplete the pass from level 1'], ['levelPrice', 'Per level', 'RLT less for each level after level 1']] as const).map(([field, label, hint]) => (
                        <label key={field} className="flex items-center gap-1.5 text-xs text-slate-400" title={hint}>
                          {label}
                          <input type="number" min={0} step="0.01" defaultValue={s.data?.[field] ?? ''} key={`${s.id}-${field}-${s.data?.[field] ?? ''}`}
                            onBlur={e => setPrice(s, field, e.target.value)} placeholder="RLT"
                            className={`h-8 w-24 bg-tint-0f0b17 border rounded-lg px-2 text-xs text-slate-100 focus:outline-none focus:border-purple-500 ${s.data?.[field] ? 'border-slate-700' : 'border-amber-500/60'}`} />
                        </label>
                      ))}
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : s.id)}
                        className="h-8 px-2.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white hover:border-slate-600 inline-flex items-center gap-1"
                      >
                        {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        {isOpen ? 'Hide rewards' : 'View rewards'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSaved(s)}
                        title="Delete"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-slate-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {isOpen && <RewardsTable rewards={s.data?.rewards ?? []} />}
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-400">No Season Pass saved yet.</p>
        )}
      </Card>
    </div>
  )
}
