import { useEffect, useRef, useState } from 'react'
import { PieChart, Plus, X } from 'lucide-react'
import type { CurrencyKey } from '../../types'

export type PowerSplitValue = Partial<Record<CurrencyKey, number>> // percent of power per coin

export interface SplitOption { currency: CurrencyKey; symbol: string; label: string; icon: string }

interface Row { id: number; currency: CurrencyKey | ''; pct: number }

const clean = (v: number) => Math.max(0, Math.min(100, Math.round((Number.isFinite(v) ? v : 0) * 10) / 10))
const fmtPct = (v: number) => v.toFixed(1).replace(/\.0$/, '')

/**
 * Pie-chart button beside the settings cog. Opens a small panel to split your power:
 * one currency dropdown to start, + to add more, × to remove one. The results table
 * then shows each chosen coin's earnings for its share.
 */
export function PowerSplitMenu({ options, split, onChange }: {
  options: SplitOption[]
  split: PowerSplitValue
  onChange: (next: PowerSplitValue) => void
}) {
  const [open, setOpen] = useState(false)
  const [alignLeft, setAlignLeft] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const nextId = useRef(1)
  const fromSplit = (): Row[] => {
    const rows = Object.entries(split).map(([c, p]) => ({ id: nextId.current++, currency: c as CurrencyKey, pct: p ?? 0 }))
    return rows.length ? rows : [{ id: nextId.current++, currency: '', pct: 100 }]
  }
  const [rows, setRows] = useState<Row[]>(fromSplit)

  // re-read the saved split each time the panel opens
  useEffect(() => { if (open) setRows(fromSplit()) }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const commit = (next: Row[]) => {
    setRows(next)
    const out: PowerSplitValue = {}
    for (const r of next) if (r.currency && r.pct > 0) out[r.currency] = (out[r.currency] ?? 0) + r.pct
    onChange(out)
  }
  const update = (id: number, patch: Partial<Row>) => commit(rows.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const used = rows.reduce((s, r) => s + (r.currency ? r.pct : 0), 0)
  const left = Math.max(0, 100 - used)
  const add = () => setRows([...rows, { id: nextId.current++, currency: '', pct: clean(left) }])
  const remove = (id: number) => {
    const next = rows.filter(r => r.id !== id)
    commit(next.length ? next : [{ id: nextId.current++, currency: '', pct: 100 }])
  }
  const active = Object.keys(split).length > 0
  const taken = new Set(rows.map(r => r.currency).filter(Boolean))

  return (
    <div ref={ref} className="relative">
      <button
        type="button" aria-expanded={open}
        onClick={e => {
          // open toward the side with room (the 300px panel can't fit left of a button near the edge)
          const box = e.currentTarget.closest('[data-split-bounds]') ?? document.body
          setAlignLeft(e.currentTarget.getBoundingClientRect().right - box.getBoundingClientRect().left < 310)
          setOpen(o => !o)
        }}
        className={`relative p-1.5 transition-colors ${active ? 'text-indigo-300 hover:text-indigo-200' : 'text-slate-400 hover:text-white'}`}
        title="Simulate a power split"
      >
        <PieChart className="h-5 w-5" />
        {active && <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-indigo-400" />}
      </button>

      {open && (
        <div className={`absolute ${alignLeft ? 'left-0' : 'right-0'} top-full mt-2 z-40 w-[300px] rounded-xl border border-slate-700 bg-[#1a1328] p-3 shadow-2xl`}>
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-sm font-semibold text-white">Simulate a power split</span>
            {active && (
              <button type="button" onClick={() => commit([{ id: nextId.current++, currency: '', pct: 100 }])} className="text-[11px] text-slate-500 hover:text-red-400">
                Clear
              </button>
            )}
          </div>

          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={r.id} className="flex items-center gap-1.5">
                <select
                  value={r.currency}
                  onChange={e => update(r.id, { currency: e.target.value as CurrencyKey | '' })}
                  className="flex-1 min-w-0 bg-[#0f0b17] border border-slate-700 rounded-lg text-sm text-white px-2 py-1.5 focus:outline-none focus:border-indigo-500"
                >
                  <option value="" className="bg-[#1a1328]">Choose a coin…</option>
                  {options.filter(o => o.currency === r.currency || !taken.has(o.currency)).map(o => (
                    <option key={o.currency} value={o.currency} className="bg-[#1a1328]">{o.symbol} · {o.label}</option>
                  ))}
                </select>
                <div className="flex items-center gap-0.5">
                  <input
                    type="number" min={0} max={100} step="any" value={r.pct || ''} placeholder="0"
                    onChange={e => update(r.id, { pct: clean(parseFloat(e.target.value)) })}
                    className="w-14 bg-[#0f0b17] border border-slate-700 rounded-lg text-sm text-white px-2 py-1.5 text-right focus:outline-none focus:border-indigo-500"
                  />
                  <span className="text-xs text-slate-400">%</span>
                </div>
                {i === rows.length - 1 && rows.length < options.length ? (
                  <button type="button" onClick={add} title="Add another coin" className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800">
                    <Plus className="h-4 w-4" />
                  </button>
                ) : <span className="w-6" />}
                {(rows.length > 1 || r.currency) && (
                  <button type="button" onClick={() => remove(r.id)} title="Remove" className="p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-800">
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <p className={`mt-2.5 text-[11px] ${used > 100.05 ? 'text-red-400' : 'text-slate-500'}`}>
            {used > 100.05 ? `${fmtPct(used)}% used: that's more than all of your power` : `${fmtPct(used)}% used · ${fmtPct(left)}% left`}
          </p>
        </div>
      )}
    </div>
  )
}
