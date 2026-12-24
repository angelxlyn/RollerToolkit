import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { FIAT_CODES, currencyName } from '../lib/fiat'
import { cn } from '../lib/utils'

const ROW = 32         // one option's height (px)
const SHOWN = 10       // options in view at once; the rest scroll

/** The currency picker: a button, and a short list (10 at a time) with a search box, e.g. "PHP · Philippine Peso". */
export function CurrencySelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const all = useMemo(() => FIAT_CODES.map(c => ({ code: c, name: currencyName(c) })), [])
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? all.filter(o => o.code.toLowerCase().includes(s) || o.name.toLowerCase().includes(s)) : all
  }, [all, q])

  useEffect(() => {
    if (!open) return
    setQ('')
    search.current?.focus()
    // the chosen one in view
    const i = all.findIndex(o => o.code === value)
    if (list.current && i >= 0) list.current.scrollTop = Math.max(0, (i - 4) * ROW)
    const down = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (c: string) => { onChange(c); setOpen(false) }

  return (
    <div ref={box} className="relative w-full max-w-sm">
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}
        className={cn('flex w-full items-center gap-2 rounded-xl border bg-tint-0f0b17 px-3 py-2 text-left text-sm text-white transition',
          open ? 'border-purple-500' : 'border-slate-700 hover:border-slate-500')}>
        <span className="font-semibold">{value}</span>
        <span className="min-w-0 truncate text-slate-400">{currencyName(value)}</span>
        <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-slate-700 bg-tint-1a1328 shadow-2xl shadow-black/60">
          <div className="relative border-b border-slate-800 p-1.5">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input ref={search} value={q} onChange={e => setQ(e.target.value)} placeholder="Search currency"
              onKeyDown={e => { if (e.key === 'Enter' && shown[0]) pick(shown[0].code) }}
              className="h-8 w-full rounded-lg border border-slate-700 bg-tint-0f0b17 pl-8 pr-2 text-xs text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none" />
          </div>
          <div ref={list} role="listbox" aria-label="Currency" className="overflow-y-auto p-1 [scrollbar-width:thin]"
            style={{ maxHeight: `min(${SHOWN * ROW + 8}px, 50vh)` }}>
            {shown.map(o => (
              <button key={o.code} type="button" role="option" aria-selected={o.code === value} onClick={() => pick(o.code)}
                style={{ height: ROW }}
                className={cn('flex w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs transition',
                  o.code === value ? 'choice-on' : 'text-slate-300 hover:bg-slate-800 hover:text-white')}>
                <span className="w-9 font-semibold">{o.code}</span>
                <span className="min-w-0 truncate">{o.name}</span>
                {o.code === value && <Check className="ml-auto h-3.5 w-3.5 shrink-0" />}
              </button>
            ))}
            {!shown.length && <p className="px-2.5 py-2 text-xs text-slate-500">No currency matches.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
