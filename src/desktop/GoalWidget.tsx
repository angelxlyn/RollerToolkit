import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { coinsStartingWith, useCurrencies } from '../constants/currencies'
import { Target, X, Pin, PinOff, EyeOff } from 'lucide-react'
import { useWidgetDrag, cardAt, iconAt } from './useWidgetDrag'
import { usePopupPlace } from './usePopupPlace'
import { useWindowManager } from './windowStore'
import { useIconSize, useShowIcons, cardPx } from './prefs'
import { useWidgetOpen, useGoalVisible } from './widgets'
import { usePrices } from '../hooks/usePrices'
import { CURRENCY_CONFIG } from '../constants'
import { formatCrypto, RC } from '../lib/utils'
import { useMoney } from '../lib/fiat'
import { formatEta, etaDate, readEarningsDaily, EARNINGS_DAILY_EVENT, type EarningsDaily } from '../lib/eta'
import { CoinSelect } from '../apps/earnings/PowerSplitMenu'
import type { CurrencyKey } from '../types'

// optional icon: src/assets/desktop-icons/goal.png (or .webp/.svg); falls back to a drawn icon
const goalIcon = Object.values(import.meta.glob('../assets/desktop-icons/goal.{png,webp,svg,gif}', { eager: true, import: 'default' }))[0] as string | undefined

const LS_STATE = 'rollertoolkit_goal'
const BAR_W = 560, BAR_H = 128  // a wide card, controls on top, progress below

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
/** `inline`: a card laid out for the phone home screen, not a widget on the desktop */
export function GoalWidget({ inline = false }: { inline?: boolean } = {}) {
  const money = useMoney()   // amounts in the player's chosen currency
  const [state, setState] = useState<GoalState>(readState)
  const [visible, setVisible] = useGoalVisible()   // switched on in the Earnings Calculator
  const [open, setOpen] = useState(false)
  const { icon: ICON, btnW: BTN_W, btnH: BTN_H, label: LABEL, half } = useIconSize()
  // pinned on the desktop: the wide bar (a header, the controls on one row, the progress below), about 470 × 136 px; on a narrow screen
  // the phone's stacked card instead, about 360 × 200 px. Either way in whole fine (half) cells, snapped to the grid
  const wideCard = window.innerWidth >= 760
  const CARD_PX = wideCard ? cardPx(half, 470, 136) : cardPx(half, 360, 200)
  const showIcons = useShowIcons()
  const [flash, setFlash] = useState(false)
  const flashCard = () => { setFlash(true); setTimeout(() => setFlash(false), 1200) }
  const [daily, setDaily] = useState<EarningsDaily | null>(readEarningsDaily)
  const { priceData, fetchPrices } = usePrices()
  const cardRef = useRef<HTMLDivElement | null>(null)
  const update = (patch: Partial<GoalState>) => setState(s => {
    const next = { ...s, ...patch }
    try { localStorage.setItem(LS_STATE, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })

  const defaultPos = () => ({ x: window.innerWidth - 16 - 256 - 12 - BTN_W, y: 16 + BTN_H + 12 }) // under the promo icon
  const icon = useWidgetDrag('rollertoolkit_goal_pos', { w: BTN_W, h: BTN_H }, defaultPos, () => setOpen(o => !o), { id: 'goal:icon', active: !inline && visible && !state.pinned })
  const barW = Math.min(BAR_W, window.innerWidth - 16) // never wider than the screen
  const card = useWidgetDrag('rollertoolkit_goal_card_pos', { w: CARD_PX.width, h: CARD_PX.height }, defaultPos, undefined, { id: 'goal:card', active: !inline && visible && state.pinned })
  // a steady ref (a new one each render would measure the card again on every render)
  const cardElRef = useCallback((el: HTMLDivElement | null) => { cardRef.current = el; card.measure(el) }, [card.measure]) // eslint-disable-line react-hooks/exhaustive-deps
  useWidgetOpen('goal', () => { if (state.pinned) flashCard(); else setOpen(true) })
  const popupStyle = usePopupPlace(open && !state.pinned, { x: icon.pos.x, y: icon.pos.y, w: BTN_W, h: BTN_H }, barW, cardRef)
  const wm = useWindowManager()
  const [editingHave, setEditingHave] = useState<string | null>(null)   // the balance box while typing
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

  // a currency taken off the list: BTC instead
  const cfg = CURRENCY_CONFIG[state.coin] ?? CURRENCY_CONFIG.btc
  const price = cfg.inGame ? 0 : ((priceData?.prices as unknown as Record<string, number>)?.[state.coin] ?? 0)
  const mode = cfg.inGame ? 'coin' : state.mode // in-game coins have no USD price
  const goalIn = num(state.goal)
  const goalCoins = mode === 'usd' ? (price > 0 ? goalIn / price : 0) : goalIn
  const livePerDay = daily?.perDay?.[state.coin] ?? 0
  // the rate for this coin, saved when the balance was typed. It follows the calculator automatically
  // while the calculator shows the same player (or your own manual power); when it shows someone else,
  // the saved rate stays and an "update" link lets you switch to it on purpose.
  const locked = state.haveCoin === state.coin && state.haveAt > 0
  const perDay = locked ? (state.rate ?? 0) : livePerDay
  const rateSource = locked ? state.rateSource : daily?.source ?? null
  const typed = num(state.have)
  // balance now = what was typed + earnings since then (same coin only)
  const sinceDays = state.haveAt ? Math.max(0, (Date.now() - state.haveAt) / 86400000) : 0
  const earned = state.haveCoin === state.coin && typed > 0 ? perDay * sinceDays : 0  // earnings always added
  const have = typed + earned
  const pct = goalCoins > 0 ? Math.min(100, (have / goalCoins) * 100) : 0
  const remaining = Math.max(0, goalCoins - have)
  const etaDays = perDay > 0 ? remaining / perDay : null
  // BTC and ETH first, then every other currency (the currency list, so a new one shows here too)
  const currencies = useCurrencies()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `currencies` changes when the list does
  const options = useMemo(() => coinsStartingWith(['btc', 'eth']).map(c => ({ currency: c, symbol: CURRENCY_CONFIG[c].symbol, icon: RC.currencyIcon(c) })), [currencies])
  const inputStyle = { backgroundColor: 'rgb(var(--tint-120a24))', color: '#ffffff', caretColor: 'rgb(var(--c-fuchsia-300))', colorScheme: 'dark' } as const
  // every control is h-9 so the coin picker, BTC/USD switch and inputs line up exactly
  const inputCls = 'w-full min-w-0 h-9 border border-white/15 rounded-lg text-sm px-2.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500'
  const setHave = (v: string) => update({ have: v, haveAt: Date.now(), haveCoin: state.coin, rate: livePerDay || null, rateSource: daily?.source ?? null })
  // take the calculator's current rate for this coin, counting from now (keeps the grown balance)
  const updateRate = () => update({
    have: have ? formatCrypto(have, cfg.symbol) : state.have, haveAt: Date.now(), haveCoin: state.coin,
    rate: livePerDay || null, rateSource: daily?.source ?? null,
  })
  const liveSource = daily?.source ?? null
  const rateDiffers = Math.abs(livePerDay - perDay) > perDay * 1e-9 || rateSource !== liveSource
  // same player: same username, or both your own manual power ("… (manual)")
  const samePlayer = !state.rateSource || !liveSource || state.rateSource === liveSource || (/\(manual\)$/.test(state.rateSource) && /\(manual\)$/.test(liveSource))
  const follow = locked && livePerDay > 0 && samePlayer && rateDiffers
  useEffect(() => { if (follow) updateRate() }, [follow, livePerDay, liveSource]) // eslint-disable-line react-hooks/exhaustive-deps
  const canUpdateRate = locked && livePerDay > 0 && !samePlayer && rateDiffers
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
    : <>Open the <button type="button" data-no-drag onClick={() => wm.open('earnings')} className="text-fuchsia-300 hover:text-fuchsia-200 hover:underline underline-offset-2">Earnings Calculator</button> to estimate time</>
  // pin where it is now: the card takes the open popup's spot; unpinning puts the icon just above the card's right end (where it was)
  const togglePin = () => {
    // the card takes the icon's place (its top-right corner on the right half of the screen, else top-left), and back
    if (!state.pinned) card.moveTo(cardAt(icon.pos, BTN_W, CARD_PX.width))
    else icon.moveTo(iconAt(card.pos, CARD_PX.width, BTN_W))
    update({ pinned: !state.pinned }); setOpen(false)
  }
  const pinButton = (
    <button
      type="button" data-no-drag onClick={togglePin}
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
    ? `≈ ${mode === 'usd' ? `${formatCrypto(goalCoins, cfg.symbol)} ${cfg.symbol}` : money(goalIn * price).text}` : ''
  const balanceHint = have > 0 && !cfg.inGame && price > 0 ? `≈ ${money(have * price).text}` : ''
  const balanceShown = editingHave ?? (earned > 0 ? formatCrypto(have, cfg.symbol) : state.have)
  const balanceInput = (
    <input value={balanceShown} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls}
      title={earned > 0 ? 'Your balance with your earnings since you typed it' : undefined}
      onFocus={() => setEditingHave(balanceShown)} onBlur={() => setEditingHave(null)}
      onChange={e => { setEditingHave(e.target.value); setHave(e.target.value) }} />
  )
  const progressBar = (
    <div className="h-2 rounded-full bg-white/10 overflow-hidden">
      <div className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400 transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  )

  // one layout, pinned or opened from the icon: controls on the first row, progress on the second
  const barCls = 'rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/90 backdrop-blur-md px-3 py-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text space-y-2'
  const barInner = (
      <>
        {/* pinned: a header like the other cards (icon and name, pin and hide on the right) */}
        {state.pinned && (
          <div className="flex items-center gap-2">
            {goalIcon ? <img src={goalIcon} alt="" className="h-4 w-4 object-contain" /> : <Target className="h-4 w-4 text-fuchsia-300" />}
            <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Goal</p>
            <span className="ml-auto flex items-center gap-0.5">
              {pinButton}
              <button type="button" data-no-drag onClick={() => { setOpen(false); setVisible(false) }} title="Remove from the desktop (show it again from the Earnings Calculator)" className="p-0.5 rounded text-slate-400 hover:text-white">
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            </span>
          </div>
        )}
        <div className="flex items-start gap-2.5">
          {/* each column: 16px label · 36px control · 16px estimate, so the controls line up */}
          {!state.pinned && <div className="pt-4 shrink-0">
            {goalIcon ? <img src={goalIcon} alt="" className="h-9 w-9 object-contain" /> : <span className="h-9 w-9 flex items-center justify-center"><Target className="h-6 w-6 text-fuchsia-300" /></span>}
          </div>}
          <div data-no-drag className="w-[200px] shrink-0 pt-4">{coinPicker}</div>
          <label data-no-drag className="flex-1 min-w-0">
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Goal {mode === 'usd' ? '(USD)' : `(${cfg.symbol})`}</span>
            <input value={state.goal} onChange={e => update({ goal: e.target.value })} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
            <span className="block h-4 text-[10px] leading-4 text-slate-500 truncate">{goalHint}</span>
          </label>
          <label data-no-drag className="flex-1 min-w-0">
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Balance ({cfg.symbol})</span>
            {balanceInput}
            <span className="block h-4 text-[10px] leading-4 text-slate-500 truncate">{balanceHint}</span>
          </label>
          {!state.pinned && <div className="pt-4 h-[52px] flex items-center gap-0.5">
            {pinButton}
            <button type="button" data-no-drag onClick={() => { setOpen(false); setVisible(false) }} title="Remove from the desktop (show it again from the Earnings Calculator)" className="p-0.5 rounded text-slate-400 hover:text-white">
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <button type="button" data-no-drag onClick={() => setOpen(false)} title="Close" className="p-0.5 rounded text-slate-400 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>}
        </div>
        {goalCoins > 0 ? (
          <div>
            <div className="flex items-baseline gap-3 text-[11px] mb-1">
              <span className="min-w-0 truncate">{rateLine}</span>
              <span className="ml-auto text-slate-400 whitespace-nowrap">{etaText}</span>
              <span className="text-white font-semibold">{pct.toFixed(pct >= 10 ? 0 : 1)}%</span>
            </div>
            {progressBar}
          </div>
        ) : <p className="text-[11px] text-slate-500">Set a goal to see your progress.</p>}
      </>
  )
  /** the stacked card (the phone home screen, and pinned on the desktop): fills its cells exactly, tighter spacing,
   *  the ≈ estimates beside the labels, the progress at the bottom */
  const stacked = (extraCls = '', extra: React.HTMLAttributes<HTMLDivElement> & { ref?: React.Ref<HTMLDivElement>; style?: React.CSSProperties } = {}) => {
    return (
      <div className={`${barCls} h-full overflow-hidden !py-2 ${extraCls}`} {...extra}>
        <div className="flex h-full flex-col gap-1.5">
        <div className="flex items-center gap-2">
          {goalIcon ? <img src={goalIcon} alt="" className="h-4 w-4 object-contain" /> : <Target className="h-4 w-4 text-fuchsia-300" />}
          <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Goal</p>
          <span className="ml-auto flex items-center gap-0.5">
            {!inline && pinButton}
            <button type="button" data-no-drag onClick={() => { setOpen(false); setVisible(false) }} title={inline ? 'Hide the goal' : 'Remove from the desktop (show it again from the Earnings Calculator)'} className="p-1 rounded text-slate-400 hover:text-white">
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          </span>
        </div>
        <div data-no-drag>{coinPicker}</div>
        <div data-no-drag className="grid grid-cols-2 gap-2">
          <label className="min-w-0">
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Goal {mode === 'usd' ? '(USD)' : `(${cfg.symbol})`}{goalHint && <span className="text-slate-500"> {goalHint}</span>}</span>
            <input value={state.goal} onChange={e => update({ goal: e.target.value })} inputMode="decimal" placeholder="0" style={inputStyle} className={inputCls} />
          </label>
          <label className="min-w-0">
            <span className="block text-[10px] leading-4 text-slate-400 truncate">Balance ({cfg.symbol}){balanceHint && <span className="text-slate-500"> {balanceHint}</span>}</span>
            {balanceInput}
          </label>
        </div>
        {goalCoins > 0 ? (
          <div className="mt-auto space-y-1">
            <div className="flex items-baseline gap-2 text-[11px]">
              <span className="min-w-0 flex-1 truncate text-slate-400">{etaText}</span>
              <span className="font-semibold text-white">{pct.toFixed(pct >= 10 ? 0 : 1)}%</span>
            </div>
            {progressBar}
            {rateLine && <div className="truncate leading-4">{rateLine}</div>}
          </div>
        ) : <p className="text-[11px] text-slate-500">Set a goal to see your progress.</p>}
        </div>
      </div>
    )
  }
  if (inline) {
    // the phone: stacked, full width (it's hidden until turned on, here or in the Earnings Calculator)
    if (!visible) {
      return (
        <button type="button" onClick={() => setVisible(true)}
          className="flex h-full w-full items-center rounded-2xl border border-dashed border-fuchsia-400/40 bg-tint-1b1033/70 p-3 text-left backdrop-blur-md">
          <span className="flex items-center gap-3">
            {goalIcon ? <img src={goalIcon} alt="" className="h-8 w-8 object-contain" /> : <Target className="h-7 w-7 text-fuchsia-300" />}
            <span className="text-sm font-semibold text-fuchsia-100">Set a savings goal</span>
          </span>
        </button>
      )
    }
    return stacked()
  }
  if (!visible) return null
  if (state.pinned) {
    return (
      <div ref={cardElRef} data-desktop-widget {...card.handlers} style={{ position: 'absolute', left: card.pos.x, top: card.pos.y, ...CARD_PX }}
        className={`z-10 touch-none cursor-grab active:cursor-grabbing ${flash ? 'rounded-2xl ring-2 ring-fuchsia-300 animate-pulse' : ''}`}>
        {wideCard
          ? <div className={`${barCls} relative flex h-full flex-col justify-center overflow-hidden`}>{barInner}</div>
          : stacked('cursor-auto')}
      </div>
    )
  }

  return (
    <>
      <button
        type="button" ref={icon.measure} data-desktop-widget data-goal-icon {...icon.handlers}
        title="Goal (drag to move)" aria-label="Savings goal"
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
        style={{ left: icon.pos.x, top: icon.pos.y, width: BTN_W }}
        className={`absolute z-10 ${showIcons ? '' : 'invisible pointer-events-none'} flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 transition-colors`}
      >
        {goalIcon
          ? <img src={goalIcon} alt="" draggable={false} style={{ width: ICON, height: ICON }} className="object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" />
          : <span style={{ width: ICON, height: ICON }} className="flex items-center justify-center rounded-2xl bg-gradient-to-br from-fuchsia-500 to-purple-700 shadow-[0_3px_6px_rgba(0,0,0,0.5)]"><Target className="h-8 w-8 text-white" /></span>}
        <span style={{ fontSize: LABEL }} className="leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)]">
          Goal{goalCoins > 0 ? ` · ${pct.toFixed(0)}%` : ''}
        </span>
      </button>
      {open && (
        <div ref={cardRef} data-desktop-widget style={popupStyle} className={`absolute z-[15] ${barCls}`}>
          {barInner}
        </div>
      )}
    </>
  )
}
