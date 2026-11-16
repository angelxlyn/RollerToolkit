import { useState } from 'react'
import { Ticket, ArrowRight } from 'lucide-react'

const PROMO_URL = 'https://rollercoin.com/sign-in?promocode='

/** Desktop widget: type a RollerCoin promo code, press Enter, and it opens RollerCoin with the code filled in. */
export function PromoCodeWidget() {
  const [code, setCode] = useState('')
  const clean = code.trim()

  const go = () => {
    if (!clean) return
    window.open(PROMO_URL + encodeURIComponent(clean), '_blank', 'noopener,noreferrer')
    setCode('')
  }

  return (
    <form
      data-desktop-widget
      onSubmit={e => { e.preventDefault(); go() }}
      className="w-64 rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/85 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)]"
    >
      <div className="flex items-center gap-2 mb-2">
        <Ticket className="h-4 w-4 text-fuchsia-300" />
        <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Promo code</p>
      </div>
      <div className="flex gap-1.5">
        <input
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="Enter code"
          aria-label="RollerCoin promo code"
          spellCheck={false}
          autoComplete="off"
          className="flex-1 min-w-0 bg-black/30 border border-white/15 rounded-lg text-sm text-white px-2.5 py-1.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500"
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
