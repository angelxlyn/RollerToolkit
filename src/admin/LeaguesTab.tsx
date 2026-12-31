import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { leagueImageUrl } from '../lib/leagues'
import { formatPower } from '../lib/utils'
import { useAuth } from '../context/AuthContext'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { ErrorState } from '../components/ui/ErrorState'

interface LeagueRow { id: string; name: string; min_power_gh: number | string; sort_order: number; rc_league_id?: string | null }
/** one league as typed (every field text, so half-typed numbers stay); was = its id when loaded (empty: new) */
interface Draft { was: string; id: string; name: string; min_power_gh: string; rc_league_id: string }

const toDraft = (r: LeagueRow): Draft => ({ was: r.id, id: r.id, name: r.name, min_power_gh: String(r.min_power_gh ?? ''), rc_league_id: r.rc_league_id ?? '' })
const num = (v: string) => { const n = Number(v.replace(/,/g, '')); return v.trim() === '' || !Number.isFinite(n) ? null : n }
const INPUT = 'bg-tint-0a0710 border border-slate-700/80 rounded-lg text-xs text-white px-2 py-1.5 font-mono focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/20'

function problem(d: Draft, all: Draft[]): string | null {
  if (!/^[a-z0-9]+$/i.test(d.id.trim())) return 'Picture ID: letters and numbers only'
  if (all.filter(x => x.id.trim() === d.id.trim()).length > 1) return `Picture ID ${d.id.trim()} is used twice`
  const name = d.name.trim().toUpperCase()
  if (!name) return 'Name is empty'
  if (all.filter(x => x.name.trim().toUpperCase() === name).length > 1) return `${name} is there twice`
  const min = num(d.min_power_gh)
  if (min === null || min < 0) return 'Min power: a number of Gh/s, 0 or more'
  return null
}

/** Admin: the leagues (the "leagues" table): names, order, the power each starts at, and RollerCoin's ids for them. */
export function LeaguesTab({ onSaved }: { onSaved?: () => void }) {
  const { user } = useAuth()
  const [rows, setRows] = useState<Draft[] | null>(null)
  const [saved, setSaved] = useState('')
  const [removed, setRemoved] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  const load = async () => {
    setError(null)
    const { data, error } = await supabase.from('leagues').select('*').order('sort_order', { ascending: true })
    if (error) { setError(error.message); return }
    const drafts = (data as LeagueRow[]).map(toDraft)
    setRows(drafts); setSaved(JSON.stringify(drafts)); setRemoved([])
  }
  useEffect(() => { void load() }, [])

  if (error) return <ErrorState title="Could not load the leagues" message={`${error} (run the latest supabase/schema.sql)`} onRetry={load} />
  if (!rows) return <Spinner size="lg" label="Loading leagues..." className="py-12" />

  const changed = removed.length > 0 || JSON.stringify(rows) !== saved
  const problems = rows.map(d => problem(d, rows))
  const firstProblem = problems.findIndex(Boolean)
  const set = (i: number, patch: Partial<Draft>) => setRows(rows.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= rows.length) return
    const next = [...rows];[next[i], next[j]] = [next[j], next[i]]
    setRows(next)
  }
  const remove = (i: number) => {
    const d = rows[i]
    if (d.was && !confirm(`Delete ${d.name}? Its block rewards and block times are deleted with it when you save.`)) return
    if (d.was) setRemoved([...removed, d.was])
    setRows(rows.filter((_, j) => j !== i))
  }

  const save = async () => {
    if (firstProblem >= 0) return
    setSaving(true); setMessage(null)
    try {
      const now = new Date().toISOString()
      for (const id of removed) await adminMutate('delete', 'leagues', undefined, { id })
      // a changed picture ID: the row's id changes (its block rewards follow it)
      for (const d of rows) if (d.was && d.was !== d.id.trim()) await adminMutate('update', 'leagues', { id: d.id.trim() }, { id: d.was })
      // names first under a temporary one, so swapping two names doesn't clash on the way
      const upserts = rows.map((d, i) => ({
        id: d.id.trim(), name: d.name.trim().toUpperCase().replace(/\s+/g, ' '), min_power_gh: num(d.min_power_gh),
        rc_league_id: d.rc_league_id.trim() || null, sort_order: i + 1, updated_at: now,
      }))
      await adminMutate('upsert', 'leagues', upserts.map(u => ({ ...u, name: `${u.name} (saving ${u.id})` })), { onConflict: 'id' })
      await adminMutate('upsert', 'leagues', upserts, { onConflict: 'id' })
      await adminMutate('insert', 'change_history', {
        table_name: 'leagues', action: 'update', record_id: 'all', record_name: 'Leagues',
        changes: { leagues: upserts.map(u => u.name), removed }, changed_by: user?.email,
      })
      await load()
      onSaved?.()
      setMessage({ ok: true, text: 'Saved. Pushing to Google Sheets…' })
      const pushed = await pushTableToSheets('leagues')
      setMessage(pushed ? { ok: true, text: 'Saved and pushed to Google Sheets.' } : { ok: false, text: 'Saved, but the Google Sheets push failed (is a Leagues sheet linked on the Overview tab?).' })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Saving failed.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-3">
      <Card>
        <p className="text-xs leading-relaxed text-slate-400">
          The leagues, lowest first. <b className="text-slate-200">Min power</b> is in Gh/s (where the league starts).
          The <b className="text-slate-200">Picture ID</b> is the league&apos;s icon on RollerCoin; the <b className="text-slate-200">RollerCoin ID</b> is
          the <code>league_id</code> its league stats use (the collector reads every league by it).
        </p>
      </Card>
      <Card padding="none">
        <div className="overflow-x-auto rounded-2xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-700/50 bg-tint-130d1f/40 text-left text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <th className="px-3 py-3">Name</th>
                <th className="px-2 py-3">Min power (Gh/s)</th>
                <th className="px-2 py-3">Picture ID</th>
                <th className="px-2 py-3">RollerCoin ID</th>
                <th className="px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => {
                const min = num(d.min_power_gh)
                const img = leagueImageUrl(d.id.trim() || undefined)
                return (
                  <tr key={i} className={`border-b border-slate-700/20 ${problems[i] ? 'bg-red-500/5' : ''}`} title={problems[i] ?? undefined}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {img ? <img src={img} alt="" className="h-6 w-6 shrink-0 object-contain" referrerPolicy="no-referrer" /> : <span className="h-6 w-6 shrink-0" />}
                        <input value={d.name} onChange={e => set(i, { name: e.target.value })} placeholder="GOLD I" className={`${INPUT} w-32`} />
                      </div>
                    </td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-2">
                        <input value={d.min_power_gh} onChange={e => set(i, { min_power_gh: e.target.value })} placeholder="0" className={`${INPUT} w-44`} />
                        <span className="whitespace-nowrap text-slate-500">{min !== null ? formatPower(min) : ''}</span>
                      </div>
                    </td>
                    <td className="px-2 py-2"><input value={d.id} onChange={e => set(i, { id: e.target.value })} className={`${INPUT} w-56`} /></td>
                    <td className="px-2 py-2"><input value={d.rc_league_id} onChange={e => set(i, { rc_league_id: e.target.value })} className={`${INPUT} w-56`} /></td>
                    <td className="px-2 py-2">
                      <div className="flex items-center gap-1 text-slate-400">
                        <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded p-1 hover:bg-slate-800 hover:text-white disabled:opacity-30" title="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} className="rounded p-1 hover:bg-slate-800 hover:text-white disabled:opacity-30" title="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => remove(i)} className="rounded p-1 hover:bg-red-500/15 hover:text-red-400" title="Delete"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setRows([...rows, { was: '', id: '', name: '', min_power_gh: '', rc_league_id: '' }])}>Add League</Button>
        {changed && <Button variant="outline" size="sm" onClick={() => void load()}>Cancel</Button>}
        {changed && (
          <Button size="sm" loading={saving} disabled={firstProblem >= 0} icon={<Save className="h-3.5 w-3.5" />} onClick={() => void save()}
            className="bg-purple-500 text-white hover:bg-purple-600">Save</Button>
        )}
        {firstProblem >= 0 && <span className="text-xs text-red-400">Row {firstProblem + 1}: {problems[firstProblem]}</span>}
        {message && <span className={`text-xs ${message.ok ? 'text-emerald-400' : 'text-red-400'}`}>{message.text}</span>}
      </div>
    </div>
  )
}
