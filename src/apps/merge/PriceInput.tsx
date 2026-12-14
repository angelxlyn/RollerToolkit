import { useEffect, useRef, useState } from 'react'

/** the arrows step by the last decimal place you typed: 0.07 → 0.01, 1.5 → 0.1, 3 → 1 */
export function stepFor(text: string): string {
  const dec = (text.split('.')[1] ?? '').length
  return dec ? (1 / 10 ** dec).toFixed(dec) : '1'
}

/**
 * A price box that keeps what you type (so "0." or "1.50" can be typed), saves the number as you go,
 * and steps the arrows by the decimal places in the box. Empty or 0 means no price.
 */
export function PriceInput({ value, onChange, className, placeholder = '0' }: {
  value: number; onChange: (n: number) => void; className?: string; placeholder?: string
}) {
  const ref = useRef<HTMLInputElement>(null)
  const show = (n: number) => (n > 0 ? String(n) : '')
  const [txt, setTxt] = useState(show(value))
  // follow changes from elsewhere (a paste, the other tab) unless you're typing in this box
  useEffect(() => { if (document.activeElement !== ref.current) setTxt(show(value)) }, [value])
  return (
    <input ref={ref} type="number" min={0} step={stepFor(txt)} value={txt} placeholder={placeholder} inputMode="decimal"
      onChange={e => {
        const t = e.target.value
        setTxt(t)
        const n = parseFloat(t)
        onChange(Number.isFinite(n) && n > 0 ? n : 0)
      }}
      onBlur={() => setTxt(show(value))}
      className={className} />
  )
}
