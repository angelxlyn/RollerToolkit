import { useMemo, useState } from 'react'
import { Upload, Download, CheckCircle, AlertTriangle, Info } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { supabase } from '../../lib/supabase'
import { adminMutate } from '../../lib/adminApi'
import { parseCollection, planImport, RARITY_COLUMNS } from '../../lib/rcCollection'
import { formatHashrate } from '../../lib/roomOptimizer'

const CHUNK = 200

/** Admin: update the miner database from a RollerCoin Collection export. */
export function RcCollectionImport() {
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [existing, setExisting] = useState<Set<string> | null>(null)

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseCollection(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])

  const loadFile = async (file: File) => {
    setDone(null); setError(null); setExisting(null)
    setFileName(file.name)
    setText(await file.text())
    // existing ids decide add vs update
    const ids = new Set<string>()
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase.from('miners').select('id').range(from, from + 999)
      if (err) { setError(`Could not read the current miners: ${err.message}`); return }
      for (const r of (data ?? []) as { id: string }[]) ids.add(r.id)
      if (!data || data.length < 1000) break
    }
    setExisting(ids)
  }

  const plan = useMemo(
    () => (parsed && 'ok' in parsed && parsed.ok && existing ? planImport(parsed.ok.miners, existing) : null),
    [parsed, existing],
  )

  const runImport = async () => {
    if (!plan) return
    setBusy(true); setError(null); setDone(null)
    try {
      const batches = [
        ...chunks(plan.inserts).map(rows => ({ rows, label: 'Adding' })),
        ...chunks(plan.updates).map(rows => ({ rows, label: 'Updating' })),
      ]
      let n = 0
      for (const b of batches) {
        n += b.rows.length
        setProgress(`${b.label}… ${n} / ${plan.inserts.length + plan.updates.length}`)
        await adminMutate('upsert', 'miners', b.rows, { onConflict: 'id' })
      }
      await adminMutate('insert', 'change_history', {
        table_name: 'miners', action: 'bulk_import',
        record_name: 'Imported from RollerCoin collection',
        changes: { added: plan.inserts.length, updated: plan.updates.length, file: fileName },
      }).catch(() => { /* history is optional */ })
      setDone(`Imported: ${plan.inserts.length} new miners added, ${plan.updates.length} updated.`)
    } catch (e: any) {
      setError(e?.message ?? 'Import failed')
    } finally {
      setBusy(false); setProgress('')
    }
  }

  const ok = parsed && 'ok' in parsed ? parsed.ok : null
  const sample = ok?.miners.find(m => Object.keys(m.rarities).length >= 5) ?? ok?.miners[0]

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <Download className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-lg text-white">Import from RollerCoin collection</h3>
        </div>
        <p className="text-sm text-slate-400 mb-4">
          Updates the miner database from your RollerCoin Collection export: power and BP for every rarity, size and sellable.
          Existing descriptions, tags, sets and market links are kept. New miners are added.
        </p>
        <details className="mb-4">
          <summary className="cursor-pointer text-xs text-purple-300 flex items-center gap-1"><Info className="h-3.5 w-3.5" />How to make the export</summary>
          <ol className="mt-2 ml-5 list-decimal text-xs text-slate-400 space-y-1">
            <li>Logged in on rollercoin.com, open <b>Storage → Collection</b>, press <b>F12 → Network</b>.</li>
            <li>Right-click the <b>items?type=basic…</b> request → <b>Copy → Copy as fetch</b>.</li>
            <li>Run the collection export snippet in the <b>Console</b> with it. It downloads <b>rollercoin-collection.json</b>.</li>
            <li>Never share what you paste into the console: it contains your login token.</li>
          </ol>
        </details>
        <label className="inline-flex items-center gap-2 cursor-pointer rounded-xl border border-dashed border-slate-600 hover:border-purple-500 px-4 py-3 text-sm text-slate-300">
          <Upload className="h-4 w-4 text-purple-400" />
          {fileName || 'Choose rollercoin-collection.json'}
          <input type="file" accept=".json,application/json,.txt" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) loadFile(f) }} />
        </label>
      </Card>

      {parsed && 'err' in parsed && (
        <Card className="border-amber-500/30"><p className="text-sm text-amber-300 flex gap-2"><AlertTriangle className="h-4 w-4 mt-0.5" />{parsed.err}</p></Card>
      )}

      {ok && (
        <Card>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            <Stat label="Entries in file" value={ok.entries.toLocaleString()} />
            <Stat label="Miners" value={ok.miners.length.toLocaleString()} />
            <Stat label="New" value={plan ? plan.inserts.length.toLocaleString() : '…'} />
            <Stat label="Will update" value={plan ? plan.updates.length.toLocaleString() : '…'} />
          </div>
          {ok.skipped > 0 && <p className="text-xs text-amber-300/90 mb-3">{ok.skipped} entries were skipped (unknown type or missing data).</p>}
          {sample && (
            <div className="text-xs text-slate-400 mb-4">
              <p className="mb-1">Example: <b className="text-white">{sample.name}</b> <span className="text-slate-500">({sample.id}, {sample.cell} cell{sample.cell > 1 ? 's' : ''})</span></p>
              <div className="flex flex-wrap gap-1.5">
                {RARITY_COLUMNS.filter(r => sample.rarities[r]).map(r => (
                  <span key={r} className="rounded-md bg-slate-800/60 border border-slate-700/60 px-2 py-0.5">
                    {r}: {formatHashrate(sample.rarities[r]!.power)} · {sample.rarities[r]!.bonus}%
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="flex items-center gap-3 flex-wrap">
            <Button onClick={runImport} disabled={!plan || busy} loading={busy} icon={<Download className="h-4 w-4" />}>
              Import {plan ? (plan.inserts.length + plan.updates.length).toLocaleString() : ''} miners
            </Button>
            {progress && <span className="text-xs text-slate-400">{progress}</span>}
            {!existing && !error && <span className="text-xs text-slate-500">Checking which miners already exist…</span>}
          </div>
          {done && <p className="mt-3 text-sm text-emerald-300 flex gap-2"><CheckCircle className="h-4 w-4 mt-0.5" />{done}</p>}
          {error && <p className="mt-3 text-sm text-amber-300 flex gap-2"><AlertTriangle className="h-4 w-4 mt-0.5" />{error}</p>}
        </Card>
      )}
    </div>
  )
}

function chunks<T>(list: T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK))
  return out
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl p-3 border bg-slate-800/40 border-slate-700/50">
      <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
      <p className="font-display font-bold text-xl text-white mt-0.5">{value}</p>
    </div>
  )
}
