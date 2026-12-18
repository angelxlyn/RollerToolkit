import { useEffect, useRef, useState } from 'react'
import { ArrowDownUp, Check } from 'lucide-react'

export type EarningsSort = 'usd' | 'withdraw'

const OPTIONS: { id: EarningsSort; label: string }[] = [
  { id: 'usd', label: 'Highest USD' },
  { id: 'withdraw', label: 'Fastest to withdraw' },
]

/** Sort icon for the results table. */
export function SortMenu({ value, onChange }: { value: EarningsSort; onChange: (v: EarningsSort) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const current = OPTIONS.find(o => o.id === value)!
  return (
    <div ref={ref} className="relative">
      <button
        type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        title={`Sort: ${current.label}`}
        className="p-1.5 text-slate-400 hover:text-white transition-colors"
      >
        <ArrowDownUp className="h-5 w-5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 z-40 w-48 rounded-xl border border-slate-700 bg-tint-1a1328 py-1 shadow-2xl">
          {OPTIONS.map(o => (
            <button
              key={o.id} type="button"
              onClick={() => { onChange(o.id); setOpen(false) }}
              className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-slate-800 ${o.id === value ? 'text-white' : 'text-slate-300'}`}
            >
              <Check className={`h-4 w-4 ${o.id === value ? 'text-indigo-300' : 'invisible'}`} />
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
