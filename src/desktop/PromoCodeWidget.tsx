import { useEffect, useRef, useState } from 'react'
import { Ticket, ArrowRight, X } from 'lucide-react'

const PROMO_URL = 'https://rollercoin.com/sign-in?promocode='

/**
 * Desktop widget: a ticket icon; click it to type a RollerCoin promo code, press Enter,
 * and RollerCoin opens in a new tab with the code filled in.
 */
export function PromoCodeWidget() {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const ref = useRef<HTMLFormElement>(null)
  const clean = code.trim()

  // close on Escape, or on a click elsewhere when nothing is typed
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node) && !code.trim()) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, code])

  const go = () => {
    if (!clean) return
    window.open(PROMO_URL + encodeURIComponent(clean), '_blank', 'noopener,noreferrer')
    setCode('')
    setOpen(false)
  }

  if (!open) {
    return (
      <button
        type="button" data-desktop-widget onClick={() => setOpen(true)} title="Promo code" aria-label="Enter a RollerCoin promo code"
        className="self-end h-11 w-11 flex items-center justify-center rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/85 backdrop-blur-md text-fuchsia-200 hover:text-white hover:border-fuchsia-300 shadow-[0_8px_30px_rgba(0,0,0,0.45)] transition-colors"
      >
        <Ticket className="h-5 w-5" />
      </button>
    )
  }

  return (
    <form
      ref={ref} data-desktop-widget
      onSubmit={e => { e.preventDefault(); go() }}
      className="w-64 rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/90 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-center gap-2 mb-2">
        <Ticket className="h-4 w-4 text-fuchsia-300" />
        <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Promo code</p>
        <button type="button" onClick={() => setOpen(false)} title="Close" className="ml-auto p-0.5 rounded text-slate-400 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex gap-1.5">
        <input
          autoFocus
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="Enter code"
          aria-label="RollerCoin promo code"
          spellCheck={false}
          autoComplete="off"
          // explicit colours so no browser or global style can turn it white-on-white
          style={{ backgroundColor: '#120a24', color: '#ffffff', caretColor: '#f0abfc', colorScheme: 'dark' }}
          className="flex-1 min-w-0 border border-white/15 rounded-lg text-sm px-2.5 py-1.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500"
        />
        <button
          type="submit" disabled={!clean} title="Open RollerCoin with this code"
          className="shrink-0 px-2 rounded-lg bg-fuchsia-500/80 hover:bg-fuchsia-500 disabled:opacity-40 text-white"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-1.5 text-[10px] text-slate-500">Opens RollerCoin in a new tab with the code filled in.</p>
    </form>
  )
}
