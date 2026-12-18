import { useState, type ReactNode } from 'react'
import { Info } from 'lucide-react'

/** ⓘ icon beside a label; click it for the steps. */
export function InfoTip({ title, children, align = 'left' }: { title: string; children: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-flex align-middle">
      <button
        type="button" onClick={() => setOpen(o => !o)} onBlur={() => setOpen(false)}
        title={title} aria-label={title} aria-expanded={open}
        className="p-0.5 rounded text-slate-500 hover:text-purple-300"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} top-full mt-1 z-40 w-72 rounded-xl border border-slate-700 bg-tint-1a1328 p-3 shadow-2xl text-left`}>
          <span className="block text-xs font-semibold text-slate-200 mb-1.5">{title}</span>
          <ol className="ml-4 list-decimal space-y-1 text-xs font-normal text-slate-400">{children}</ol>
        </span>
      )}
    </span>
  )
}
