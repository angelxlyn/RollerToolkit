import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { CURRENCY_CONFIG } from '../../constants'
import { formatCrypto, formatUSD, RC } from '../../lib/utils'
import { formatEta, etaDate } from '../../lib/eta'
import type { CurrencyKey } from '../../types'

/**
 * Withdrawal timer: type your balance for a coin and see how long until it reaches the minimum
 * withdrawal at these earnings. The balance keeps growing from when it was typed (like the Goal widget),
 * and is kept in this browser.
 */

const LS_BALANCES = 'rollertoolkit_withdraw_balances'   // { [coin]: { v: "0.0012", at: ms } }
type Saved = Record<string, { v: string; at: number }>
const read = (): Saved => { try { return JSON.parse(localStorage.getItem(LS_BALANCES) || '{}') } catch { return {} } }
const num = (s: string) => { const x = parseFloat(String(s).replace(/,/g, '')); return Number.isFinite(x) && x > 0 ? x : 0 }

export interface TimerRow { currency: CurrencyKey; perDay: number; minWithdraw: number | null }

export function WithdrawalTimer({ rows, prices }: { rows: TimerRow[]; prices: Record<string, number> }) {
  const [saved, setSaved] = useState<Saved>(read)
  const [editing, setEditing] = useState<{ coin: string; text: string } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(t) }, [])   // balances grow, timers count down

  const setBalance = (coin: string, v: string) => setSaved(prev => {
    const next = { ...prev }
    if (v.trim()) next[coin] = { v, at: Date.now() }; else delete next[coin]
    try { localStorage.setItem(LS_BALANCES, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const list = rows.filter(r => r.minWithdraw != null)

  return (
    // a tab of the Earnings Calculator's results card
    <div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-700/50 text-xs font-medium text-slate-400 uppercase tracking-wide">
              <th className="text-left py-2.5 px-4">Currency</th>
              <th className="text-left py-2.5 px-4">Balance</th>
              <th className="text-left py-2.5 px-4 w-[30%]">To minimum</th>
              <th className="text-right py-2.5 px-4">Withdraw in</th>
            </tr>
          </thead>
          <tbody>
            {list.map(r => {
              const cfg = CURRENCY_CONFIG[r.currency]
              const s = saved[r.currency]
              const typed = s ? num(s.v) : 0
              // balance now = what was typed + earnings since then
              const have = typed + (s && typed > 0 ? r.perDay * Math.max(0, (Date.now() - s.at) / 86400000) : 0)
              const min = r.minWithdraw!
              const left = Math.max(0, min - have)
              const pct = Math.min(100, (have / min) * 100)
              const days = left > 0 && r.perDay > 0 ? left / r.perDay : null
              const shown = editing?.coin === r.currency ? editing.text : s ? (have > typed ? formatCrypto(have, r.currency) : s.v) : ''
              const price = cfg.inGame ? 0 : prices[r.currency] ?? 0
              return (
                <tr key={r.currency} className="border-b border-slate-700/30 last:border-0 hover:bg-slate-800/30">
                  <td className="py-2.5 px-4">
                    <div className="flex items-center gap-2.5">
                      <img src={RC.currencyIcon(r.currency)} alt="" className="h-5 w-5" onError={e => { e.currentTarget.style.display = 'none' }} />
                      <span className="text-sm font-medium text-white">{cfg.symbol}</span>
                    </div>
                  </td>
                  <td className="py-2 px-4">
                    <input value={shown} inputMode="decimal" placeholder="0"
                      title={have > typed ? 'Your balance with your earnings since you typed it' : undefined}
                      onFocus={() => setEditing({ coin: r.currency, text: shown })} onBlur={() => setEditing(null)}
                      onChange={e => { setEditing({ coin: r.currency, text: e.target.value }); setBalance(r.currency, e.target.value) }}
                      className="w-36 h-8 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm font-mono text-slate-100 focus:outline-none focus:border-sky-500 placeholder:text-slate-600" />
                    {have > 0 && price > 0 && <p className="text-[11px] text-slate-500 mt-0.5">≈ {formatUSD(have * price)}</p>}
                  </td>
                  <td className="py-2.5 px-4">
                    <div className="flex items-baseline justify-between text-[11px] mb-1 gap-2">
                      <span className="text-slate-400 font-mono">{left > 0 ? `${formatCrypto(left, r.currency)} left` : `min ${min} ${cfg.symbol}`}</span>
                      <span className="text-white font-semibold">{pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div className={`h-full rounded-full ${left <= 0 ? 'bg-green-400' : 'bg-gradient-to-r from-sky-500 to-cyan-300'}`} style={{ width: `${pct}%` }} />
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    {left <= 0
                      ? <span className="inline-flex items-center gap-1 text-sm font-semibold text-green-400"><Check className="h-4 w-4" />Ready</span>
                      : days != null
                        ? <div title={`around ${new Date(Date.now() + days * 86400000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}>
                            <p className="text-sm font-mono text-slate-200">{formatEta(days)}</p>
                            <p className="text-xs text-slate-500">{etaDate(days)}</p>
                          </div>
                        : <span className="text-sm text-slate-600">—</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
