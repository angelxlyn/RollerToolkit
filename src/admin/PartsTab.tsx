import { useEffect, useRef, useState } from 'react'
import { Plus, Save, Trash2, Wrench } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { adminMutate } from '../lib/adminApi'
import { pushTableToSheets } from '../lib/sheets'
import { reloadParts, useParts, type PartTableRow, type ForgeTableRow } from '../lib/partsLoader'
import { useAuth } from '../context/AuthContext'
import { parsePartsCrafting } from '../lib/rcCrafting'
import { RC } from '../lib/utils'
import { PART_TYPES, RARITIES, PART_LABELS, RARITY_LABELS } from '../constants'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Spinner } from '../components/ui/Spinner'
import type { PartType, PartRarity } from '../types'

/** a part as typed (text, so half-typed numbers stay) */
interface PartDraft { part_type: PartType; rarity: PartRarity; part_id: string; required_parts: string; merge_fee: string }
interface ForgeDraft { level: string; discount_percent: string }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const num = (v: string) => { const n = Number(v.replace(/,/g, '')); return v.trim() === '' || !Number.isFinite(n) ? null : n }
/** a value changed since the last save */
const MARK = '!border-amber-400/70 ring-1 ring-amber-400/30'
const INPUT = 'bg-tint-0a0710 border border-slate-700/80 rounded-lg text-xs text-white px-2 py-1.5 font-mono focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500/20'

/**
 * Admin → Miners → Parts: RollerCoin's id for every part, its crafting recipe (parts of the rarity below per merge,
 * merge fee in RLT) and the forge discounts. The Merge page uses these (the "parts" and "forge_levels" tables).
 * Pasting RollerCoin's crafting list fills the recipes in; Save saves them.
 */
export function PartsTab() {
  const { user } = useAuth()
  const [parts, setParts] = useState<PartDraft[] | null>(null)
  const [forge, setForge] = useState<ForgeDraft[]>([])
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [pasteInfo, setPasteInfo] = useState<{ ok: boolean; text: string } | null>(null)

  const load = async () => {
    setError(null)
    const [p, f] = await Promise.all([
      supabase.from('parts').select('*'),
      supabase.from('forge_levels').select('*').order('level', { ascending: true }),
    ])
    if (p.error || f.error) { setError((p.error ?? f.error)!.message); return }
    const byKey = new Map((p.data as PartTableRow[]).map(r => [`${r.part_type}:${r.rarity}`, r]))
    // every part type and rarity, in order (one missing from the table: empty, to fill in)
    const drafts = PART_TYPES.flatMap(part => RARITIES.map(rarity => {
      const r = byKey.get(`${part}:${rarity}`)
      return { part_type: part, rarity, part_id: text(r?.part_id), required_parts: text(r?.required_parts), merge_fee: text(r?.merge_fee) }
    }))
    const levels = (f.data as ForgeTableRow[]).map(r => ({ level: text(r.level), discount_percent: text(r.discount_percent) }))
    setParts(drafts); setForge(levels); setSaved(JSON.stringify([drafts, levels]))
    setSavedAt((p.data as (PartTableRow & { updated_at?: string })[]).reduce<string | null>((a, r) => (r.updated_at && (!a || r.updated_at > a) ? r.updated_at : a), null))
  }
  useEffect(() => { void load() }, [])
  // a crafting paste (the card above) changed the table: show it, unless something here is being edited
  const partsVersion = useParts()
  const dirty = useRef(false)
  useEffect(() => { if (!dirty.current) void load() }, [partsVersion])

  if (error) return <Card><p className="text-sm text-red-400">Could not load the parts: {error} (run the latest supabase/schema.sql)</p></Card>
  if (!parts) return <Spinner size="lg" label="Loading parts..." className="py-12" />

  const changed = JSON.stringify([parts, forge]) !== saved
  // the numbers as last saved, to mark what's been changed
  const savedParts: PartDraft[] = saved ? JSON.parse(saved)[0] : []
  const edited = (i: number, field: keyof PartDraft) => savedParts[i] && savedParts[i][field] !== parts[i][field]
  dirty.current = changed
  const problemOf = (): string | null => {
    for (const d of parts) {
      const label = `${RARITY_LABELS[d.rarity]} ${PART_LABELS[d.part_type]}`
      if (!/^[a-z0-9]+$/i.test(d.part_id.trim())) return `${label}: the part ID is missing`
      if (d.rarity === 'common') continue
      const req = num(d.required_parts), fee = num(d.merge_fee)
      if (req === null || req < 1) return `${label}: parts per merge must be 1 or more`
      if (fee === null || fee < 0) return `${label}: the merge fee must be a number`
    }
    const ids = parts.map(d => d.part_id.trim())
    if (new Set(ids).size !== ids.length) return 'Two parts have the same ID'
    const levels = forge.map(f => num(f.level))
    if (levels.some(l => l === null || l < 1 || !Number.isInteger(l))) return 'Forge levels: whole numbers from 1'
    if (new Set(levels).size !== levels.length) return 'A forge level is there twice'
    if (forge.some(f => { const d = num(f.discount_percent); return d === null || d < 0 || d > 100 })) return 'Forge discounts: 0 to 100 (%)'
    return null
  }
  const problem = problemOf()
  const setPart = (i: number, patch: Partial<PartDraft>) => setParts(parts.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  // RollerCoin's crafting list pasted: its recipes go into the table (Save saves them)
  const applyPaste = (t: string) => {
    setPaste(t); setMessage(null)
    if (!t.trim()) { setPasteInfo(null); return }
    try {
      const p = parsePartsCrafting(t)
      let changedCount = 0
      setParts(parts.map(d => {
        const n = d.rarity === 'common' ? undefined : p.converters[d.part_type][d.rarity]
        if (!n) return d
        if (num(d.required_parts) !== n.requiredParts || num(d.merge_fee) !== n.mergeFee) changedCount++
        return { ...d, required_parts: String(n.requiredParts), merge_fee: String(n.mergeFee) }
      }))
      setPasteInfo({ ok: true, text: `${p.count} recipes filled in · ${changedCount ? `${changedCount} changed (marked)` : 'no changes'}. Press Save.` })
    } catch (e) {
      setPasteInfo({ ok: false, text: e instanceof Error ? e.message : "That isn't the crafting list." })
    }
  }
  const setLevel = (i: number, patch: Partial<ForgeDraft>) => setForge(forge.map((d, j) => (j === i ? { ...d, ...patch } : d)))

  const save = async () => {
    if (problem) return
    setSaving(true); setMessage(null)
    try {
      const now = new Date().toISOString()
      const partRows = parts.map((d, i) => ({
        part_id: d.part_id.trim(), part_type: d.part_type, rarity: d.rarity, sort_order: i + 1, updated_at: now,
        required_parts: d.rarity === 'common' ? null : Math.round(num(d.required_parts)!), merge_fee: d.rarity === 'common' ? null : num(d.merge_fee),
      }))
      // a part whose ID changed: the old row goes first (one row per part type and rarity)
      const { data: before } = await supabase.from('parts').select('part_id')
      const keep = new Set(partRows.map(r => r.part_id))
      for (const r of before ?? []) if (!keep.has(r.part_id)) await adminMutate('delete', 'parts', undefined, { part_id: r.part_id })
      await adminMutate('upsert', 'parts', partRows, { onConflict: 'part_id' })
      const levelRows = forge.map(f => ({ level: num(f.level)!, discount_percent: num(f.discount_percent)!, updated_at: now }))
      const { data: oldLevels } = await supabase.from('forge_levels').select('level')
      for (const r of oldLevels ?? []) if (!levelRows.some(l => l.level === r.level)) await adminMutate('delete', 'forge_levels', undefined, { level: r.level })
      if (levelRows.length) await adminMutate('upsert', 'forge_levels', levelRows, { onConflict: 'level' })
      await adminMutate('insert', 'change_history', {
        table_name: 'parts', action: 'update', record_id: 'all', record_name: 'Parts and forge levels',
        changes: { parts: partRows.length, forge_levels: levelRows }, changed_by: user?.email,
      })
      await load()
      await reloadParts()
      setPaste(''); setPasteInfo(null)
      setMessage({ ok: true, text: 'Saved. Pushing to Google Sheets…' })
      const pushed = await pushTableToSheets('parts')
      setMessage(pushed ? { ok: true, text: 'Saved and pushed to Google Sheets.' } : { ok: false, text: 'Saved, but the Google Sheets push failed (is the merges sheet linked on the Overview tab?).' })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Saving failed.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Wrench className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Parts and forge levels</h3>
        <span className="text-xs text-slate-500">{savedAt ? `Saved ${new Date(savedAt).toLocaleString()}` : ''}</span>
      </div>
      <p className="text-xs text-slate-400">
        RollerCoin&apos;s ID for each part, how many of the rarity below one merge takes, and the merge fee in RLT (before the forge
        discount). Paste the <code>craftings</code> response to fill the recipes in.
      </p>
      <textarea value={paste} onChange={e => applyPaste(e.target.value)} placeholder='{"success":true,"data":{"craftings":[…]}}' spellCheck={false}
        className="h-20 w-full resize-y rounded-xl border border-slate-700 bg-tint-0f0b17 p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-purple-500 focus:outline-none" />
      {pasteInfo && <p className={`text-xs ${pasteInfo.ok ? 'text-emerald-400' : 'text-amber-300'}`}>{pasteInfo.text}</p>}

      <div className="grid gap-3 lg:grid-cols-3">
        {PART_TYPES.map(part => (
          <div key={part} className="rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
            <h4 className="mb-2 font-display text-sm font-bold text-white">{PART_LABELS[part]}</h4>
            <div className="mb-1 grid grid-cols-[1.25rem_1fr_3.5rem_4.5rem] gap-1.5 text-[10px] uppercase tracking-wide text-slate-500">
              <span /><span>Part ID</span><span>Parts</span><span>Fee (RLT)</span>
            </div>
            <div className="space-y-1.5">
              {parts.map((d, i) => d.part_type !== part ? null : (
                <div key={d.rarity} className="grid grid-cols-[1.25rem_1fr_3.5rem_4.5rem] items-center gap-1.5">
                  {d.part_id ? <img src={RC.partImage(d.part_id.trim())} alt={RARITY_LABELS[d.rarity]} title={RARITY_LABELS[d.rarity]} className="h-5 w-5 object-contain" style={{ imageRendering: 'pixelated' }} /> : <span title={RARITY_LABELS[d.rarity]} className="text-[10px] text-slate-500">{RARITY_LABELS[d.rarity][0]}</span>}
                  <input value={d.part_id} onChange={e => setPart(i, { part_id: e.target.value })} title={`${RARITY_LABELS[d.rarity]} ${PART_LABELS[part]}`} className={`${INPUT} min-w-0 ${edited(i, 'part_id') ? MARK : ''}`} />
                  {d.rarity === 'common' ? <span className="col-span-2 text-center text-[10px] text-slate-600">not merged</span> : <>
                    <input value={d.required_parts} onChange={e => setPart(i, { required_parts: e.target.value })} className={`${INPUT} min-w-0 text-center ${edited(i, 'required_parts') ? MARK : ''}`} />
                    <input value={d.merge_fee} onChange={e => setPart(i, { merge_fee: e.target.value })} className={`${INPUT} min-w-0 text-center ${edited(i, 'merge_fee') ? MARK : ''}`} />
                  </>}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div>
        <h4 className="mb-2 font-display text-sm font-bold text-white">Forge levels</h4>
        <div className="flex flex-wrap items-end gap-2">
          {forge.map((f, i) => (
            <div key={i} className="flex items-center gap-1 rounded-xl border border-slate-700/60 bg-slate-900/40 px-2 py-1.5 text-xs text-slate-400">
              Lv <input value={f.level} onChange={e => setLevel(i, { level: e.target.value })} className={`${INPUT} w-10 text-center`} />
              <input value={f.discount_percent} onChange={e => setLevel(i, { discount_percent: e.target.value })} className={`${INPUT} w-14 text-center`} />% off
              <button type="button" onClick={() => setForge(forge.filter((_, j) => j !== i))} className="rounded p-1 hover:bg-red-500/15 hover:text-red-400" title="Remove"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <Button variant="outline" size="sm" icon={<Plus className="h-3.5 w-3.5" />}
            onClick={() => setForge([...forge, { level: String(Math.max(0, ...forge.map(f => num(f.level) ?? 0)) + 1), discount_percent: '' }])}>Add Level</Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {changed && <Button variant="outline" size="sm" onClick={() => { setPaste(''); setPasteInfo(null); void load() }}>Cancel</Button>}
        {changed && (
          <Button size="sm" loading={saving} disabled={!!problem} icon={<Save className="h-3.5 w-3.5" />} onClick={() => void save()}
            className="bg-purple-500 text-white hover:bg-purple-600">Save</Button>
        )}
        {changed && problem && <span className="text-xs text-red-400">{problem}</span>}
        {message && <span className={`text-xs ${message.ok ? 'text-emerald-400' : 'text-red-400'}`}>{message.text}</span>}
      </div>
    </Card>
  )
}
