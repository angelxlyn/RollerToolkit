import { useEffect, useMemo, useRef, useState } from 'react'
import { Target, X, Pin, PinOff } from 'lucide-react'
import { useWidgetDrag } from './useWidgetDrag'
import { usePrices } from '../hooks/usePrices'
import { CURRENCY_CONFIG } from '../constants'
import { formatCrypto, formatUSD, RC } from '../lib/utils'
import { formatEta, etaDate, readEarningsDaily, EARNINGS_DAILY_EVENT, type EarningsDaily } from '../lib/eta'
import { CoinSelect } from '../apps/earnings/PowerSplitMenu'
import type { CurrencyKey } from '../types'

// optional icon: src/assets/desktop-icons/goal.png (or .webp/.svg); falls back to a drawn icon
const goalIcon = Object.values(import.meta.glob('../assets/desktop-icons/goal.{png,webp,svg,gif}', { eager: true, import: 'default' }))[0] as string | undefined

const LS_STATE = 'roller_toolkit_goal'
const ICON = 56, BTN_W = 92, BTN_H = 92, CARD_W = 272, CARD_H = 320
const BAR_W = 560, BAR_H = 128  // pinned: a wide card, controls on top, progress below
const COINS: CurrencyKey[] = ['btc', 'eth', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'trx', 'sol', 'algo', 'usdt', 'rlt', 'rst', 'hmt']

// haveAt / haveCoin: when and for which coin "I have" was last typed, so the balance can grow until
// it's typed again. rate / rateSource: the coin's daily earnings locked in at that moment (and whose
// they were), so looking up someone else in the Earnings Calculator later doesn't change your goal.
interface GoalState {
  coin: CurrencyKey; mode: 'coin' | 'usd'; goal: string; have: string
  haveAt: number; haveCoin: CurrencyKey | null; rate: number | null; rateSource: string | null
  grow: boolean; pinned: boolean
}
const DEFAULT: GoalState = { coin: 'btc', mode: 'usd', goal: '', have: '', haveAt: 0, haveCoin: null, rate: null, rateSource: null, grow: true, pinned: false }
const readState = (): GoalState => { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(LS_STATE) || '{}') } } catch { return DEFAULT } }
const num = (s: string) => { const v = parseFloat(s.replace(/,/g, '')); return Number.isFinite(v) && v > 0 ? v : 0 }

/**
 * Desktop widget: a savings goal for one coin, in coins or USD. Progress = what you have ÷ the goal,
 * and the time to reach it uses that coin's daily earnings from the Earnings Calculator.
 * An icon you can drag; click it for the goal card, or pin the card to keep it on the desktop.
 */
export function GoalWidget() {
  const [state, setState] = useState<GoalState>(readState)
  const [open, setOpen] = useState(false)
  const [daily, setDaily] = useState<EarningsDaily | null>(readEarningsDaily)
  const { priceData, fetchPrices } = usePrices()
  const cardRef = useRef<HTMLDivElement>(null)
  const update = (patch: Partial<GoalState>) => setState(s => {
    const next = { ...s, ...patch }
    try { localStorage.setItem(LS_STATE, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })

  const defaultPos = () => ({ x: window.innerWidth - 16 - 256 - 12 - BTN_W, y: 16 + BTN_H + 12 }) // under the promo icon
  const icon = useWidgetDrag('roller_toolkit_goal_pos', { w: BTN_W, h: BTN_H }, defaultPos, () => setOpen(o => !o))
  const barW = Math.min(BAR_W, window.innerWidth - 16) // never wider than the screen
  const card = useWidgetDrag('roller_toolkit_goal_card_pos', { w: barW, h: BAR_H }, defaultPos)
  // re-render every minute so a growing balance keeps up
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60_000); return () => clearInterval(t) }, [])

  useEffect(() => { fetchPrices() }, [fetchPrices])
  // pick up new earnings when the calculator recalculates (this tab or another)
  useEffect(() => {
    const refresh = () => setDaily(readEarningsDaily())
    window.addEventListener(EARNINGS_DAILY_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => { window.removeEventListener(EARNINGS_DAILY_EVENT, refresh); window.removeEventListener('storage', refresh) }
  }, [])
  // close the popup card on Escape / click away (a pinned card stays)
  useEffect(() => {
    if (!open || state.pinned) return
    const onDown = (e: PointerEvent) => { if (!cardRef.current?.contains(e.target as Node) && !(e.target as HTMLElement).closest('[data-goal-icon]')) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, state.pinned])

  const cfg = CURRENCY_CONFIG[state.coin]
  const price = cfg.inGame ? 0 : ((priceData?.prices as unknown as Record<string, number>)?.[state.coin] ?? 0)
  const mode = cfg.inGame ? 'coin' : state.mode // in-game coins have no USD price
  const goalIn = num(state.goal)
  const goalCoins = mode === 'usd' ? (price > 0 ? goalIn / price : 0) : goalIn
  const livePerDay = daily?.perDay?.[state.coin] ?? 0
  // the locked rate for this coin (set when the balance was typed); the live one only before that
  // once a balance is typed, only "update" changes the rate (even if none was known then)
  const locked = state.haveCoin === state.coin && state.haveAt > 0
  const perDay = locked ? (state.rate ?? 0) : livePerDay
  const rateSource = locked ? state.rateSource : daily?.source ?? null
  const typed = num(state.have)
  // balance now = what was typed + earnings since then (same coin only)
  const sinceDays = state.haveAt ? Math.max(0, (Date.now() - state.haveAt) / 86400000) : 0
  const earned = state.grow && state.haveCoin === state.coin && typed > 0 ? perDay * sinceDays : 0
  const have = typed + earned
  const pct = goalCoins > 0 ? Math.min(100, (have / goalCoins) * 100) : 0
  const remaining = Math.max(0, goalCoins - have)
  const etaDays = perDay > 0 ? remaining / perDay : null
  const options = useMemo(() => COINS.map(c => ({ currency: c, symbol: CURRENCY_CONFIG[c].symbol, icon: RC.currencyIcon(c) })), [])
  const inputStyle = { backgroundColor: '#120a24', color: '#ffffff', caretColor: '#f0abfc', colorScheme: 'dark' } as const
  // every control is h-9 so the coin picker, BTC/USD switch and inputs line up exactly
  const inputCls = 'w-full min-w-0 h-9 border border-white/15 rounded-lg text-sm px-2.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500'
  const setHave = (v: string) => update({ have: v, haveAt: Date.now(), haveCoin: state.coin, rate: livePerDay || null, rateSource: daily?.source ?? null })
  // take the calculator's current rate for this coin, counting from now (keeps the grown balance)
  const updateRate = () => update({
    have: have ? formatCrypto(have, cfg.symbol) : state.have, haveAt: Date.now(), haveCoin: state.coin,
    rate: livePerDay || null, rateSource: daily?.source ?? null,
  })
  const canUpdateRate = locked && livePerDay > 0 && (Math.abs(livePerDay - perDay) > perDay * 1e-9 || rateSource !== (daily?.source ?? null))
  const rateLine = perDay > 0 || canUpdateRate ? (
    <span className="text-[11px] text-slate-500">
      {perDay > 0 ? <>{formatCrypto(perDay, cfg.symbol)} {cfg.symbol}/day{rateSource ? ` · ${rateSource}` : ''}</> : 'No earning rate yet'}
      {canUpdateRate && (
        <button type="button" data-no-drag onClick={updateRate} title={`Use the Earnings Calculator's current rate${daily?.source ? ` (${daily.source})` : ''}`} className="ml-1.5 text-fuchsia-300 hover:text-fuchsia-200 underline-offset-2 hover:underline">
          update
        </button>
      )}
    </span>
  ) : null
  const etaText = remaining <= 0 ? <b className="text-green-400">Goal reached!</b>
    : etaDays != null ? <>{formatEta(etaDays)} · {etaDate(etaDays)}</>
    : 'Open the Earnings Calculator to estimate time'
  const pinButton = (
    <button
      type="button" data-no-drag onClick={() => { update({ pinned: !state.pinned }); setOpen(false) }}
      title={state.pinned ? 'Unpin (back to an icon)' : 'Pin to the desktop'} className="p-0.5 rounded text-slate-400 hover:text-white"
    >
      {state.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
    </button>
  )
  const coinPicker = (
    <div className="flex gap-1.5">
      <div className="w-[110px]"><CoinSelect value={state.coin} options={options} onChange={c => update({ coin: c })} buttonClassName="h-9" /></div>
      <div role="tablist" className="flex-1 h-9 inline-flex gap-1 p-0.5 rounded-lg bg-black/30 border border-white/10">
        {(['coin', 'usd'] as const).map(m => (
          <button
            key={m} type="button" role="tab" aria-selected={mode === m} disabled={m === 'usd' && cfg.inGame}
            onClick={() => update({ mode: m })}
            className={`flex-1 px-2 rounded-md text-xs font-semibold disabled:opacity-30 ${mode === m ? 'bg-fuchsia-500/30 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            {m === 'coin' ? cfg.symbol : 'USD'}
          </button>
        ))}
      </div>
    </div>
  )
  // ≈ estimates under the inputs: a USD goal shows the coins, a coin goal and the balance show USD
  const goalHint = goalIn > 0 && !cfg.inGame && price > 0
    ? `≈ ${mode === 'usd' ? `${formatCrypto(goalCoins, cfg.symbol)} ${cfg.symbol}` : formatUSD(goalIn * price)}` : ''
  const balanceHint = have > 0 && !cfg.inGame && price > 0 ? `≈ ${formatUSD(have * price)}` : ''
  const earnedVisible = earned > 0 && /[1-9]/.test(formatCrypto(earned, cfg.symbol))
  const growNote = earnedVisible
    ? <span className="text-[11px] text-emerald-400" title="Your typed balance plus earnings since you typed it, from the Earnings Calculator">+{formatCrypto(earned, cfg.symbol)} since typed · now {formatCrypto(have, cfg.symbol)}</span>
    : null
  const progressBar = (
    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400 transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  )

  const cardBody = (
    <>
      <div className="flex items-center gap-2 mb-2.5">
        {goalIcon ? <img src={goalIcon} alt="" className="h-4 w-4 object-contain" /> : <Target className="h-4 w-4 text-fuchsia-300" />}
        <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Goal</p>
        <span className="ml-auto">{pinButton}</span>
        <button type="button" onClick={() => setOpen(false)} title="Close" className="p-0.5 rounded text-slate-400 hover:text-white">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div data-no-drag className="space-y-2">
        {coinPicker}
        <label className="block">
          <span className="text-[11px] text-slate-400">Goal {mode === 'usd' ? '(USD)' : `(${cfg.symbol})`}</span>
          <input value={state.goal} onChange={e => update({ goal: e.target.value })} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
          {goalHint && <span className="text-[11px] text-slate-500">{goalHint}</span>}
        </label>
        <label className="block">
          <span className="text-[11px] text-slate-400">Balance ({cfg.symbol})</span>
          <input value={state.have} onChange={e => setHave(e.target.value)} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
          <span className="flex flex-wrap gap-x-2">
            {growNote}
            {balanceHint && <span className="text-[11px] text-slate-500">{balanceHint}</span>}
          </span>
        </label>
        <label className="flex items-center gap-2 text-[11px] text-slate-400 cursor-pointer select-none">
          <input type="checkbox" checked={state.grow} onChange={e => update({ grow: e.target.checked })} className="h-3.5 w-3.5 accent-fuchsia-500" />
          Add my earnings since I typed it
        </label>
        {goalCoins > 0 && (
          <div>
            {progressBar}
            <div className="mt-1 flex items-center justify-between text-[11px]">
              <span className="text-white font-semibold">{pct.toFixed(pct >= 10 ? 0 : 1)}%</span>
              <span className="text-slate-400">{etaText}</span>
            </div>
            {rateLine}
          </div>
        )}
      </div>
    </>
  )

  // pinned: a wide card on the desktop: controls on the first row, progress on the second
  if (state.pinned) {
    return (
      <div
        ref={cardRef} data-desktop-widget {...card.handlers}
        style={{ left: card.pos.x, top: card.pos.y, width: barW }}
        className="absolute z-10 touch-none cursor-grab active:cursor-grabbing rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/90 backdrop-blur-md px-3 py-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text space-y-2"
      >
        <div className="flex items-start gap-2.5">
          {/* each column: 16px label · 36px control · 16px estimate, so the controls line up */}
          <div className="pt-4 shrink-0">
            {goalIcon ? <img src={goalIcon} alt="" className="h-9 w-9 object-contain" /> : <span className="h-9 w-9 flex items-center justify-center"><Target className="h-6 w-6 text-fuchsia-300" /></span>}
          </div>
          <div data-no-drag className="w-[200px] shrink-0 pt-4">{coinPicker}</div>
          <label data-no-drag className="flex-1 min-w-0">
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Goal {mode === 'usd' ? '(USD)' : `(${cfg.symbol})`}</span>
            <input value={state.goal} onChange={e => update({ goal: e.target.value })} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
            <span className="block h-4 text-[10px] leading-4 text-slate-500 truncate">{goalHint}</span>
          </label>
          <label data-no-drag className="flex-1 min-w-0" title={earned > 0 ? `Now ${formatCrypto(have, cfg.symbol)} with earnings since you typed it` : undefined}>
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Balance ({cfg.symbol})</span>
            <input value={state.have} onChange={e => setHave(e.target.value)} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
            <span className="block h-4 text-[10px] leading-4 text-slate-500 truncate">{balanceHint}</span>
          </label>
          <div className="pt-4 h-[52px] flex items-center">{pinButton}</div>
        </div>
        {goalCoins > 0 ? (
          <div>
            <div className="flex items-baseline gap-3 text-[11px] mb-1">
              <span className="text-white font-semibold">{pct.toFixed(pct >= 10 ? 0 : 1)}%</span>
              {earnedVisible && <span className="text-emerald-400 whitespace-nowrap" title="Earnings since you typed your balance">+{formatCrypto(earned, cfg.symbol)}</span>}
              <span className="min-w-0 truncate">{rateLine}</span>
              <span className="ml-auto text-slate-400 whitespace-nowrap">{etaText}</span>
            </div>
            {progressBar}
          </div>
        ) : <p className="text-[11px] text-slate-500">Set a goal to see your progress.</p>}
      </div>
    )
  }

  const panelLeft = Math.min(Math.max(8, icon.pos.x + BTN_W - CARD_W), window.innerWidth - CARD_W - 8)
  const below = icon.pos.y + BTN_H + CARD_H < window.innerHeight - 52
  return (
    <>
      <button
        type="button" data-desktop-widget data-goal-icon {...icon.handlers}
        title="Goal (drag to move)" aria-label="Savings goal"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
        style={{ left: icon.pos.x, top: icon.pos.y, width: BTN_W }}
        className="absolute z-10 flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 transition-colors"
      >
        {goalIcon
          ? <img src={goalIcon} alt="" draggable={false} style={{ width: ICON, height: ICON }} className="object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" />
          : <span style={{ width: ICON, height: ICON }} className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-purple-700 shadow-[0_3px_6px_rgba(0,0,0,0.5)]"><Target className="h-8 w-8 text-white" /></span>}
        <span className="text-[12px] leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)]">
          Goal{goalCoins > 0 ? ` · ${pct.toFixed(0)}%` : ''}
        </span>
      </button>
      {open && (
        <div
          ref={cardRef} data-desktop-widget
          style={below ? { left: panelLeft, top: icon.pos.y + BTN_H + 6, width: CARD_W } : { left: panelLeft, bottom: window.innerHeight - icon.pos.y + 6, width: CARD_W }}
          className="absolute z-10 rounded-2xl border border-fuchsia-400/40 bg-[#1b1033]/95 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text"
        >
          {cardBody}
        </div>
      )}
    </>
  )
}
