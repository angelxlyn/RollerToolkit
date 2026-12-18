import { useEffect, useMemo, useState } from 'react'
import { CheckCircle, AlertTriangle, Wrench } from 'lucide-react'
import { Card } from '../components/ui/Card'
import { adminMutate } from '../lib/adminApi'
import { supabase } from '../lib/supabase'
import { LOCAL_ADMIN, localRows, localUpsert } from '../lib/localAdmin'
import { RC } from '../lib/utils'
import { CONVERTERS, PART_TYPES, PART_LABELS, RARITY_LABELS } from '../constants'
import { parsePartsCrafting, type Converters } from '../lib/rcCrafting'
import { CRAFTING_ID, partIdOf } from '../apps/merge/partsShared'
import type { PartRarity } from '../types'

/**
 * Admin → Merges: RollerCoin's parts crafting recipes (parts per merge and merge fee for every part and
 * rarity). RollerCoin changes them now and then; the Merge page uses what's saved here (else built-in numbers).
 */

const TO: Exclude<PartRarity, 'common'>[] = ['uncommon', 'rare', 'epic', 'legendary']
const FROM: Record<string, PartRarity> = { uncommon: 'common', rare: 'uncommon', epic: 'rare', legendary: 'epic' }
const fee = (x: number) => x.toLocaleString(undefined, { maximumFractionDigits: 6 })

export function PartsCraftingCard() {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<{ converters: Converters; savedAt?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    if (LOCAL_ADMIN) { setSaved(localRows<any>('event_data').find(r => r.id === CRAFTING_ID)?.data ?? null); return }
    const { data } = await supabase.from('event_data').select('data').eq('id', CRAFTING_ID).maybeSingle()
    setSaved((data?.data as any) ?? null)
  }
  useEffect(() => { load() }, [])

  const parsed = useMemo(() => {
    if (!text.trim()) return null
    try { return { ok: parsePartsCrafting(text) } } catch (e: any) { return { err: e.message as string } }
  }, [text])
  const p = parsed && 'ok' in parsed ? parsed.ok : null
  const current = (part: typeof PART_TYPES[number], r: Exclude<PartRarity, 'common'>) => saved?.converters?.[part]?.[r] ?? CONVERTERS[part][r]
  const changes = p ? PART_TYPES.flatMap(part => TO.filter(r => {
    const n = p.converters[part][r], c = current(part, r)
    return n && (n.requiredParts !== c.requiredParts || Math.abs(n.mergeFee - c.mergeFee) > 1e-9)
  }).map(r => `${part}:${r}`)) : []

  const save = async () => {
    if (!p) return
    setBusy(true); setError(null); setDone(null)
    // keep anything the paste didn't include
    const merged: Converters = { fan: {}, wire: {}, hashboard: {} }
    for (const part of PART_TYPES) merged[part] = { ...(saved?.converters?.[part] ?? {}), ...p.converters[part] }
    const row = { id: CRAFTING_ID, type: 'parts_crafting', name: 'Parts crafting recipes', start_date: null, end_date: null,
      data: { converters: merged, savedAt: new Date().toISOString() }, updated_at: new Date().toISOString() }
    try {
      if (LOCAL_ADMIN) localUpsert('event_data', row, 'id')
      else await adminMutate('upsert', 'event_data', row, { onConflict: 'id' })
      setDone(`Saved ${p.count} recipes${changes.length ? ` (${changes.length} changed)` : ' (no changes)'}.`)
      setText(''); load()
    } catch (e: any) { setError(e.message ?? 'Could not save') } finally { setBusy(false) }
  }

  const shown = p?.converters ?? null
  return (
    <Card className="mb-6 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Wrench className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Parts crafting recipes</h3>
        <span className="text-xs text-slate-500">
          {saved?.savedAt ? `Saved ${new Date(saved.savedAt).toLocaleString()}` : 'Using the built-in numbers'}
        </span>
      </div>
      <p className="text-xs text-slate-400">
        <code>craftings</code>
      </p>
      <textarea value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }} placeholder='{"success":true,"data":{"craftings":[…]}}' spellCheck={false}
        className="w-full h-24 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />

      {/* the recipes: pasted (with changes marked) or what's in use now */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-800">
              <th className="py-1.5 pr-2 text-left font-semibold">{shown ? 'Pasted' : 'In use'}</th>
              {PART_TYPES.map(part => <th key={part} className="px-2 text-right font-semibold">{PART_LABELS[part]}</th>)}
            </tr>
          </thead>
          <tbody>
            {TO.map(r => (
              <tr key={r} className="border-b border-slate-800/60 last:border-0">
                <td className="py-1.5 pr-2 text-slate-300 whitespace-nowrap">{RARITY_LABELS[FROM[r]]} → {RARITY_LABELS[r]}</td>
                {PART_TYPES.map(part => {
                  const n = shown ? shown[part][r] : current(part, r)
                  const c = current(part, r)
                  const changed = !!shown && !!n && (n.requiredParts !== c.requiredParts || Math.abs(n.mergeFee - c.mergeFee) > 1e-9)
                  return (
                    <td key={part} className={`px-2 py-1.5 text-right tabular-nums ${changed ? 'bg-amber-500/10' : ''}`} title={changed ? `Now: ${c.requiredParts} parts · ${fee(c.mergeFee)} RLT` : undefined}>
                      {n ? (
                        <span className="inline-flex items-center justify-end gap-1.5">
                          <img src={RC.partImage(partIdOf(part, FROM[r]))} alt="" className="h-4 w-4 object-contain" style={{ imageRendering: 'pixelated' }} />
                          <span className="text-white">{n.requiredParts}</span>
                          <span className="text-slate-500">·</span>
                          <span className={changed ? 'text-amber-300' : 'text-slate-300'}>{fee(n.mergeFee)} RLT</span>
                        </span>
                      ) : <span className="text-slate-600">—</span>}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={!p || busy}
          className="h-9 rounded-lg bg-purple-600 px-4 text-sm font-semibold text-white hover:bg-purple-500 disabled:opacity-40">
          {busy ? 'Saving…' : 'Save recipes'}
        </button>
        {p && <span className="text-xs text-slate-300">{p.count} recipes · {changes.length ? <b className="text-amber-300">{changes.length} changed</b> : 'no changes'}</span>}
        {parsed && 'err' in parsed && <span className="text-xs text-amber-300 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{parsed.err}</span>}
        {done && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle className="h-3.5 w-3.5" />{done}</span>}
        {error && <span className="text-xs text-red-400 flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" />{error}</span>}
      </div>
    </Card>
  )
}
