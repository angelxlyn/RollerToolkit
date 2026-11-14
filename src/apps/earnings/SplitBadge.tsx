import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { CurrencyKey } from '../../types'

export type PowerSplitValue = Partial<Record<CurrencyKey, number>> // percent of power per coin

/**
 * The % pill next to a coin in the results table. Click it to set how much of your
 * power goes to that coin; the table then shows that share's earnings.
 */
export function SplitBadge({ currency, symbol, split, onChange }: {
  currency: CurrencyKey
  symbol: string
  split: PowerSplitValue
  onChange: (next: PowerSplitValue) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const pct = split[currency] ?? 0
  const othersPct = Object.entries(split).reduce((s, [k, v]) => s + (k === currency ? 0 : v ?? 0), 0)
  const left = Math.max(0, 100 - othersPct)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [open])

  const set = (v: number) => {
    const n = Math.max(0, Math.min(left, Math.round((Number.isFinite(v) ? v : 0) * 10) / 10))
    const next = { ...split, [currency]: n }
    if (!n) delete next[currency]
    onChange(next)
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button" onClick={() => setOpen(o => !o)}
        title={pct ? `${pct}% of your power on ${symbol}` : `Put part of your power on ${symbol}`}
        className={pct
          ? 'px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono bg-indigo-500 text-white hover:bg-indigo-400'
          : 'px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono border border-dashed border-slate-600 text-slate-500 hover:text-white hover:border-slate-400'}
      >
        {pct ? `${pct}%` : '%'}
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-30 w-56 rounded-xl border border-slate-700 bg-[#1a1328] p-3 shadow-2xl">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold text-white">Power on {symbol}</span>
            {pct > 0 && (
              <button type="button" onClick={() => set(0)} title="Remove" className="text-slate-500 hover:text-red-400">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range" min={0} max={100} step={1} value={pct}
              onChange={e => set(parseFloat(e.target.value))}
              className="flex-1 accent-indigo-500"
            />
            <div className="flex items-center gap-0.5">
              <input
                type="number" min={0} max={100} step="any" value={pct || ''} placeholder="0" autoFocus
                onChange={e => set(parseFloat(e.target.value))}
                className="w-14 bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1 text-right focus:outline-none focus:border-indigo-500"
              />
              <span className="text-xs text-slate-400">%</span>
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
            <span>{Math.max(0, left - pct).toFixed(1).replace(/\.0$/, '')}% of your power left</span>
            {left - pct > 0 && (
              <button type="button" onClick={() => set(left)} className="text-indigo-300 hover:text-indigo-200">Use the rest</button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** "3h", "4d 6h", "2y 10d" — how long until a balance reaches the minimum withdrawal. */
export function formatEta(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return '—'
  const hours = days * 24
  if (hours < 1) return '< 1h'
  if (hours < 48) return `${Math.ceil(hours)}h`
  if (days < 365) {
    const d = Math.floor(days), h = Math.ceil((days - d) * 24)
    return h ? `${d}d ${h}h` : `${d}d`
  }
  const y = Math.floor(days / 365), d = Math.ceil(days - y * 365)
  return d ? `${y}y ${d}d` : `${y}y`
}
