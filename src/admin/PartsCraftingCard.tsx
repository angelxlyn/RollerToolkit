import { useEffect, useMemo, useState, useRef } from 'react'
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

  // saving merges the paste into what's saved, so nothing is saved until that has loaded
  const loaded = useRef(false)
  const load = async () => {
    if (LOCAL_ADMIN) { setSaved(localRows<any>('event_data').find(r => r.id === CRAFTING_ID)?.data ?? null); loaded.current = true; return }
    const { data, error } = await supabase.from('event_data').select('data').eq('id', CRAFTING_ID).maybeSingle()
    if (error) { loaded.current = false; return }
    setSaved((data?.data as any) ?? null)
    loaded.current = true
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
    if (!loaded.current) { setError("The saved data hasn't loaded yet (or failed to load): reload the page, then try again. Saving now could replace what's saved with only this paste."); return }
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
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Wrench className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">Parts crafting recipes</h3>
        <span className="text-xs text-slate-500">
          {saved?.savedAt ? `Saved ${new Date(saved.savedAt).toLocaleString()}` : 'Using the built-in numbers'}
        </span>
      </div>
      <p className="text-xs text-slate-400">Paste the <code>craftings</code> response to update them.</p>
      <textarea value={text} onChange={e => { setText(e.target.value); setDone(null); setError(null) }} placeholder='{"success":true,"data":{"craftings":[…]}}' spellCheck={false}
        className="w-full h-24 bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600" />

      {/* the recipes, one card per part: pasted (changes marked) or what's in use now */}
      <div className="grid gap-3 md:grid-cols-3">
        {PART_TYPES.map(part => (
          <div key={part} className="rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
            <div className="mb-2 flex items-center gap-2">
              <img src={RC.partImage(partIdOf(part, 'legendary'))} alt="" className="h-6 w-6 object-contain" style={{ imageRendering: 'pixelated' }} />
              <h4 className="font-display text-sm font-bold text-white">{PART_LABELS[part]}</h4>
              <span className="ml-auto text-[10px] uppercase tracking-wide text-slate-500">{shown ? 'pasted' : 'in use'}</span>
            </div>
            <div className="space-y-1">
              {TO.map(r => {
                const n = shown ? shown[part][r] : current(part, r)
                const c = current(part, r)
                const changed = !!shown && !!n && (n.requiredParts !== c.requiredParts || Math.abs(n.mergeFee - c.mergeFee) > 1e-9)
                return (
                  <div key={r} title={changed ? `Now: ${c.requiredParts} parts · ${fee(c.mergeFee)} RLT` : undefined}
                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${changed ? 'bg-amber-500/10 ring-1 ring-amber-500/30' : 'bg-white/[0.02]'}`}>
                    {/* the part you merge from → the one you get */}
                    <img src={RC.partImage(partIdOf(part, FROM[r]))} alt={RARITY_LABELS[FROM[r]]} title={RARITY_LABELS[FROM[r]]} className="h-5 w-5 object-contain" style={{ imageRendering: 'pixelated' }} />
                    <span className="text-slate-500">→</span>
                    <img src={RC.partImage(partIdOf(part, r))} alt={RARITY_LABELS[r]} title={RARITY_LABELS[r]} className="h-5 w-5 object-contain" style={{ imageRendering: 'pixelated' }} />
                    {n ? (
                      <span className="ml-auto flex items-baseline gap-1.5 tabular-nums">
                        <span className="font-semibold text-white">×{n.requiredParts}</span>
                        <span className={`text-xs ${changed ? 'text-amber-300' : 'text-slate-400'}`}>{fee(n.mergeFee)} RLT</span>
                      </span>
                    ) : <span className="ml-auto text-slate-600">—</span>}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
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
