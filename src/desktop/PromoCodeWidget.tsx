import { useEffect, useRef, useState } from 'react'
import { ArrowRight, X, History, Trash2, Pin, PinOff } from 'lucide-react'
import promoIcon from '../assets/desktop-icons/promocode.png'
import { useWidgetDrag, cardAt, iconAt } from './useWidgetDrag'
import { usePopupPlace } from './usePopupPlace'
import { useIconSize, useShowIcons } from './prefs'
import { useWidgetOpen } from './widgets'

const PROMO_URL = 'https://rollercoin.com/sign-in?promocode='
const LS_POS = 'rollertoolkit_promo_pos'
const LS_HISTORY = 'rollertoolkit_promo_history'
const LS_PINNED = 'rollertoolkit_promo_pinned'
const PANEL_W = 256      // open box width (px)
const MAX_HISTORY = 5

const read = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback } catch { return fallback } }
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* ignore */ } }

/**
 * Desktop widget: the promo code icon. Drag it anywhere (the spot is remembered); click it to type
 * a RollerCoin promo code, press Enter, and RollerCoin opens in a new tab with the code filled in.
 * Pin the box to keep it on the desktop (drag it by its edges); unpin to go back to the icon.
 */
/** `inline`: a plain card in the page (the phone home screen), not a widget on the desktop */
export function PromoCodeWidget({ inline = false }: { inline?: boolean } = {}) {
  const { icon: ICON, btnW: BTN_W, btnH: BTN_H, label: LABEL } = useIconSize()
  const showIcons = useShowIcons()
  const [flash, setFlash] = useState(false)
  const flashCard = () => { setFlash(true); setTimeout(() => setFlash(false), 1200) }
  const [pinned, setPinnedState] = useState(() => read<boolean>(LS_PINNED, false))
  const { pos, handlers, moveTo: moveIcon, measure: measureIcon } = useWidgetDrag(LS_POS, { w: BTN_W, h: BTN_H }, () => ({ x: window.innerWidth - 16 - 256 - 12 - BTN_W, y: 16 }) /* left of the bonus quest card */, () => setOpen(o => !o), { id: 'promocode:icon', active: !inline && !pinned })
  const [open, setOpen] = useState(false)
  const setPinned = (v: boolean) => {
    // the box takes the icon's place (its top-right corner on the right half of the screen, else top-left), and back
    if (v) card.moveTo(cardAt(pos, BTN_W, PANEL_W))
    else moveIcon(iconAt(card.pos, PANEL_W, BTN_W))
    setPinnedState(v); setOpen(false); setShowHistory(false); write(LS_PINNED, v)
  }
  const card = useWidgetDrag('rollertoolkit_promo_card_pos', { w: PANEL_W, h: 90 }, () => ({ x: pos.x + BTN_W - PANEL_W, y: pos.y }), undefined, { id: 'promocode:card', active: !inline && pinned })
  const [showHistory, setShowHistory] = useState(false)
  const [code, setCode] = useState('')
  const [history, setHistory] = useState<string[]>(() => read<string[]>(LS_HISTORY, []))
  const panelRef = useRef<HTMLDivElement | null>(null)
  const clean = code.trim()

  useWidgetOpen('promocode', () => { if (pinned) flashCard(); else setOpen(true) })
  const popupStyle = usePopupPlace(open && !pinned, { x: pos.x, y: pos.y, w: BTN_W, h: BTN_H }, PANEL_W, panelRef)

  // close on Escape, or on a click elsewhere when nothing is typed (a pinned box stays)
  useEffect(() => {
    if (!open || pinned) return
    const onDown = (e: PointerEvent) => { if (!panelRef.current?.contains(e.target as Node) && !code.trim()) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('pointerdown', onDown); window.removeEventListener('keydown', onKey) }
  }, [open, code, pinned])

  const openCode = (value: string) => {
    const v = value.trim()
    if (!v) return
    window.open(PROMO_URL + encodeURIComponent(v), '_blank', 'noopener,noreferrer')
    const next = [v, ...history.filter(h => h.toLowerCase() !== v.toLowerCase())].slice(0, MAX_HISTORY)
    setHistory(next); write(LS_HISTORY, next)
    setCode(''); setShowHistory(false); if (!pinned && !inline) setOpen(false)
  }

  const panelCls = 'rounded-2xl border border-fuchsia-400/40 bg-tint-1b1033/95 backdrop-blur-md p-3 shadow-[0_8px_30px_rgba(0,0,0,0.45)] select-text'
  const panelBody = (
    <>
      <div className="flex items-center gap-2 mb-2">
        <img src={promoIcon} alt="" className="h-4 w-4 object-contain" />
        <p className="text-xs font-semibold uppercase tracking-wider text-fuchsia-200">Promo code</p>
        <button
          type="button" data-no-drag onClick={() => setShowHistory(h => !h)} disabled={history.length === 0}
          title={history.length ? 'Recent codes' : 'No recent codes yet'} aria-pressed={showHistory}
          className={`ml-auto p-0.5 rounded disabled:opacity-30 ${showHistory ? 'text-fuchsia-200' : 'text-slate-400 hover:text-white'}`}
        >
          <History className="h-3.5 w-3.5" />
        </button>
        {!inline && <button type="button" data-no-drag onClick={() => setPinned(!pinned)} title={pinned ? 'Unpin (back to an icon)' : 'Pin to the desktop'} className="p-0.5 rounded text-slate-400 hover:text-white">
          {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>}
        {!pinned && !inline && (
          <button type="button" onClick={() => setOpen(false)} title="Close" className="p-0.5 rounded text-slate-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <form data-no-drag onSubmit={e => { e.preventDefault(); openCode(code) }} className="flex gap-1.5">
        <input
          autoFocus={!pinned && !inline}
          value={code}
          onChange={e => setCode(e.target.value)}
          placeholder="Enter code"
          aria-label="RollerCoin promo code"
          spellCheck={false}
          autoComplete="off"
          // explicit colours so no browser or global style can turn it white-on-white
          style={{ backgroundColor: 'rgb(var(--tint-120a24))', color: '#ffffff', caretColor: 'rgb(var(--c-fuchsia-300))', colorScheme: 'dark' }}
          className="flex-1 min-w-0 border border-white/15 rounded-lg text-sm px-2.5 py-1.5 focus:outline-none focus:border-fuchsia-400 placeholder:text-slate-500"
        />
        <button
          type="submit" disabled={!clean} title="Open RollerCoin with this code"
          className="shrink-0 px-2 rounded-lg bg-fuchsia-500/80 hover:bg-fuchsia-500 disabled:opacity-40 text-white"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
      </form>

      {showHistory && history.length > 0 && (
        <div data-no-drag className="mt-2 border-t border-white/10 pt-2">
          <div className="flex items-center mb-1">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">Recent</p>
            <button
              type="button" onClick={() => { setHistory([]); write(LS_HISTORY, []); setShowHistory(false) }}
              title="Clear recent codes" className="ml-auto p-0.5 rounded text-slate-500 hover:text-red-300"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
          <ul className="space-y-0.5">
            {history.map(h => (
              <li key={h}>
                <button
                  type="button" onClick={() => openCode(h)} title="Open RollerCoin with this code"
                  className="w-full flex items-center gap-2 rounded-md px-2 py-1 text-left text-sm font-mono text-slate-200 hover:bg-white/10"
                >
                  <span className="truncate">{h}</span>
                  <ArrowRight className="ml-auto h-3 w-3 shrink-0 text-slate-500" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )

  if (inline) return <div className={panelCls}>{panelBody}</div>

  if (pinned) {
    return (
      <div ref={el => { panelRef.current = el; card.measure(el) }} data-desktop-widget {...card.handlers} style={{ left: card.pos.x, top: card.pos.y, width: PANEL_W }}
        className={`absolute z-10 touch-none cursor-grab active:cursor-grabbing ${panelCls} ${flash ? 'ring-2 ring-fuchsia-300 animate-pulse' : ''}`}>
        {panelBody}
      </div>
    )
  }

  return (
    <>
      <button
        type="button" data-desktop-widget
        title="Promo code (drag to move)" aria-label="Enter a RollerCoin promo code"
        ref={measureIcon}
        {...handlers}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(o => !o) } }}
        style={{ left: pos.x, top: pos.y, width: BTN_W }}
        className={`absolute z-10 ${showIcons ? '' : 'invisible pointer-events-none'} flex flex-col items-center gap-1 rounded-lg px-1 pt-1.5 pb-1 touch-none select-none cursor-grab active:cursor-grabbing hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300 transition-colors`}
      >
        <img src={promoIcon} alt="" draggable={false} style={{ width: ICON, height: ICON }} className="object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.5)]" />
        {/* label, same style as the desktop icons */}
        <span style={{ fontSize: LABEL }} className="leading-tight font-semibold text-white text-center [text-shadow:0_1px_2px_rgba(0,0,0,0.9),0_0_6px_rgba(0,0,0,0.6)]">
          Promo Code
        </span>
      </button>

      {open && (
        <div ref={panelRef} data-desktop-widget style={popupStyle} className={`absolute z-[15] ${panelCls}`}>
          {panelBody}
        </div>
      )}
    </>
  )
}
