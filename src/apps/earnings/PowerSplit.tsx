import { useMemo } from 'react'
import { Shuffle, Trophy, Eraser, AlertTriangle } from 'lucide-react'
import type { CurrencyKey } from '../../types'

/** One coin as computed at 100% of the player's power. */
export interface SplitCoin {
  currency: CurrencyKey
  symbol: string
  label: string
  icon: string
  inGame: boolean
  perDay: number            // coins per day with ALL power on this coin
  usdPerDay: number | null  // null for in-game coins (no market price)
}

export type PowerSplitValue = Partial<Record<CurrencyKey, number>> // percent per coin

const fmtCoins = (n: number) => (n === 0 ? '0' : n >= 100 ? n.toFixed(2) : n >= 1 ? n.toFixed(4) : n.toPrecision(4))
const fmtUsd = (n: number) => `$${n >= 100 ? n.toFixed(2) : n.toFixed(n >= 1 ? 2 : 4)}`

/** Earnings scale with power, so a coin's share of the day = its % of the 100% figure. */
export function splitTotals(coins: SplitCoin[], split: PowerSplitValue) {
  let pct = 0, usd = 0
  const lines = coins
    .filter(c => (split[c.currency] ?? 0) > 0)
    .map(c => {
      const p = split[c.currency] ?? 0
      pct += p
      const perDay = c.perDay * p / 100
      const usdDay = c.usdPerDay == null ? null : c.usdPerDay * p / 100
      if (usdDay != null) usd += usdDay
      return { ...c, pct: p, perDaySplit: perDay, usdSplit: usdDay }
    })
  return { pct, usd, lines }
}

export function PowerSplit({ coins, split, onChange, powerLabel }: {
  coins: SplitCoin[]
  split: PowerSplitValue
  onChange: (next: PowerSplitValue) => void
  powerLabel: string
}) {
  const totals = useMemo(() => splitTotals(coins, split), [coins, split])
  const bestUsd = useMemo(() => [...coins].filter(c => c.usdPerDay != null).sort((a, b) => (b.usdPerDay ?? 0) - (a.usdPerDay ?? 0))[0], [coins])
  const setPct = (c: CurrencyKey, v: number) => {
    const next = { ...split, [c]: Math.max(0, Math.min(100, Math.round(v * 10) / 10)) }
    if (!next[c]) delete next[c]
    onChange(next)
  }
  const even = () => {
    const picked = coins.filter(c => (split[c.currency] ?? 0) > 0)
    const list = picked.length ? picked : coins.filter(c => !c.inGame)
    const each = Math.floor((100 / list.length) * 10) / 10
    onChange(Object.fromEntries(list.map(c => [c.currency, each])))
  }
  const over = totals.pct > 100.05

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-slate-400 mr-auto">
          Give each coin a share of your <b className="text-slate-200">{powerLabel}</b>. Mining is proportional, so each coin earns its share of its 100% figure.
        </p>
        <button type="button" onClick={even} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:border-purple-400 hover:text-white">
          <Shuffle className="h-3.5 w-3.5" />Even split
        </button>
        {bestUsd && (
          <button type="button" onClick={() => onChange({ [bestUsd.currency]: 100 })} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:border-purple-400 hover:text-white">
            <Trophy className="h-3.5 w-3.5" />All on best $ ({bestUsd.symbol})
          </button>
        )}
        <button type="button" onClick={() => onChange({})} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:border-red-400 hover:text-white">
          <Eraser className="h-3.5 w-3.5" />Clear
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
        {coins.map(c => {
          const p = split[c.currency] ?? 0
          return (
            <div key={c.currency} className={`rounded-xl border px-3 py-2 ${p > 0 ? 'border-purple-500/50 bg-purple-500/10' : 'border-slate-700/60 bg-slate-900/30'}`}>
              <div className="flex items-center gap-2">
                <img src={c.icon} alt="" className="h-5 w-5" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                <span className="text-sm font-semibold text-white">{c.symbol}</span>
                {c.inGame && <span className="text-[9px] px-1 rounded bg-purple-500/20 text-purple-300">In-game</span>}
                <div className="ml-auto flex items-center gap-1">
                  <input
                    type="number" min={0} max={100} step="any" value={p || ''} placeholder="0"
                    onChange={e => setPct(c.currency, parseFloat(e.target.value) || 0)}
                    aria-label={`${c.symbol} percent of power`}
                    className="w-16 bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white text-right px-2 py-1 focus:outline-none focus:border-purple-500"
                  />
                  <span className="text-xs text-slate-400">%</span>
                </div>
              </div>
              <input
                type="range" min={0} max={100} step={1} value={p}
                onChange={e => setPct(c.currency, Number(e.target.value))}
                aria-label={`${c.symbol} percent slider`}
                className="w-full mt-1.5 accent-purple-500"
              />
              <p className="text-[11px] text-slate-400 font-mono">
                {p > 0
                  ? <>{fmtCoins(c.perDay * p / 100)} {c.symbol}/day{c.usdPerDay != null && <span className="text-green-400"> · {fmtUsd(c.usdPerDay * p / 100)}</span>}</>
                  : <span className="text-slate-600">100% → {fmtCoins(c.perDay)}/day{c.usdPerDay != null ? ` · ${fmtUsd(c.usdPerDay)}` : ''}</span>}
              </p>
            </div>
          )
        })}
      </div>

      <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border px-4 py-3 ${over ? 'border-red-500/50 bg-red-500/10' : 'border-green-600/40 bg-green-900/15'}`}>
        <span className="text-sm text-slate-200">Power used: <b className={over ? 'text-red-300' : 'text-white'}>{totals.pct.toFixed(1)}%</b></span>
        <span className="text-sm text-slate-200">Market coins: <b className="text-green-400">{fmtUsd(totals.usd)}/day</b> · {fmtUsd(totals.usd * 30)}/month</span>
        {bestUsd && totals.pct > 0 && (
          <span className="text-xs text-slate-400">vs all on {bestUsd.symbol}: {fmtUsd(bestUsd.usdPerDay ?? 0)}/day</span>
        )}
        {over && <span className="flex items-center gap-1 text-xs text-red-300"><AlertTriangle className="h-3.5 w-3.5" />More than 100% of your power</span>}
      </div>
    </div>
  )
}
