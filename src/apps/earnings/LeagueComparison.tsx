import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, RotateCcw } from 'lucide-react'
import { CURRENCY_CONFIG } from '../../constants'
import { fetchRcLeague, type RcLeagueStats } from '../../lib/rcLeague'
import { formatCrypto, formatUSD, RC } from '../../lib/utils'
import { leagueImageUrl, type LeagueCatalogEntry } from '../../lib/leagues'
import type { BlockRewardRow, BlockTimeRow, CurrencyKey } from '../../types'

/**
 * League comparison: the player's league and every league above it, each with what a day would earn there in the best
 * coin that can be withdrawn, the best one that can't be withdrawn yet (not the in-game coins), and the coins they mine
 * now (picked here). Each league is worked out at its own power: by default the most a player can have there (the
 * next league's minimum), and it can be typed per league, since a player ranking up won't have the same miners.
 * A mined coin that's already one of the two best shows the next best withdrawable coin instead (it would only repeat).
 */
const LS_MINING = 'rollertoolkit_placement_mining'
const LS_POWERS = 'rollertoolkit_compare_powers'
const LS_LEAGUE = 'rollertoolkit_rc_league:'
const FRESH_MS = 10 * 60 * 1000
const COINS = (Object.keys(CURRENCY_CONFIG) as CurrencyKey[]).filter(c => !CURRENCY_CONFIG[c].inGame)
const MAX_MINING = 3
const LS_PERIOD = 'rollertoolkit_compare_period'
const PERIODS: [string, string, number][] = [['day', 'Daily', 1], ['week', 'Weekly', 7], ['month', 'Monthly', 30], ['year', 'Yearly', 365]]
const UNITS: [string, number][] = [['Gh/s', 1], ['Th/s', 1e3], ['Ph/s', 1e6], ['Eh/s', 1e9], ['Zh/s', 1e12], ['Yh/s', 1e15]]
/** a power in the unit that reads best (12.5 Eh/s) */
const inUnit = (gh: number): { value: string; unit: string } => {
  const [unit, mult] = [...UNITS].reverse().find(([, m]) => gh >= m) ?? UNITS[0]
  return { value: String(Math.round((gh / mult) * 1000) / 1000), unit }
}

/** a league's stats: the copy kept in this browser while it's fresh, else from RollerCoin; when RollerCoin can't be
 *  reached (maintenance), the last copy kept, however old */
async function leagueStats(league: string): Promise<RcLeagueStats> {
  let kept: RcLeagueStats | null = null
  try {
    kept = JSON.parse(localStorage.getItem(LS_LEAGUE + league) || 'null') as RcLeagueStats | null
    if (kept?.currencies && Date.now() - new Date(kept.fetchedAt).getTime() < FRESH_MS) return kept
  } catch { /* fetch it */ }
  try {
    return await fetchRcLeague(league)
  } catch (e) {
    if (kept?.currencies) return { ...kept, cached: true }
    throw e
  }
}

interface Earn { coin: CurrencyKey; perDay: number; usd: number }

export function LeagueComparison({ leagues, current, powerGh, prices, rewards, times, minWithdrawals, onPick }: {
  /** every league, any order */
  leagues: LeagueCatalogEntry[]
  /** the player's league */
  current: string
  /** the player's power now (already part of their own league's network) */
  powerGh: number
  prices: Record<string, number>
  rewards: BlockRewardRow[]
  times: BlockTimeRow[]
  /** a coin's minimum withdrawal; null = it can't be withdrawn yet */
  minWithdrawals: Partial<Record<CurrencyKey, number | null>>
  onPick?: (league: string) => void
}) {
  // the box's width (a callback ref: the box can appear after the leagues load)
  const [boxW, setBoxW] = useState(0)
  const boxObs = useRef<ResizeObserver | null>(null)
  const boxRef = useCallback((el: HTMLDivElement | null) => {
    boxObs.current?.disconnect()
    if (!el) return
    boxObs.current = new ResizeObserver(() => setBoxW(el.clientWidth))
    boxObs.current.observe(el); setBoxW(el.clientWidth)
  }, [])
  const ordered = useMemo(() => [...leagues].sort((a, b) => a.sort_order - b.sort_order), [leagues])
  const from = ordered.findIndex(l => l.name.toUpperCase() === current.toUpperCase())
  const shown = from < 0 ? [] : ordered.slice(from)
  /** the most power a player can have in a league: the next league's minimum (the top league has none: its minimum) */
  const maxOf = (l: LeagueCatalogEntry) => {
    const next = ordered[ordered.indexOf(l) + 1]
    return next ? next.min_power_gh : l.min_power_gh
  }

  // a power typed for a league (else its maximum)
  const [powers, setPowers] = useState<Record<string, { value: string; unit: string }>>(() => {
    try { return JSON.parse(localStorage.getItem(LS_POWERS) || '{}') } catch { return {} }
  })
  const setPower = (league: string, v: { value: string; unit: string } | null) => setPowers(prev => {
    const next = { ...prev }
    if (v) next[league] = v; else delete next[league]
    try { localStorage.setItem(LS_POWERS, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const powerFor = (l: LeagueCatalogEntry) => {
    const typed = powers[l.name]
    if (!typed) return maxOf(l)
    return (Number(typed.value.replace(/,/g, '')) || 0) * (UNITS.find(u => u[0] === typed.unit)?.[1] ?? 1)
  }

  // how long the earnings are shown for (the best coins are the same whichever)
  const [period, setPeriodState] = useState<string>(() => { try { return localStorage.getItem(LS_PERIOD) || 'day' } catch { return 'day' } })
  const setPeriod = (p: string) => { setPeriodState(p); try { localStorage.setItem(LS_PERIOD, p) } catch { /* ignore */ } }
  const [, periodLabel, days] = PERIODS.find(p => p[0] === period) ?? PERIODS[0]

  const [mining, setMiningState] = useState<CurrencyKey[]>(() => {
    try { return (JSON.parse(localStorage.getItem(LS_MINING) || '[]') as CurrencyKey[]).filter(c => COINS.includes(c)).slice(0, MAX_MINING) } catch { return [] }
  })
  const toggleMining = (c: CurrencyKey) => setMiningState(prev => {
    const next = prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c].slice(-MAX_MINING)
    try { localStorage.setItem(LS_MINING, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })

  // every shown league's stats, a few at a time
  const [stats, setStats] = useState<Record<string, RcLeagueStats | 'error'>>({})
  const key = shown.map(l => l.name).join('|')
  useEffect(() => {
    let alive = true
    const queue = shown.map(l => l.name).filter(n => !stats[n] || stats[n] === 'error')
    const worker = async () => {
      while (alive && queue.length) {
        const name = queue.shift()!
        try { const s = await leagueStats(name); if (alive) setStats(p => ({ ...p, [name]: s })) } catch { if (alive) setStats(p => ({ ...p, [name]: 'error' })) }
      }
    }
    Promise.all([worker(), worker(), worker()])
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  /** what a day would earn in each coin there, at that league's power */
  const earningsIn = (l: LeagueCatalogEntry, s: RcLeagueStats): Earn[] => {
    const own = l.name.toUpperCase() === current.toUpperCase()
    const myPower = powerFor(l)
    const rewardRow = rewards.find(r => r.league.toUpperCase() === l.name.toUpperCase()) as unknown as Record<string, number | null> | undefined
    const timeRow = times.find(t => t.league.toUpperCase() === l.name.toUpperCase()) as unknown as Record<string, number | null> | undefined
    const out: Earn[] = []
    for (const coin of COINS) {
      const c = s.currencies[coin]
      if (!c) continue
      const reward = c.perBlock ?? rewardRow?.[coin] ?? null
      const blockTime = c.blockTimeSec ?? timeRow?.[coin] ?? null
      if (!reward || !blockTime || myPower <= 0) continue
      // the network without the player (in their own league their power is already in it), plus this power
      const net = Math.max(0, c.networkPowerGh - (own ? powerGh : 0)) + myPower
      const perDay = (myPower / net) * reward * (86400 / blockTime)
      out.push({ coin, perDay, usd: perDay * (prices[coin] ?? 0) })
    }
    return out.sort((a, b) => b.usd - a.usd)
  }

  if (!shown.length) return <p className="px-4 py-6 text-sm text-slate-400">Pick your league above to compare it with the leagues above it.</p>

  const cell = (e: Earn | undefined, tag?: string) => e ? (
    <div className="flex items-center justify-end gap-2.5" title={`${CURRENCY_CONFIG[e.coin].label}, ${periodLabel.toLowerCase()}${tag ? ` (${tag})` : ''}`}>
      {/* "next best": a small tag before the numbers, so the amounts and $ values still line up on the right */}
      {tag && <span className="rounded-md border border-slate-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400">{tag}</span>}
      {/* the coin amount, and under it what it's worth; the coin's icon on the right, at the column's edge */}
      <span className="text-right leading-tight">
        <span className="block whitespace-nowrap font-mono text-sm text-slate-100">{formatCrypto(e.perDay * days, e.coin)}</span>
        <span className="block text-sm font-semibold tabular-nums text-green-400">{formatUSD(e.usd * days)}</span>
      </span>
      <img src={RC.currencyIcon(e.coin)} alt={CURRENCY_CONFIG[e.coin].symbol} className="h-6 w-6 shrink-0" onError={ev => { ev.currentTarget.style.display = 'none' }} />
    </div>
  ) : <span className="block text-right text-slate-600">—</span>

  // the coins: the ones you mine first; on a narrow box one row that scrolls sideways (with a fade at its edge)
  const coinOrder = [...COINS].sort((a, b) => (mining.includes(b) ? 1 : 0) - (mining.includes(a) ? 1 : 0))
  const coinBtn = (c: CurrencyKey) => (
    <button key={c} type="button" onClick={() => toggleMining(c)} aria-pressed={mining.includes(c)}
      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${mining.includes(c) ? 'border-purple-400/60 bg-purple-500/25 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
      <img src={RC.currencyIcon(c)} alt="" className="h-3.5 w-3.5" onError={ev => { ev.currentTarget.style.display = 'none' }} />{CURRENCY_CONFIG[c].symbol}
    </button>
  )

  return (
    <div ref={boxRef} className="space-y-3 p-3">
      {/* the coins they mine now, and how long the earnings are for */}
      {boxW > 0 && boxW < 560 ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <span className="shrink-0 text-xs font-semibold text-slate-400">Mining now</span>
            <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_85%,transparent)]">
              {coinOrder.map(coinBtn)}
            </div>
          </div>
          <div className="flex justify-end">
            <div className="flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
              {PERIODS.map(([p, label]) => (
                <button key={p} type="button" onClick={() => setPeriod(p)} aria-pressed={period === p}
                  className={`px-3 py-1.5 ${period === p ? 'bg-purple-500 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>{label}</button>
              ))}
            </div>
          </div>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="order-last ml-auto flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
          {PERIODS.map(([p, label]) => (
            <button key={p} type="button" onClick={() => setPeriod(p)} aria-pressed={period === p}
              className={`px-3 py-1.5 ${period === p ? 'bg-purple-500 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>{label}</button>
          ))}
        </div>
        <span className="mr-1 text-xs font-semibold text-slate-400">Mining now</span>
        {COINS.map(c => (
          <button key={c} type="button" onClick={() => toggleMining(c)} aria-pressed={mining.includes(c)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition ${mining.includes(c) ? 'border-purple-400/60 bg-purple-500/25 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
            <img src={RC.currencyIcon(c)} alt="" className="h-3.5 w-3.5" onError={ev => { ev.currentTarget.style.display = 'none' }} />{CURRENCY_CONFIG[c].symbol}
          </button>
        ))}
      </div>
      )}

      <div className="overflow-x-auto">
        {/* as wide as it needs (not stretched across a wide window), so each row reads in one glance */}
        <table className="mx-auto w-auto text-sm">
          <thead>
            <tr className="border-b border-slate-700/50 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <th className="px-5 py-2 text-left">League</th>
              <th className="px-5 py-2 text-left" title="The power each league is worked out at: the most a player can have there, unless you type one">Power</th>
              <th className="px-5 py-2 text-right" title="The coin that can be withdrawn that pays the most there">Best withdrawable</th>
              <th className="px-5 py-2 text-right" title="The coin that can't be withdrawn yet that pays the most there (in-game coins aren't counted)">Best not withdrawable</th>
              {mining.map(c => <th key={c} className="px-3 py-2 text-right">Mining {CURRENCY_CONFIG[c].symbol}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map(l => {
              const s = stats[l.name]
              const isCurrent = l.name.toUpperCase() === current.toUpperCase()
              const img = leagueImageUrl(l.id)
              const all = s && s !== 'error' ? earningsIn(l, s) : []
              const withdrawable = all.filter(e => minWithdrawals[e.coin] != null)
              const bestW = withdrawable[0]
              const bestNotYet = all.find(e => minWithdrawals[e.coin] === null)
              // a mined coin that's already one of the two best would only repeat: the next best withdrawable coin
              // (not one shown already, nor mined) shows in its column instead
              const taken = new Set<CurrencyKey>([bestW?.coin, bestNotYet?.coin, ...mining].filter(Boolean) as CurrencyKey[])
              const alternatives = withdrawable.filter(e => !taken.has(e.coin))
              let alt = 0
              const typed = powers[l.name]
              const shownPower = typed ?? inUnit(maxOf(l))
              const top = !ordered[ordered.indexOf(l) + 1]
              return (
                <tr key={l.id} className={`border-b border-slate-700/30 last:border-0 ${isCurrent ? 'bg-purple-500/15' : 'hover:bg-slate-800/30'}`}>
                  <td className="px-5 py-2.5">
                    <button type="button" onClick={() => onPick?.(l.name)} title="Open this league in the earnings table" className="flex items-center gap-2.5 whitespace-nowrap text-left">
                      {img ? <img src={img} alt="" className="h-9 w-9 shrink-0 object-contain" referrerPolicy="no-referrer" /> : <span className="h-9 w-9 shrink-0" />}
                      <span className="font-display text-sm font-semibold tracking-wide text-white">{l.name}</span>
                    </button>
                  </td>
                  {/* the power for this league: its maximum, or typed */}
                  <td className="px-5 py-2.5">
                    <span className="flex items-center gap-1">
                      <input value={shownPower.value} inputMode="decimal" aria-label={`Power in ${l.name}`}
                        onChange={e => setPower(l.name, { value: e.target.value, unit: shownPower.unit })}
                        className={`w-28 rounded-md border bg-tint-0f0b17 px-2.5 py-1.5 text-sm tabular-nums focus:border-purple-500 focus:outline-none ${typed ? 'border-purple-400/60 text-white' : 'border-slate-700 text-slate-300'}`} />
                      <select value={shownPower.unit} onChange={e => setPower(l.name, { value: shownPower.value, unit: e.target.value })} aria-label="Unit"
                        className="rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 py-1.5 text-sm text-slate-300 focus:border-purple-500 focus:outline-none">
                        {UNITS.map(([u]) => <option key={u} value={u}>{u}</option>)}
                      </select>
                      {typed
                        ? <button type="button" onClick={() => setPower(l.name, null)} title="Back to this league's maximum" className="rounded p-1 text-slate-500 hover:text-purple-300"><RotateCcw className="h-3 w-3" /></button>
                        : <span className="text-[10px] text-slate-500" title={top ? 'The top league has no maximum: its minimum' : "The most a player can have here (the next league's minimum)"}>{top ? 'min' : 'max'}</span>}
                    </span>
                  </td>
                  {!s ? (
                    <td colSpan={2 + mining.length} className="px-5 py-2.5"><Loader2 className="ml-auto h-4 w-4 animate-spin text-slate-500" /></td>
                  ) : s === 'error' ? (
                    <td colSpan={2 + mining.length} className="px-5 py-2.5 text-right text-xs text-slate-500">Couldn't get this league's stats</td>
                  ) : (
                    <>
                      <td className="px-5 py-2.5">{cell(bestW)}</td>
                      <td className="px-5 py-2.5">{cell(bestNotYet)}</td>
                      {mining.map(c => {
                        const repeats = c === bestW?.coin || c === bestNotYet?.coin
                        return <td key={c} className="px-3 py-2">{repeats ? cell(alternatives[alt++], 'next best') : cell(all.find(e => e.coin === c))}</td>
                      })}
                    </>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
