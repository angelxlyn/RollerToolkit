import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { CURRENCY_CONFIG } from '../../constants'
import { formatCrypto, RC } from '../../lib/utils'
import { useMoney, Money } from '../../lib/fiat'
import { formatEta, etaDate } from '../../lib/eta'
import type { CurrencyKey } from '../../types'
import { LS_BALANCES, type Saved, read, num, CHANGED, balanceNow, setOwner, sameAccount, accountLabel, type Account } from './balances'

/**
 * Withdrawal timer: type your balance for a coin and see how long until it reaches the minimum
 * withdrawal at these earnings. The balance keeps growing from when it was typed (like the Goal widget),
 * and is kept in this browser. When the earnings change (new league stats, another league or power), what was earned
 * so far is added to the balance at the old rate, so past time always counts at the rate it really had.
 */

const LS_TARGETS = 'rollertoolkit_goal_targets'         // Goal tab: { [coin]: "0.05" }
const LS_TARGET_USD = 'rollertoolkit_goal_targets_usd'  // Goal tab: the coins whose target is typed in USD: { [coin]: true }

/** a coin amount without the zeros that add nothing (5.0000 → 5, 0.014000 → 0.014) */
const amount = (v: number, coin: string) => { const t = formatCrypto(v, coin); return t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t }

export interface TimerRow { currency: CurrencyKey; perDay: number; minWithdraw: number | null }

/**
 * mode 'withdraw': how long until each coin reaches its minimum withdrawal.
 * mode 'goal': the same, but up to a target you type per coin, in the coin or in USD (worked out at today's price);
 * the balances are shared.
 */
export function WithdrawalTimer({ rows, prices, mode = 'withdraw', realRates = null, owner = null, fetched = null }: {
  rows: TimerRow[]; prices: Record<string, number>; mode?: 'withdraw' | 'goal'
  /** whose account the balances are, and the username fetched now */
  owner?: Account | null; fetched?: Account | null
  /** your real earnings per day (fetched league and power, no power split); null while trying something else */
  realRates?: Partial<Record<CurrencyKey, number>> | null
}) {
  const money = useMoney()   // amounts in the player's chosen currency
  const goal = mode === 'goal'
  const [saved, setSaved] = useState<Saved>(read)
  useEffect(() => { const f = () => setSaved(read()); window.addEventListener(CHANGED, f); return () => window.removeEventListener(CHANGED, f) }, [])
  const [targets, setTargets] = useState<Record<string, string>>(() => { try { return JSON.parse(localStorage.getItem(LS_TARGETS) || '{}') } catch { return {} } })
  const setTarget = (coin: string, v: string) => setTargets(prev => {
    const next = { ...prev }
    if (v.trim()) next[coin] = v; else delete next[coin]
    try { localStorage.setItem(LS_TARGETS, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const [inUsd, setInUsd] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(LS_TARGET_USD) || '{}') } catch { return {} } })
  const setTargetUnit = (coin: string, usd: boolean) => setInUsd(prev => {
    const next = { ...prev }
    if (usd) next[coin] = true; else delete next[coin]
    try { localStorage.setItem(LS_TARGET_USD, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const [editing, setEditing] = useState<{ coin: string; text: string } | null>(null)
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 30_000); return () => clearInterval(t) }, [])   // balances grow, timers count down

  const setBalance = (coin: string, v: string) => setSaved(prev => {
    const next = { ...prev }
    // the rate it grows at from now: your real earnings (none while testing or earning nothing: the next real ones set it)
    const rate = realRates?.[coin as CurrencyKey] || undefined
    if (v.trim()) next[coin] = { v, at: Date.now(), rate }; else delete next[coin]
    if (v.trim() && !owner && fetched) setOwner(fetched)   // the account fetched now is yours
    try { localStorage.setItem(LS_BALANCES, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  // a goal can be set for every coin of the league (even with no power yet); the withdrawal timer only for coins with a minimum
  // the withdrawal timer: the coin that can be withdrawn soonest first (ready ones first, then by time left; coins
  // earning nothing last)
  const daysLeft = (r: TimerRow) => {
    const have = balanceNow(saved[r.currency], realRates?.[r.currency] ?? r.perDay)
    const left = Math.max(0, (r.minWithdraw ?? 0) - have)
    return left <= 0 ? 0 : r.perDay > 0 ? left / r.perDay : Infinity
  }
  const list = goal ? rows : rows.filter(r => r.minWithdraw != null).sort((a, b) => daysLeft(a) - daysLeft(b))

  const inputCls = 'w-full h-10 bg-tint-0f0b17 border border-slate-700 rounded-lg px-2.5 text-sm font-mono text-slate-100 focus:outline-none placeholder:text-slate-600'

  const anyBalance = Object.values(saved).some(x => num(x.v) > 0)
  return (
    // a tab of the Earnings Calculator's results card: whose earnings the balances follow, then one card per coin
    <div>
    {anyBalance && (
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 sm:px-4 pt-3 text-xs text-slate-400">
        {owner
          ? <span>Balances grow with <b className="text-slate-200">{accountLabel(owner)}</b>&apos;s earnings (their own league and power).</span>
          : <span>Balances will grow with the next username you fetch.</span>}
        {/* another account fetched now: make it yours (e.g. you play on a new one) */}
        {fetched && !sameAccount(fetched, owner) && (
          <button type="button" onClick={() => setOwner(fetched)} className="font-semibold text-purple-300 hover:text-white">Use {accountLabel(fetched)} instead</button>
        )}
      </p>
    )}
    <div className="grid gap-4 p-3 sm:p-4 grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
      {list.map(r => {
        const cfg = CURRENCY_CONFIG[r.currency]
        const s = saved[r.currency]
        const typed = s ? num(s.v) : 0
        // balance now = what was saved + earnings since then (at the rate since then)
        const have = balanceNow(s, realRates?.[r.currency] ?? r.perDay)
        const price = cfg.inGame ? 0 : prices[r.currency] ?? 0
        // a target in USD counts in coins at today's price (in-game coins have no price: always in coins)
        const usdTarget = goal && !!inUsd[r.currency] && !cfg.inGame
        const typedTarget = goal ? num(targets[r.currency] ?? '') : 0
        const target = usdTarget ? (price > 0 ? typedTarget / price : 0) : typedTarget
        const min = goal ? target : r.minWithdraw!
        const left = Math.max(0, min - have)
        const pct = min > 0 ? Math.min(100, (have / min) * 100) : 0
        const days = left > 0 && r.perDay > 0 ? left / r.perDay : null
        const shown = editing?.coin === r.currency ? editing.text : s ? (have > typed ? formatCrypto(have, r.currency) : s.v) : ''
        return (
          <div key={r.currency} className={`rounded-xl border p-4 flex flex-col gap-3 ${left <= 0 && min > 0 ? 'border-green-500/40 bg-green-500/5' : 'border-slate-700/60 bg-slate-800/30'}`}>
            {/* coin + time left */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <img src={RC.currencyIcon(r.currency)} alt="" className="h-7 w-7" onError={e => { e.currentTarget.style.display = 'none' }} />
                <span className="text-base font-semibold text-white" title={cfg.label}>{cfg.symbol}</span>
              </div>
              <div className="text-right leading-tight">
                {goal && !min
                  ? null
                  : left <= 0
                  ? <span className="inline-flex items-center gap-1 text-sm font-semibold text-green-400"><Check className="h-4 w-4" />{goal ? 'Reached' : 'Ready'}</span>
                  : days != null
                    ? <div title={`around ${new Date(Date.now() + days * 86400000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`}>
                        <p className="text-sm font-mono font-semibold text-slate-100">{formatEta(days)}</p>
                        <p className="text-[10px] text-slate-500">{etaDate(days)}</p>
                      </div>
                    : <span className="text-sm text-slate-600">—</span>}
              </div>
            </div>

            {/* balance (and target) */}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[10px] uppercase tracking-wide text-slate-500">Balance</span>
                <input value={shown} inputMode="decimal" placeholder="0"
                  title={have > typed ? 'Your balance with your earnings since you typed it' : undefined}
                  onFocus={() => setEditing({ coin: r.currency, text: shown })} onBlur={() => setEditing(null)}
                  onChange={e => { setEditing({ coin: r.currency, text: e.target.value }); setBalance(r.currency, e.target.value) }}
                  className={`${inputCls} focus:border-sky-500`} />
                {have > 0 && price > 0 && <span className="block text-[10px] text-slate-500 mt-0.5">≈ <Money usd={have * price} /></span>}
              </label>
              {/* the withdrawal timer: the coin's minimum withdrawal beside the balance */}
              {!goal && (
                <div className="order-first">
                  <span className="text-[10px] uppercase tracking-wide text-slate-500">Minimum</span>
                  <div className="flex h-10 items-center rounded-lg border border-slate-800 bg-tint-0f0b17/60 px-2.5 font-mono text-sm text-slate-300">{min}</div>
                  {price > 0 && <span className="block text-[10px] text-slate-500 mt-0.5">≈ <Money usd={min * price} /></span>}
                </div>
              )}
              {goal && (
                <label className="block">
                  <span className="text-[10px] uppercase tracking-wide text-slate-500">Target</span>
                  {/* the unit sits inside the box: tap it to type the target in the coin or in USD */}
                  <span className="relative block">
                    <input value={targets[r.currency] ?? ''} inputMode="decimal" placeholder="0" aria-label={`${cfg.symbol} target${usdTarget ? ' in USD' : ''}`}
                      onChange={e => setTarget(r.currency, e.target.value)}
                      className={`${inputCls} focus:border-fuchsia-400 ${cfg.inGame ? '' : 'pr-12'}`} />
                    {!cfg.inGame && (
                      <button type="button" onClick={e => { e.preventDefault(); setTargetUnit(r.currency, !usdTarget) }}
                        title={usdTarget ? `Type the target in ${cfg.symbol}` : 'Type the target in USD'}
                        className="absolute inset-y-1 right-1 rounded-md bg-slate-700/60 px-1.5 text-[10px] font-semibold text-slate-200 hover:bg-fuchsia-500/60 hover:text-white">
                        {usdTarget ? 'USD' : cfg.symbol}
                      </button>
                    )}
                  </span>
                  {target > 0 && price > 0 && <span className="block text-[10px] text-slate-500 mt-0.5">≈ {usdTarget ? `${formatCrypto(target, r.currency)} ${cfg.symbol}` : money(target * price).text}</span>}
                </label>
              )}
            </div>

            {/* progress */}
            <div className="mt-auto">
              <div className="flex items-baseline justify-between text-[11px] mb-1 gap-2">
                <span className="text-slate-400 font-mono truncate">{goal && !min ? '' : left > 0 ? `${amount(left, r.currency)} left` : `${goal ? 'target' : 'min'} ${goal ? formatCrypto(min, r.currency) : min} ${cfg.symbol}${price > 0 ? ` · ≈ ${money(min * price).text}` : ''}`}</span>
                <span className="text-white font-semibold">{pct.toFixed(pct >= 10 || pct === 0 ? 0 : 1)}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div className={`h-full rounded-full ${left <= 0 ? 'bg-green-400' : 'bg-gradient-to-r from-sky-500 to-cyan-300'}`} style={{ width: `${pct}%` }} />
              </div>
            </div>
          </div>
        )
      })}
    </div>
    </div>
  )
}
