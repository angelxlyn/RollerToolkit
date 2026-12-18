import { useEffect, useState } from 'react'

/**
 * A number box: type a value, or step it with − / + (also the arrow keys); kept between min and max.
 * Used for levels (Hamsters, Expedition, Progression events) and amounts (the Progression multiplier).
 */
export function NumberStepper({ value, min = 0, max = Infinity, step = 1, onChange, size = 'md', disabled, label = 'Level', className, inputWidth, fill }: {
  value: number; min?: number; max?: number; step?: number; onChange: (value: number) => void
  size?: 'sm' | 'md' | 'lg'; disabled?: boolean; label?: string
  /** the box's background (e.g. bg-[#13203a] on the blue hamster panels); default bg-tint-0f0b17 */
  className?: string
  /** the number's width class (default w-9) */
  inputWidth?: string
  /** stretch to the full width of its place (the number takes the rest) */
  fill?: boolean
}) {
  const decimals = (String(step).split('.')[1] ?? '').length
  const round = (n: number) => Math.round(n * 10 ** decimals) / 10 ** decimals
  const show = (n: number) => String(round(n))
  const [draft, setDraft] = useState(show(value))
  useEffect(() => setDraft(show(value)), [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const clamp = (n: number) => Math.min(max, Math.max(min, round(n)))
  const commit = (text = draft) => {
    const n = Number(text)
    const next = Number.isFinite(n) && text.trim() !== '' ? clamp(n) : value
    setDraft(show(next))
    if (next !== value) onChange(next)
  }
  const go = (by: number) => { const next = clamp(value + by); setDraft(show(next)); if (next !== value) onChange(next) }
  const h = size === 'sm' ? 'h-7' : size === 'lg' ? 'h-9' : 'h-8'
  const btn = `${h} ${size === 'lg' ? 'w-8' : 'w-6'} shrink-0 text-slate-300 hover:text-white hover:bg-white/5 disabled:opacity-30 disabled:hover:bg-transparent`
  return (
    <span className={`${fill ? 'flex w-full' : 'inline-flex'} items-stretch overflow-hidden rounded-lg border border-slate-600 ${className ?? 'bg-tint-0f0b17'} ${disabled ? 'opacity-50' : ''}`}>
      <button type="button" aria-label={`Lower ${label.toLowerCase()}`} onClick={() => go(-step)} disabled={disabled || value <= min} className={btn}>−</button>
      <input value={draft} inputMode={decimals ? 'decimal' : 'numeric'} disabled={disabled} aria-label={label}
        onChange={e => setDraft(e.target.value.replace(decimals ? /[^0-9.]/g : /[^0-9]/g, ''))}
        onBlur={() => commit()}
        onKeyDown={e => {
          if (e.key === 'Enter') commit()
          else if (e.key === 'ArrowUp') { e.preventDefault(); go(step) }
          else if (e.key === 'ArrowDown') { e.preventDefault(); go(-step) }
        }}
        className={`${h} ${fill ? 'min-w-0 flex-1' : inputWidth ?? 'w-9'} bg-transparent text-center font-semibold tabular-nums text-white focus:outline-none ${size === 'sm' ? 'text-xs' : 'text-sm'}`} />
      <button type="button" aria-label={`Raise ${label.toLowerCase()}`} onClick={() => go(step)} disabled={disabled || value >= max} className={btn}>+</button>
    </span>
  )
}
