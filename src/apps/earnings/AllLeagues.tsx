import { CURRENCY_CONFIG } from '../../constants'
import { coinsStartingWith } from '../../constants/currencies'
import { RC, subZeros } from '../../lib/utils'
import { Money } from '../../lib/fiat'
import { leagueImageUrl } from '../../lib/leagues'
import type { BlockRewardRow, CurrencyKey } from '../../types'

/**
 * Every league's block reward for each coin, with what it's worth in USD, and the block's total value.
 * A tab of the Earnings Calculator (from the saved block settings, so it doesn't depend on whose power is typed).
 */
// BTC and ETH first, then every other coin (the one coin list, so a new coin shows here too)
const amount = (v: number) => subZeros(v.toLocaleString('en-US', { maximumSignificantDigits: 6 }))

export function AllLeagues({ rewards, prices, leagueIds, current, onPick }: {
  rewards: BlockRewardRow[]
  prices: Record<string, number>
  /** league name (upper case) → its id, for the badge picture */
  leagueIds: Map<string, string | undefined>
  /** the league picked in the calculator: highlighted */
  current: string
  onPick?: (league: string) => void
}) {
  const coins = coinsStartingWith(['btc', 'eth']).filter(c => rewards.some(r => Number((r as unknown as Record<string, unknown>)[c]) > 0))
  const rowsOf = [...rewards].sort((a, b) => a.league_order - b.league_order)
  const valueOf = (c: CurrencyKey, v: number) => (prices[c] ?? 0) * v
  if (!rowsOf.length) return <p className="px-4 py-6 text-sm text-slate-400">No block rewards saved yet.</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-700/50 text-xs font-semibold uppercase tracking-wide text-slate-400">
            <th className="sticky left-0 z-10 bg-tint-1a1328 px-4 py-2.5 text-left">League</th>
            <th className="px-3 py-2.5 text-right whitespace-nowrap" title="What one block of every coin is worth">Block value</th>
            {coins.map(c => (
              <th key={c} className="px-3 py-2.5 text-right">
                <span className="inline-flex items-center gap-1.5">
                  <img src={RC.currencyIcon(c)} alt="" className="h-4 w-4" onError={e => { e.currentTarget.style.display = 'none' }} />{CURRENCY_CONFIG[c].symbol}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowsOf.map(r => {
            const row = r as unknown as Record<string, number | null>
            const total = coins.reduce((s, c) => s + valueOf(c, Number(row[c] ?? 0)), 0)
            const on = r.league.toUpperCase() === current.toUpperCase()
            const img = leagueImageUrl(leagueIds.get(r.league.toUpperCase()))
            return (
              <tr key={r.id} onClick={() => onPick?.(r.league)}
                className={`border-b border-slate-700/30 last:border-0 ${onPick ? 'cursor-pointer' : ''} ${on ? 'bg-purple-500/15' : 'hover:bg-slate-800/30'}`}>
                <td className={`sticky left-0 z-10 px-4 py-2 ${on ? 'bg-tint-241a3d' : 'bg-tint-1a1328'}`}>
                  <span className="flex items-center gap-2 whitespace-nowrap">
                    {img && <img src={img} alt="" className="h-7 w-7 object-contain" referrerPolicy="no-referrer" />}
                    <span className="font-display text-xs font-semibold tracking-wide text-white">{r.league}</span>
                  </span>
                </td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-green-400 whitespace-nowrap">{total > 0 ? <Money usd={total} /> : '—'}</td>
                {coins.map(c => {
                  const v = Number(row[c] ?? 0)
                  const usd = valueOf(c, v)
                  return (
                    <td key={c} className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                      {v > 0 ? (
                        <>
                          <span className="block font-mono text-slate-100">{amount(v)}</span>
                          {usd > 0 && <Money usd={usd} className="block text-[11px] text-green-400/80" />}
                        </>
                      ) : <span className="text-slate-600">—</span>}
                    </td>
                  )
                })}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="px-4 py-2 text-[11px] text-slate-500">Each league's reward per block, from the saved block settings. Click a league to see your earnings there.</p>
    </div>
  )
}
