import { useMemo, useState } from 'react'
import { Upload, Edit3, CheckCircle, AlertTriangle, Info, Search } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import { useRacks } from '../hooks/useRacks'
import { useSets } from '../hooks/useSets'
import { parseRacks, rackImageUrl } from '../lib/rcRacks'
import { ImportPreview, diff, type PreviewItem } from './ImportPreview'
import { Modal } from '../components/ui/Modal'
import { newestFirst, idDate } from '../lib/addedOrder'
import type { Rack } from '../types'

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const sellText = (v: boolean | null | undefined) => (v == null ? '' : v ? 'Sellable' : 'Not sellable')

/** Admin: racks in RollerCoin's format, from set-info and room-config responses. */
export function RacksTab() {
  const { racks, loading, refetch } = useRacks()
  const { sets } = useSets()
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const setIdByName = useMemo(() => new Map(sets.map(s => [norm(s.name), s.id])), [sets])
  const setNameById = useMemo(() => new Map(sets.map(s => [s.id, s.name])), [sets])
  const existing = useMemo(() => new Map(racks.map(r => [r.id, r])), [racks])

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseRacks(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])

  // set name -> set_id; keep a rack's existing set when this paste doesn't say (room-config)
  const plan = useMemo(() => {
    if (!parsed || !('ok' in parsed) || !parsed.ok) return null
    const missingSets = new Set<string>()
    const rows = parsed.ok.rows.map(r => {
      let set_id = existing.get(r.id)?.set_id ?? null
      if (r.set_name) {
        set_id = setIdByName.get(norm(r.set_name)) ?? null
        if (!set_id) missingSets.add(r.set_name)
      }
      // sellable: what this paste says, else keep what's saved
      const sellable = r.sellable ?? existing.get(r.id)?.sellable ?? null
      return { id: r.id, name: r.name, cells: r.cells, bonus: r.bonus, set_id, released_at: r.released_at ?? existing.get(r.id)?.released_at ?? null, sellable }
    })
    // preview: new racks, and existing ones where something changes
    const pct = (b: number) => (b ? `+${(b / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : '')
    const setName = (id: string | null) => (id ? setNameById.get(id) ?? id : '')
    const added: PreviewItem[] = [], changed: PreviewItem[] = []
    const save: typeof rows = []
    for (const r of rows) {
      const old = existing.get(r.id)
      if (!old) {
        added.push({ key: r.id, title: r.name, image: rackImageUrl(r.id), pixel: true, lines: [
          `${r.cells} cells${r.bonus ? ` · ${pct(r.bonus)} bonus` : ''}`,
          r.set_id ? `Set: ${setName(r.set_id)}` : '', r.released_at ? `Released ${r.released_at}` : '',
          r.sellable != null ? (r.sellable ? 'Sellable' : 'Not sellable') : '',
        ].filter(Boolean) })
        save.push(r); continue
      }
      const lines = [
        old.name !== r.name && diff('Name', old.name, r.name),
        old.cells !== r.cells && diff('Cells', old.cells, r.cells),
        old.bonus !== r.bonus && diff('Bonus', pct(old.bonus), pct(r.bonus)),
        (old.set_id ?? null) !== r.set_id && diff('Set', setName(old.set_id), setName(r.set_id)),
        (old.released_at ?? null) !== r.released_at && diff('Released', old.released_at, r.released_at),
        (old.sellable ?? null) !== r.sellable && diff('Sellable', sellText(old.sellable), sellText(r.sellable)),
      ].filter(Boolean)
      if (lines.length) { changed.push({ key: r.id, title: r.name, image: rackImageUrl(r.id), pixel: true, lines }); save.push(r) }
    }
    return { fromSets: parsed.ok.fromSets, fromRooms: parsed.ok.fromRooms, rows: save, total: rows.length, adds: added.length, added, changed, missingSets: [...missingSets] }
  }, [parsed, existing, setIdByName, setNameById])

  const runImport = async () => {
    if (!plan || plan.rows.length === 0) return
    setBusy(true); setError(null); setDone(null)
    try {
      const now = new Date().toISOString()
      await adminMutate('upsert', 'racks', plan.rows.map(r => ({ ...r, updated_at: now, deleted_at: null })), { onConflict: 'id' })
      adminMutate('insert', 'change_history', {
        table_name: 'racks', action: 'import', record_id: 'rc-racks', record_name: `${plan.rows.length} racks`,
        changes: { added: plan.adds, updated: plan.rows.length - plan.adds }, changed_by: user?.email,
      }).catch(err => console.error('Error logging import to change_history:', err))
      pushTableToSheets('racks').catch(err => console.error('[SHEETS] Background push failed for racks:', err))
      setDone(`Saved ${plan.adds} new and ${plan.rows.length - plan.adds} updated racks.`)
      setText('')
      refetch()
    } catch (e: any) {
      setError(e.message ?? 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  // edit one rack (like a miner): name, cells, bonus, set, release date, sellable
  const [editing, setEditing] = useState<{ id: string; name: string; cells: string; bonus: string; set_id: string; released_at: string; sellable: '' | 'yes' | 'no' } | null>(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const openEdit = (r: Rack) => setEditing({
    id: r.id, name: r.name, cells: String(r.cells), bonus: r.bonus ? String(r.bonus / 100) : '', set_id: r.set_id ?? '',
    released_at: r.released_at ?? '', sellable: r.sellable == null ? '' : r.sellable ? 'yes' : 'no',
  })
  const saveEdit = async () => {
    if (!editing || !editing.name.trim()) return
    setSavingEdit(true)
    try {
      const values = {
        name: editing.name.trim(),
        cells: Math.max(1, parseInt(editing.cells, 10) || 8),
        bonus: Math.round((parseFloat(editing.bonus) || 0) * 100),   // stored x100 (0.5% = 50)
        set_id: editing.set_id || null,
        released_at: editing.released_at || null,
        sellable: editing.sellable === '' ? null : editing.sellable === 'yes',
        updated_at: new Date().toISOString(),
      }
      await adminMutate('update', 'racks', values, { id: editing.id })
      adminMutate('insert', 'change_history', {
        table_name: 'racks', action: 'update', record_id: editing.id, record_name: values.name, changes: values, changed_by: user?.email,
      }).catch(err => console.error('Error logging to change_history:', err))
      pushTableToSheets('racks').catch(err => console.error('[SHEETS] Background push failed for racks:', err))
      setEditing(null); refetch()
    } catch (e: any) {
      alert(`Error saving rack: ${e.message}`)
    } finally {
      setSavingEdit(false)
    }
  }

  // newest first (release date, else when RollerCoin created it), so the latest racks are on top
  const filtered = newestFirst(racks.filter(r => !query || r.name.toLowerCase().includes(query.toLowerCase())), r => r.released_at)

  return (
    <div className="space-y-6">
      {/* Import */}
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Upload className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-white">Import from RollerCoin</h3>
        </div>
        <div className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
          <div className="space-y-1">
            <p>Set racks: <b>Storage → Sets</b> · <code>set-info</code></p>
            <p>Single rack: room rack details</p>
            <p>Sellable racks: <b>Marketplace → Racks</b> · <code>sale-list</code></p>
            <p>Room racks: <code>room-config</code></p>
          </div>
        </div>
        <textarea
          value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }}
          placeholder='{"success":true,"data":{"title":{…},"rack":{…},…}}' spellCheck={false}
          className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
        />
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          <Button onClick={runImport} loading={busy} disabled={!plan || plan.rows.length === 0}>
            {plan && plan.rows.length ? `Add ${plan.adds} new${plan.rows.length > plan.adds ? ` · update ${plan.rows.length - plan.adds}` : ''}` : 'Import racks'}
          </Button>
          {plan && (
            <span className="text-xs text-slate-400">
              {plan.total} racks in this paste
              {plan.fromSets ? ` · ${plan.fromSets} set-info` : ''}{plan.fromRooms ? ` · ${plan.fromRooms} from rooms/marketplace` : ''}
            </span>
          )}
          {plan && plan.missingSets.length > 0 && (
            <span className="text-xs text-amber-300 flex items-center gap-1">
              <AlertTriangle className="h-3.5 w-3.5" />Not in Sets yet: {plan.missingSets.join(', ')}. Import those sets first to link them.
            </span>
          )}
          {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
          {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
          {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
        </div>
        {plan && <ImportPreview added={plan.added} changed={plan.changed} unchanged={plan.total - plan.rows.length} noun="racks" />}
      </Card>

      {/* List */}
      <Card padding="none">
        <div className="p-4 border-b border-slate-700/50 flex items-center gap-3 flex-wrap">
          <h3 className="font-display font-semibold text-white">Racks <span className="text-slate-500 font-normal text-sm">({racks.length})</span></h3>
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
            <input
              value={query} onChange={e => setQuery(e.target.value)} placeholder="Search racks"
              className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white pl-9 pr-3 py-2 focus:outline-none focus:border-purple-500 placeholder:text-slate-600"
            />
          </div>
        </div>
        {loading ? (
          <Spinner size="lg" label="Loading racks..." className="py-12" />
        ) : filtered.length === 0 ? (
          <p className="p-6 text-sm text-slate-400">{racks.length ? 'No racks match.' : 'No racks yet. Import them above.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-700/50">
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Rack</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Cells</th>
                  <th className="text-right py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Bonus</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide">Set</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden sm:table-cell">Released</th>
                  <th className="text-left py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wide hidden md:table-cell">Rack ID</th>
                  <th className="py-3 px-4" />
                </tr>
              </thead>
              <tbody>
                {filtered.map(r => (
                  <tr key={r.id} className="border-b border-slate-700/30 hover:bg-slate-800/30 last:border-0">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <img src={rackImageUrl(r.id)} alt="" className="h-10 w-12 object-contain [image-rendering:pixelated]" onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden' }} />
                        <span className="text-sm font-medium text-white">{r.name}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right text-sm font-mono text-slate-300">{r.cells}</td>
                    <td className="py-3 px-4 text-right text-sm font-mono text-slate-300">{r.bonus ? `+${(r.bonus / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : '—'}</td>
                    <td className="py-3 px-4 text-sm text-slate-300">{r.set_id ? setNameById.get(r.set_id) ?? r.set_id : <span className="text-slate-600">—</span>}</td>
                    <td className="py-3 px-4 text-sm text-slate-400 hidden sm:table-cell" title={r.released_at ? 'Release date' : 'No release date saved: when RollerCoin added it'}>
                      {r.released_at ?? <span className="text-slate-600">{idDate(r.id) ?? '—'}</span>}
                    </td>
                    <td className="py-3 px-4 hidden md:table-cell"><code className="text-[11px] text-slate-500">{r.id}</code></td>
                    <td className="py-3 px-4 text-right">
                      <button onClick={() => openEdit(r)} title="Edit rack"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-purple-400 hover:bg-purple-500/10 transition-colors">
                        <Edit3 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit Rack" size="md"
        footer={<>
          <Button variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
          <Button onClick={saveEdit} loading={savingEdit} disabled={!editing?.name.trim()}>Save rack</Button>
        </>}>
        {editing && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <img src={rackImageUrl(editing.id)} alt="" className="h-14 w-16 object-contain [image-rendering:pixelated]" />
              <code className="text-[11px] text-slate-500">{editing.id}</code>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Name</label>
              <input className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500" value={editing.name} onChange={e => setEditing(v => v && { ...v, name: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Cells</label>
                <input type="number" min={1} className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500" value={editing.cells} onChange={e => setEditing(v => v && { ...v, cells: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Bonus (%)</label>
                <input type="number" step="0.01" min={0} placeholder="0" className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500" value={editing.bonus} onChange={e => setEditing(v => v && { ...v, bonus: e.target.value })} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Set</label>
              <select className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500" value={editing.set_id} onChange={e => setEditing(v => v && { ...v, set_id: e.target.value })}>
                <option value="">No set</option>
                {newestFirst(sets).map(st => <option key={st.id} value={st.id}>{st.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Released</label>
                <input type="date" className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 [color-scheme:dark]" value={editing.released_at} onChange={e => setEditing(v => v && { ...v, released_at: e.target.value })} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">Sellable</label>
                <select className="w-full bg-tint-0a0710 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500" value={editing.sellable} onChange={e => setEditing(v => v && { ...v, sellable: e.target.value as '' | 'yes' | 'no' })}>
                  <option value="">Not known</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
