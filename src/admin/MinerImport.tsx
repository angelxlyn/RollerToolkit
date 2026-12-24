import { useMemo, useState } from 'react'
import { Upload, CheckCircle, AlertTriangle, Info } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { supabase } from '../lib/supabase'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { RarityIcon } from '../components/RarityIcon'
import { RC, formatHashrate } from '../lib/utils'
import { RARITY_LABEL } from '../components/RarityIcon'
import { RARITY_COLUMNS, parseCollectionResponses, type CollectionMiner } from '../lib/rcCollection'
import { ImportPreview, diff, type PreviewItem } from './ImportPreview'
import type { Miner } from '../types'
import { RcFetchButton } from '../components/RcFetchButton'

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const fmtBonus = (b: number) => `+${b.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`

/**
 * Admin: add miners from Storage → Collection responses, with a preview first.
 * New miners are added in full; for existing ones only what this paste says is filled in or updated
 * (rarities it has, missing descriptions and sets). Nothing is removed.
 */
export function MinerImport({ miners, sets, onDone }: { miners: Miner[]; sets: { id: string; name: string }[]; onDone: () => void }) {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // the evening run, now: RollerCoin's newest pages until nothing is new; new miners saved straight away
  const [autoBusy, setAutoBusy] = useState(false)
  const [autoMsg, setAutoMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const addNewNow = async () => {
    setAutoBusy(true); setAutoMsg(null)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      const r = await (await fetch('/api/rollercoin/league?collect=miners', { headers: token ? { Authorization: `Bearer ${token}` } : {} })).json()
      if (!r?.ok) throw new Error(r?.reason || r?.error || 'Could not add new miners.')
      const n = r.added.length, f = r.filled.length
      setAutoMsg({ ok: true, text: n || f ? `Added ${n} new miner${n === 1 ? '' : 's'}${f ? `, new rarities for ${f}` : ''}${n ? `: ${r.added.slice(0, 5).join(', ')}${n > 5 ? '…' : ''}` : ''}.` : 'Nothing new.' })
      if (n || f) onDone()
    } catch (e) { setAutoMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' }) } finally { setAutoBusy(false) }
  }

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parseCollectionResponses(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])
  const existing = useMemo(() => new Map(miners.map(m => [m.id, m])), [miners])
  // a saved miner by any of its RollerCoin miner_ids: its saved id can differ from RollerCoin's file name
  // (e.g. "corsair’s_oath" from the sheet vs "corsairs_oath"), and the miner_ids are the same either way
  const byMarketId = useMemo(() => {
    const map = new Map<string, Miner>()
    for (const m of miners) for (const r of RARITY_COLUMNS) {
      const mid = (m as any)[r]?.market_id
      if (mid) map.set(String(mid), m)
    }
    return map
  }, [miners])
  const setIdByName = useMemo(() => new Map(sets.map(s => [norm(s.name), s.id])), [sets])
  const setNameById = useMemo(() => new Map(sets.map(s => [s.id, s.name])), [sets])

  const plan = useMemo(() => {
    if (!parsed || !('ok' in parsed) || !parsed.ok) return null
    const added: PreviewItem[] = [], changed: PreviewItem[] = []
    const inserts: { m: CollectionMiner; row: Record<string, unknown> }[] = []
    const updates: { id: string; values: Record<string, unknown> }[] = []
    const missingSets = new Set<string>()
    for (const m of parsed.ok.miners) {
      const set_id = m.set_name ? setIdByName.get(norm(m.set_name)) ?? null : null
      if (m.set_name && !set_id) missingSets.add(m.set_name)
      const rarityLine = (
        <span className="inline-flex flex-wrap items-center gap-1">
          {RARITY_COLUMNS.filter(r => m.rarities[r]).map(r => <RarityIcon key={r} rarity={r} size={12} />)}
        </span>
      )
      const old = existing.get(m.id)
        ?? RARITY_COLUMNS.map(r => m.rarities[r]?.market_id).filter(Boolean).map(mid => byMarketId.get(mid!)).find(Boolean)
      // which rarities are in the set: null = all of them (most sets), else just those (e.g. Legendary + Unreal)
      const rarityList = (rs: string[]) => RARITY_COLUMNS.filter(r => rs.includes(r))
      const setText = (sid: string | null, rs: string[] | null) =>
        sid ? `${setNameById.get(sid) ?? sid}${rs ? ` (${rarityList(rs).map(r => RARITY_LABEL[r]).join(', ')} only)` : ''}` : ''
      if (!old) {
        const set_rarities = set_id && m.not_in_set.length ? rarityList(m.in_set) : null
        const row: Record<string, unknown> = { id: m.id, name: m.name, cell: m.cell, description: m.description, tags: [], sellable: m.sellable, set_id, set_rarities }
        for (const r of RARITY_COLUMNS) {
          const v = m.rarities[r]
          row[`${r}_power`] = v?.power ?? null; row[`${r}_bonus`] = v?.bonus ?? null; row[`${r}_market_id`] = v?.market_id || null
        }
        const first = RARITY_COLUMNS.find(r => m.rarities[r])!
        added.push({ key: m.id, title: m.name, image: RC.minerImage(m.id), pixel: true, lines: [
          `${m.cell} cell${m.cell > 1 ? 's' : ''} · ${m.sellable ? 'sellable' : 'not sellable'}`,
          ...(set_id ? [`Set: ${setText(set_id, set_rarities)}`] : []),
          rarityLine,
          `${formatHashrate(m.rarities[first]!.power)} · ${fmtBonus(m.rarities[first]!.bonus)}${Object.keys(m.rarities).length > 1 ? ' (lowest)' : ''}`,
        ] })
        inserts.push({ m, row }); continue
      }
      // existing: fill in or update only what this paste has
      const values: Record<string, unknown> = {}
      const lines: React.ReactNode[] = []
      for (const r of RARITY_COLUMNS) {
        const v = m.rarities[r]
        if (!v) continue
        const o = old[r]
        if (o?.power == null) {
          values[`${r}_power`] = v.power; values[`${r}_bonus`] = v.bonus; values[`${r}_market_id`] = v.market_id || null
          lines.push(<span className="inline-flex items-center gap-1">New <RarityIcon rarity={r} size={12} /> {formatHashrate(v.power)} · {fmtBonus(v.bonus)}</span>)
          continue
        }
        if (Number(o.power) !== v.power) { values[`${r}_power`] = v.power; lines.push(diff(`${r} power`, formatHashrate(Number(o.power)), formatHashrate(v.power))) }
        if (Number(o.bonus ?? 0) !== v.bonus) { values[`${r}_bonus`] = v.bonus; lines.push(diff(`${r} bonus`, fmtBonus(Number(o.bonus ?? 0)), fmtBonus(v.bonus))) }
        if (v.market_id && o.market_id !== v.market_id) { values[`${r}_market_id`] = v.market_id; lines.push(o.market_id ? diff(`${r} miner_id`, '…' + o.market_id.slice(-6), '…' + v.market_id.slice(-6)) : `${r} miner_id added`) }
      }
      if (!old.description && m.description) { values.description = m.description; lines.push('Description added') }
      // RollerCoin sometimes makes a miner sellable (or not) later: follow what the paste says
      if (m.sellable_known && Boolean(old.sellable) !== m.sellable) {
        values.sellable = m.sellable
        lines.push(diff('sellable', old.sellable ? 'yes' : 'no', m.sellable ? 'yes' : 'no'))
      }
      // the set, per rarity: start from what's saved, then apply what this paste says about each rarity
      if (m.in_set.length || (old.set_id && m.not_in_set.length)) {
        const all = RARITY_COLUMNS.filter(r => old[r]?.power != null || m.rarities[r])
        const was = old.set_id ? (old.set_rarities ?? all.filter(r => old[r]?.power != null)) : []
        const now = new Set<string>(was)
        m.in_set.forEach(r => now.add(r)); m.not_in_set.forEach(r => now.delete(r))
        const newSetId = now.size ? (set_id ?? old.set_id) : null
        const newRarities = newSetId && all.some(r => !now.has(r)) ? rarityList([...now]) : null
        const oldRarities = old.set_id ? (old.set_rarities ? rarityList(old.set_rarities) : null) : null
        if (newSetId !== (old.set_id ?? null) || JSON.stringify(newRarities) !== JSON.stringify(oldRarities)) {
          values.set_id = newSetId; values.set_rarities = newRarities
          lines.push(diff('Set', setText(old.set_id, oldRarities), setText(newSetId, newRarities)))
        }
      }
      if (lines.length) {
        changed.push({ key: m.id, title: m.name, image: RC.minerImage(m.id), pixel: true, lines })
        updates.push({ id: old.id, values })   // the saved row, even if its id is spelled differently
      }
    }
    return { inserts, updates, added, changed, total: parsed.ok.miners.length, entries: parsed.ok.entries, skipped: parsed.ok.skipped, missingSets: [...missingSets] }
  }, [parsed, existing, setIdByName, setNameById])

  const runImport = async () => {
    if (!plan || (plan.inserts.length === 0 && plan.updates.length === 0)) return
    setBusy(true); setError(null); setDone(null)
    try {
      const now = new Date().toISOString()
      if (plan.inserts.length) {
        // new miners go to the top (lower sort_order = newer), keeping the paste's newest-first order
        const { data: top } = await supabase.from('miners').select('sort_order').not('sort_order', 'is', null).order('sort_order', { ascending: true }).limit(1)
        const min = Number(top?.[0]?.sort_order ?? 0)
        const n = plan.inserts.length
        await adminMutate('insert', 'miners', plan.inserts.map(({ row }, i) => ({ ...row, sort_order: min - (n - i), updated_at: now })))
      }
      for (const u of plan.updates) await adminMutate('update', 'miners', { ...u.values, updated_at: now }, { id: u.id })
      adminMutate('insert', 'change_history', {
        table_name: 'miners', action: 'import', record_id: 'rc-collection', record_name: `${plan.inserts.length + plan.updates.length} miners`,
        changes: { added: plan.inserts.map(i => i.m.name), updated: plan.updates.map(u => u.id) }, changed_by: user?.email,
      }).catch(err => console.error('Error logging import to change_history:', err))
      pushTableToSheets('miners').catch(err => console.error('[SHEETS] Background push failed for miners:', err))
      setDone(`Saved ${plan.inserts.length} new and ${plan.updates.length} updated miners.`)
      setText('')
      onDone()
    } catch (e: any) {
      setError(e.message ?? 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <div className="flex items-center gap-2 mb-1">
        <Upload className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Import from RollerCoin</h3>
      </div>
      <div className="text-xs text-slate-400 mb-3 flex items-start gap-1.5">
        <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
        <p><b>Storage → Collection</b>: <code>collection/items</code> (Basic, Merge), or drop the console script's <code>rollercoin-collection.json</code> here</p>
      </div>
      {/* read with the collector login: new miners are added every evening (11 PM UTC+8) by themselves; "Add new
          miners now" does that run straight away; "Fetch" fills the box with the 96 newest of each, for the preview */}
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button type="button" disabled={autoBusy} onClick={addNewNow}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-green-500/40 bg-green-500/10 px-3 text-xs font-semibold text-green-200 transition hover:bg-green-500/20 disabled:opacity-50">
          <Upload className={`h-3.5 w-3.5 ${autoBusy ? 'animate-pulse' : ''}`} />{autoBusy ? 'Adding…' : 'Add new miners now'}
        </button>
        <RcFetchButton label="Fetch newest miners" paths={(['basic', 'merge'] as const).flatMap(t => [0, 24, 48, 72].map(skip =>
          `/api/storage/collection/items?type=${t}&sort=date&sort_direction=-1&skip=${skip}&limit=24`))}
          onLoaded={texts => { setText(texts.join('\n')); setDone(null); setError(null) }} />
        {autoMsg && <span className={`text-xs ${autoMsg.ok ? 'text-green-400' : 'text-red-400'}`}>{autoMsg.text}</span>}
      </div>
      <p className="mb-2 text-[11px] text-slate-500">New miners are added automatically every day from 11 PM (UTC+8), retrying every 5 minutes until midnight if RollerCoin is late.</p>
      <textarea
        value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }}
        // drop the downloaded file (or several) onto the box: their contents go in, one after another
        onDragOver={e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
        onDrop={async e => {
          if (!e.dataTransfer.files?.length) return
          e.preventDefault()
          const texts = await Promise.all([...e.dataTransfer.files].map(f => f.text()))
          setText(prev => [prev.trim(), ...texts].filter(Boolean).join('\n')); setDone(null); setError(null)
        }}
        placeholder='{"success":true,"data":{"items":[…]}}' spellCheck={false}
        className="w-full h-28 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
      />
      <div className="mt-3 flex items-center gap-3 flex-wrap">
        <Button onClick={runImport} loading={busy} disabled={!plan || (plan.inserts.length === 0 && plan.updates.length === 0)}>
          {plan && (plan.inserts.length || plan.updates.length) ? `Add ${plan.inserts.length} new${plan.updates.length ? ` · update ${plan.updates.length}` : ''}` : 'Import miners'}
        </Button>
        {plan && <span className="text-xs text-slate-400">{plan.total} miners ({plan.entries} rarities) in this paste{plan.skipped ? ` · ${plan.skipped} skipped` : ''}</span>}
        {plan && plan.missingSets.length > 0 && (
          <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />Not in Sets yet: {plan.missingSets.join(', ')}. Import those sets first to link them.</span>
        )}
        {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
        {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
        {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
      </div>
      {plan && <ImportPreview added={plan.added} changed={plan.changed} unchanged={plan.total - plan.inserts.length - plan.updates.length} noun="miners" />}
    </Card>
  )
}
