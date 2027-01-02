import { type OwnedMode } from './useOwnedMode'

const OPTIONS: { id: OwnedMode; label: string; tip: string }[] = [
  { id: 'free', label: 'No cost', tip: 'What you own is used first and costs nothing: the total is what you pay' },
  { id: 'sell', label: 'Sell value', tip: "What you own counts at what it would sell for (its price ÷ 1.05, after the 5% fee), so the best way may sell it and buy instead" },
  { id: 'market', label: 'Market price', tip: "As if you owned nothing: everything at the marketplace price (your owned list stays as it is)" },
]

/** "Owned counts at: No cost · Sell value · Market price" */
export function OwnedModePicker({ mode, onChange }: { mode: OwnedMode; onChange: (m: OwnedMode) => void }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Owned counts at</p>
      <div role="radiogroup" aria-label="Owned counts at" className="grid grid-cols-3 overflow-hidden rounded-lg border border-slate-700 bg-tint-0f0b17">
        {OPTIONS.map((o, i) => (
          <button key={o.id} type="button" role="radio" aria-checked={mode === o.id} title={o.tip} onClick={() => onChange(o.id)}
            className={`h-8 px-1 text-xs font-semibold transition ${i ? 'border-l border-slate-700' : ''} ${mode === o.id ? 'bg-purple-600 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}
