import { useMemo, useState } from 'react'
import { Upload, Edit3, Plus, X, CheckCircle, AlertTriangle, Info, Search } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { useSets } from '../hooks/useSets'
import { formatHashrate } from '../lib/utils'
import { parseSets, levelRewardText, setPreviewUrl, setRewardFor, type SetLevel } from '../lib/rcSets'
import { ImportPreview, diff, type PreviewItem } from './ImportPreview'
import { Modal } from '../components/ui/Modal'
import { newestFirst, idDate } from '../lib/addedOrder'

/** Admin: sets in RollerCoin's format, imported from the sets/list response. */
export function SetsTab() {
  const { sets, loading, refetch } = useSets()
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseSets(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])
  const existing = useMemo(() => new Map(sets.map(s => [s.id, s])), [sets])
  // preview: new sets, and existing ones whose name or levels change
  const plan = useMemo(() => {
    if (!parsed || !('ok' in parsed) || !parsed.ok) return null
    const levelText = (levels: SetLevel[]) => levels.map(l => `${l.condition_amount}: ${levelRewardText(l, formatHashrate)}`).join(' · ')
    const key = (levels: SetLevel[]) => JSON.stringify(levels.map(l => [l.level, l.condition_type, l.condition_amount, l.bonus_power, l.percent_power]))
    const added: PreviewItem[] = [], changed: PreviewItem[] = []
    const rows: typeof parsed.ok.rows = []
    for (const r of parsed.ok.rows) {
      const old = existing.get(r.id)
      if (!old) {
        added.push({ key: r.id, title: r.name, image: setPreviewUrl(r.id), pixel: true, lines: [`${r.levels.length} level${r.levels.length === 1 ? '' : 's'}`, levelText(r.levels)] })
        rows.push(r); continue
      }
      const oldLevels = (old.levels ?? []) as SetLevel[]
      const lines = [
        old.name !== r.name && diff('Name', old.name, r.name),
        key(oldLevels) !== key(r.levels) && diff('Levels', levelText(oldLevels), levelText(r.levels)),
      ].filter(Boolean)
      if (lines.length) { changed.push({ key: r.id, title: r.name, image: setPreviewUrl(r.id), pixel: true, lines }); rows.push(r) }
    }
    return { rows, total: parsed.ok.rows.length, adds: added.length, added, changed, skipped: parsed.ok.skipped }
  }, [parsed, existing])

  const runImport = async () => {
    if (!plan || plan.rows.length === 0) return
    setBusy(true); setError(null); setDone(null)
    try {
      const now = new Date().toISOString()
      await adminMutate('upsert', 'sets', plan.rows.map(r => ({ ...r, updated_at: now, deleted_at: null })), { onConflict: 'id' })
      adminMutate('insert', 'change_history', {
        table_name: 'sets', action: 'import', record_id: 'rc-sets', record_name: `${plan.rows.length} sets`,
        changes: { added: plan.adds, updated: plan.rows.length - plan.adds }, changed_by: user?.email,
      }).catch(err => console.error('Error logging import to change_history:', err))
      pushTableToSheets('sets').catch(err => console.error('[SHEETS] Background push failed for sets:', err))
      setDone(`Saved ${plan.adds} new and ${plan.rows.length - plan.adds} updated sets.`)
      setText('')
      refetch()
    } catch (e: any) {
      setError(e.message ?? 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  // edit one set (like a miner): its name and each level (unique miners needed → reward)
  type LevelDraft = { condition_amount: string; percent: string; bonus: string; condition_type: string }
  const [editing, setEditing] = useState<{ id: string; name: string; levels: LevelDraft[] } | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const openEdit = (st: typeof sets[number]) => setEditing({
    id: st.id, name: st.name,
    levels: [...(st.levels ?? [])].sort((a, b) => a.level - b.level).map(l => ({
      condition_amount: String(l.condition_amount ?? ''),
      percent: l.percent_power ? String(l.percent_power / 100) : '',     // stored x100 (500 = 5%)
      bonus: l.bonus_power ? String(l.bonus_power) : '',                 // Gh/s
      condition_type: (l as any).condition_type ?? 'unique_miners',
    })),
  })
  const setLevel = (i: number, patch: Partial<LevelDraft>) =>
    setEditing(v => v && { ...v, levels: v.levels.map((l, k) => (k === i ? { ...l, ...patch } : l)) })
  const saveEdit = async () => {
    if (!editing || !editing.name.trim()) return
    setSavingEdit(true)
    try {
      const levels = editing.levels
        .filter(l => l.condition_amount.trim())
        .map((l, k) => ({
          level: k + 1, condition_type: l.condition_type || 'unique_miners',
          condition_amount: parseInt(l.condition_amount, 10) || 0,
          bonus_power: parseFloat(l.bonus) || 0,
          percent_power: Math.round((parseFloat(l.percent) || 0) * 100),
        }))
      const values = { name: editing.name.trim(), levels, updated_at: new Date().toISOString() }
      await adminMutate('update', 'sets', values, { id: editing.id })
      adminMutate('insert', 'change_history', {
        table_name: 'sets', action: 'update', record_id: editing.id, record_name: values.name, changes: values, changed_by: user?.email,
      }).catch(err => console.error('Error logging to change_history:', err))
      pushTableToSheets('sets').catch(err => console.error('[SHEETS] Background push failed for sets:', err))
      setEditing(null); refetch()
    } catch (e: any) {
      alert(`Error saving set: ${e.message}`)
    } finally {
      setSavingEdit(false)
    }
  }

  // newest first (when RollerCoin created the set), so the latest sets are on top
  const filtered = newestFirst(sets.filter(s => !query || s.name.toLowerCase().includes(query.toLowerCase())))

  return (
    <div className="space-y-6">
      {/* Import */}
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Upload className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Import from RollerCoin</h3>
        </div>
        <p className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
          <span><b>Storage → Sets</b>: <code>sets/list</code></span>
        </p>
        <textarea
          value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }}
          placeholder='{"success":true,"data":{"sets":[...]}}' spellCheck={false}
          className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
        />
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={runImport} loading={busy} disabled={!plan || plan.rows.length === 0}>
            {plan && plan.rows.length ? `Add ${plan.adds} new${plan.rows.length > plan.adds ? ` · update ${plan.rows.length - plan.adds}` : ''}` : 'Import sets'}
          </Button>
          {plan && <span className="text-xs text-slate-400">{plan.total} sets in this paste{plan.skipped ? ` · ${plan.skipped} skipped` : ''}</span>}
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
        {plan && <ImportPreview added={plan.added} changed={plan.changed} unchanged={plan.total - plan.rows.length} noun="sets" />}
      </Card>

      {/* List */}
      <Card padding="none">
        <div className="p-4 border-b border-slate-700/50 flex items-center gap-3 flex-wrap">
          <h3 className="font-display font-semibold text-white">Sets <span className="text-slate-500 font-normal text-sm">({sets.length})</span></h3>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              value={query} onChange={e => setQuery(e.target.value)} placeholder="Search sets"
              className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-9 pr-3 py-2 focus:outline-none focus:border-purple-500 placeholder:text-slate-600"
            />
          </div>
        </div>
        {loading ? (
          <Spinner size="lg" label="Loading sets..." className="py-12" />
        ) : filtered.length === 0 ? (
          <p className="p-6 text-sm text-slate-400">{sets.length ? 'No sets match.' : 'No sets yet. Import them above.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Set</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Levels (unique miners → reward, levels stack)</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden sm:table-cell">Added</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden md:table-cell">Set ID</th>
                  <th className="py-3 px-4" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(s => {
                  const preview = setPreviewUrl(s.id)
                  return (
                    <tr key={s.id} className="border-b border-slate-700/30 hover:bg-slate-800/30 last:border-0">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <img src={preview} alt="" className="h-10 w-10 object-contain [image-rendering:pixelated]" onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden' }} />
                          <span className="text-sm font-medium text-white">{s.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1.5">
                          {(s.levels ?? []).map((l, i) => {
                            // levels stack, so show the running total from level 2 on
                            const total = setRewardFor(s.levels, l.condition_amount)
                            return (
                              <span key={l.level} className="text-[11px] px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 whitespace-nowrap">
                                <b className="text-white">{l.condition_amount}</b> → {levelRewardText(l, formatHashrate)}
                                {i > 0 && <span className="text-slate-500"> (total {levelRewardText({ percent_power: total.percent * 100, bonus_power: total.bonusPower }, formatHashrate).replace(/^\+/, '')})</span>}
                              </span>
                            )
                          })}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-sm text-slate-400 hidden sm:table-cell whitespace-nowrap" title="When RollerCoin added the set">{idDate(s.id) ?? '—'}</td>
                      <td className="py-3 px-4 hidden md:table-cell"><code className="text-[11px] text-slate-500">{s.id}</code></td>
                      <td className="py-3 px-4 text-right">
                        <button onClick={() => openEdit(s)} title="Edit set"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-purple-400 hover:bg-purple-500/10 transition-colors">
                          <Edit3 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit Set" size="md"
        footer={<>
          <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
          <Button onClick={saveEdit} loading={savingEdit} disabled={!editing?.name.trim()}>Save set</Button>
        </>}>
        {editing && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img src={setPreviewUrl(editing.id)} alt="" className="h-14 w-14 object-contain [image-rendering:pixelated]" />
              <code className="text-[11px] text-slate-500">{editing.id}</code>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Name</label>
              <input className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-3 py-2 focus:outline-none focus:border-purple-500" value={editing.name} onChange={e => setEditing(v => v && { ...v, name: e.target.value })} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Levels <span className="normal-case font-normal text-slate-500">(each level reached adds its reward)</span></label>
              <div className="space-y-2">
                <div className="grid grid-cols-[2rem_1fr_1fr_1fr_2rem] gap-2 text-[10px] uppercase tracking-wide text-slate-500">
                  <span>Lvl</span><span>Unique miners</span><span>Power %</span><span>Bonus Gh/s</span><span />
                </div>
                {editing.levels.map((l, i) => (
                  <div key={i} className="grid grid-cols-[2rem_1fr_1fr_1fr_2rem] items-center gap-2">
                    <span className="text-sm font-semibold text-slate-300">{i + 1}</span>
                    <input type="number" min={1} className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-3 py-2 focus:outline-none focus:border-purple-500" value={l.condition_amount} onChange={e => setLevel(i, { condition_amount: e.target.value })} />
                    <input type="number" step="0.01" min={0} placeholder="0" className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-3 py-2 focus:outline-none focus:border-purple-500" value={l.percent} onChange={e => setLevel(i, { percent: e.target.value })} />
                    <input type="number" min={0} placeholder="0" className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-3 py-2 focus:outline-none focus:border-purple-500" value={l.bonus} onChange={e => setLevel(i, { bonus: e.target.value })} />
                    <button type="button" title="Remove level" onClick={() => setEditing(v => v && { ...v, levels: v.levels.filter((_, k) => k !== i) })}
                      className="p-1 text-slate-500 hover:text-red-400"><X className="h-4 w-4" /></button>
                  </div>
                ))}
                <button type="button" onClick={() => setEditing(v => v && { ...v, levels: [...v.levels, { condition_amount: '', percent: '', bonus: '', condition_type: 'unique_miners' }] })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-purple-300 hover:text-white"><Plus className="h-3.5 w-3.5" />Add level</button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
