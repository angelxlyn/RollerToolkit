import { useEffect, useRef, useState } from 'react'
import { Floating } from '../../components/Floating'
import { ChevronDown, Eraser, PieChart, Plus, X } from 'lucide-react'
import type { CurrencyKey } from '../../types'

export type PowerSplitValue = Partial<Record<CurrencyKey, number>> // percent of power per coin

/**
 * from: where your power is now (it's already inside those coins' network power, so it
 *       comes out of them first)
 * to:   where you want to move it (it's added to those coins' network power)
 */
export interface PowerSplitState { from: PowerSplitValue; to: PowerSplitValue }

export const EMPTY_SPLIT: PowerSplitState = { from: {}, to: {} }

/** Reads a saved split; the older format was a plain { coin: % } map of targets. */
export function readSplit(raw: unknown): PowerSplitState {
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    if ('from' in o || 'to' in o) {
      return { from: (o.from as PowerSplitValue) ?? {}, to: (o.to as PowerSplitValue) ?? {} }
    }
    return { from: {}, to: o as PowerSplitValue }
  }
  return EMPTY_SPLIT
}

export const splitActive = (s: PowerSplitState) => Object.keys(s.from).length > 0 || Object.keys(s.to).length > 0

export interface SplitOption { currency: CurrencyKey; symbol: string; icon: string }

interface Row { id: number; currency: CurrencyKey | ''; pct: number }

const clean = (v: number) => Math.max(0, Math.min(100, Math.round((Number.isFinite(v) ? v : 0) * 10) / 10))
const fmtPct = (v: number) => v.toFixed(1).replace(/\.0$/, '')
let rowId = 1
const toRows = (v: PowerSplitValue): Row[] => {
  const rows = Object.entries(v).map(([c, p]) => ({ id: rowId++, currency: c as CurrencyKey, pct: p ?? 0 }))
  return rows.length ? rows : [{ id: rowId++, currency: '', pct: 100 }]
}
const fromRows = (rows: Row[]): PowerSplitValue => {
  const out: PowerSplitValue = {}
  for (const r of rows) if (r.currency && r.pct > 0) out[r.currency] = (out[r.currency] ?? 0) + r.pct
  return out
}

function CoinIcon({ src }: { src?: string }) {
  return src
    ? <img src={src} alt="" className="h-5 w-5 shrink-0" onError={e => { (e.target as HTMLImageElement).style.visibility = 'hidden' }} />
    : <span className="h-5 w-5 shrink-0 rounded-full bg-slate-700" />
}

/** Dropdown that shows the coin icon and short name. */
export function CoinSelect({ value, options, onChange, buttonClassName }: {
  value: CurrencyKey | ''
  options: SplitOption[]
  onChange: (c: CurrencyKey) => void
  buttonClassName?: string   // e.g. a fixed height to line up with inputs
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const cur = options.find(o => o.currency === value)
  return (
    <div ref={ref} className="relative flex-1 min-w-0">
      <button
        type="button" onClick={() => setOpen(o => !o)}
        className={`w-full flex items-center gap-2 bg-tint-0f0b17 border border-slate-700 hover:border-slate-500 rounded-lg px-2.5 text-sm text-white ${buttonClassName ?? 'py-1.5'}`}
      >
        {cur ? <><CoinIcon src={cur.icon} /><span className="font-semibold">{cur.symbol}</span></> : <span className="text-slate-500">Coin</span>}
        <ChevronDown className="ml-auto h-3.5 w-3.5 text-slate-500" />
      </button>
      {/* over the page (a card with its edges cut off, like the Goal widget, can't hide it) */}
      <Floating anchor={ref} open={open} onClose={() => setOpen(false)} matchWidth maxHeight={224}
        className="overflow-y-auto rounded-lg border border-slate-700 bg-tint-140f20 py-1 shadow-2xl">
        {options.length === 0 && <p className="px-2.5 py-1.5 text-xs text-slate-500">No coins left</p>}
        {options.map(o => (
          <button
            key={o.currency} type="button"
            onClick={() => { onChange(o.currency); setOpen(false) }}
            className={`w-full flex items-center gap-2 px-2.5 py-1.5 text-sm text-left hover:bg-slate-800 ${o.currency === value ? 'text-indigo-300' : 'text-white'}`}
          >
            <CoinIcon src={o.icon} /><span className="font-semibold">{o.symbol}</span>
          </button>
        ))}
      </Floating>
    </div>
  )
}

/** A list of coin + % rows: one row to start, + to add, × to remove. */
function CoinRows({ rows, options, onChange }: {
  rows: Row[]
  options: SplitOption[]
  onChange: (rows: Row[]) => void
}) {
  const used = rows.reduce((s, r) => s + (r.currency ? r.pct : 0), 0)
  const taken = new Set(rows.map(r => r.currency).filter(Boolean))
  const update = (id: number, patch: Partial<Row>) => onChange(rows.map(r => (r.id === id ? { ...r, ...patch } : r)))
  const remove = (id: number) => {
    const next = rows.filter(r => r.id !== id)
    onChange(next.length ? next : [{ id: rowId++, currency: '', pct: 100 }])
  }
  const canAdd = rows.length < options.length
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div key={r.id} className="flex items-center gap-1.5">
          <CoinSelect
            value={r.currency}
            options={options.filter(o => o.currency === r.currency || !taken.has(o.currency))}
            onChange={c => update(r.id, { currency: c })}
          />
          <div className="flex items-center gap-0.5">
            <input
              type="number" min={0} max={100} step="any" value={r.pct || ''} placeholder="0"
              onChange={e => update(r.id, { pct: clean(parseFloat(e.target.value)) })}
              className="w-[4.5rem] bg-tint-0f0b17 border border-slate-700 rounded-lg text-sm text-white px-2 py-1.5 text-right focus:outline-none focus:border-indigo-500 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="text-xs text-slate-400">%</span>
          </div>
          {i === rows.length - 1 && canAdd ? (
            <button
              type="button" title="Add another coin"
              onClick={() => onChange([...rows, { id: rowId++, currency: '', pct: clean(Math.max(0, 100 - used)) }])}
              className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
            </button>
          ) : <span className="w-6 shrink-0" />}
          <button
            type="button" title="Remove" onClick={() => remove(r.id)}
            className={`p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-slate-800 ${rows.length === 1 && !r.currency ? 'invisible' : ''}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {/* the percents are beside each coin; only going over 100% needs saying */}
      {used > 100.05 && <p className="text-[11px] text-red-400">{fmtPct(used)}%: more than all of your power</p>}
    </div>
  )
}

/**
 * Pie-chart button beside the settings cog: move your power from the coin(s) you mine
 * now to target coin(s). The results table follows it.
 */
export function PowerSplitMenu({ options, split, onChange }: {
  options: SplitOption[]
  split: PowerSplitState
  onChange: (next: PowerSplitState) => void
}) {
  const [open, setOpen] = useState(false)
  // where the panel opens, from the button's left edge, and how wide (kept inside the results card)
  const [place, setPlace] = useState<{ left: number; width: number }>({ left: 0, width: 320 })
  const ref = useRef<HTMLDivElement>(null)
  const [fromList, setFromList] = useState<Row[]>(() => toRows(split.from))
  const [toList, setToList] = useState<Row[]>(() => toRows(split.to))

  // re-read the saved split each time the panel opens
  useEffect(() => {
    if (open) { setFromList(toRows(split.from)); setToList(toRows(split.to)) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const setFrom = (rows: Row[]) => { setFromList(rows); onChange({ from: fromRows(rows), to: fromRows(toList) }) }
  const setTo = (rows: Row[]) => { setToList(rows); onChange({ from: fromRows(fromList), to: fromRows(rows) }) }
  const clear = () => {
    const f = toRows({}), t = toRows({})
    setFromList(f); setToList(t); onChange(EMPTY_SPLIT)
  }
  const active = splitActive(split)

  return (
    <div ref={ref} className="relative">
      <button
        type="button" aria-expanded={open}
        onClick={e => {
          // under the button, its right edge lined up with the button's, but kept inside the results card (narrower
          // than usual when the card is narrow)
          const box = (e.currentTarget.closest('[data-split-bounds]') ?? document.body).getBoundingClientRect()
          const wrap = ref.current!.getBoundingClientRect()
          const btn = e.currentTarget.getBoundingClientRect()
          const width = Math.min(320, Math.max(220, box.width - 16))
          const x = Math.max(box.left + 8, Math.min(btn.right - width, box.right - 8 - width))
          setPlace({ left: x - wrap.left, width })
          setOpen(o => !o)
        }}
        className={`relative p-1.5 transition-colors ${active ? 'text-indigo-300 hover:text-indigo-200' : 'text-slate-400 hover:text-white'}`}
        title="Power Split"
      >
        <PieChart className="h-5 w-5" />
        {active && <span className="absolute top-0.5 right-0.5 h-2 w-2 rounded-full bg-indigo-400" />}
      </button>

      {open && (
        <div style={{ left: place.left, width: place.width }} className="absolute top-full mt-2 z-40 rounded-xl border border-slate-700 bg-tint-1a1328 p-3 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm font-semibold text-white">Power Split</span>
            {active && (
              <button type="button" onClick={clear} title="Clear" aria-label="Clear" className="rounded p-1 text-slate-500 hover:text-red-400"><Eraser className="h-4 w-4" /></button>
            )}
          </div>

          <p className="text-xs font-semibold text-slate-300 mb-0.5">Currently Mining <span className="font-normal text-slate-500">(Power to Remove)</span></p>
          <p className="text-[11px] text-slate-500 mb-1.5">What you mine now. Your power is already in its network power. Your saved balances grow at this split.</p>
          <CoinRows rows={fromList} options={options} onChange={setFrom} />

          <div className="my-3 border-t border-slate-800" />

          <p className="text-xs font-semibold text-slate-300 mb-0.5">Switch To <span className="font-normal text-slate-500">(Power to Add)</span></p>
          <p className="text-[11px] text-slate-500 mb-1.5">Where your power would go. It's added to that coin's network power.</p>
          <CoinRows rows={toList} options={options} onChange={setTo} />
        </div>
      )}
    </div>
  )
}
